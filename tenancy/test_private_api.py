import json

from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.urls import reverse

from portfolio.models import ArtistProfile, Category, Work, LayoutRevision
from tenancy.models import ArtistAccount, ArtistMembership


class PrivateTenantApiTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()
        cls.owner = User.objects.create_user(username="tenant-owner")
        cls.viewer = User.objects.create_user(username="tenant-viewer")
        cls.outsider = User.objects.create_user(username="tenant-outsider")
        cls.staff = User.objects.create_superuser(username="tenant-staff", email="staff@example.test", password="test-password")
        cls.a = ArtistAccount.objects.create(name="Conta A", slug="private-a")
        cls.b = ArtistAccount.objects.create(name="Conta B", slug="private-b")
        cls.site_a = ArtistProfile.objects.create(account=cls.a, name="Site A", bio="A", layout_settings={"content_width": "standard"}, show_in_partners=False)
        cls.site_b = ArtistProfile.objects.create(account=cls.b, name="Site B", bio="B", layout_settings={"content_width": "compact"}, show_in_partners=False)
        ArtistMembership.objects.create(account=cls.a, user=cls.owner, role=ArtistMembership.Role.OWNER)
        ArtistMembership.objects.create(account=cls.a, user=cls.viewer, role=ArtistMembership.Role.VIEWER)
        ArtistMembership.objects.create(account=cls.b, user=cls.outsider, role=ArtistMembership.Role.EDITOR)
        # A viewer of A is an editor of B: permissions must not be combined.
        ArtistMembership.objects.create(account=cls.b, user=cls.viewer, role=ArtistMembership.Role.EDITOR)
        ca = Category.objects.create(portfolio=cls.site_a, title="A", key="private-a")
        cb = Category.objects.create(portfolio=cls.site_b, title="B", key="private-b")
        orphan = Category.objects.create(title="Orphan", key="private-orphan")
        Work.objects.create(category=ca, title="A public")
        Work.objects.create(category=ca, title="A draft", is_active=False)
        Work.objects.create(category=cb, title="B secret", is_active=False)
        Work.objects.create(category=orphan, title="Orphan secret")
        cls.foreign_revision = LayoutRevision.objects.create(portfolio=cls.site_b, settings={"content_width": "full"})

    def url(self, endpoint, site=None):
        return reverse("tenant-"+endpoint, kwargs={"site_id": (site or self.site_a).pk})

    def patch(self, endpoint, payload, site=None, client=None):
        return (client or self.client).patch(self.url(endpoint, site), json.dumps(payload), content_type="application/json")

    def test_anonymous_and_unrelated_and_superuser_without_membership_denied(self):
        for endpoint in ("overview", "profile", "layout", "layout-history", "works"):
            self.assertEqual(self.client.get(self.url(endpoint)).status_code, 401)
        for user in (self.outsider, self.staff):
            self.client.force_login(user)
            for endpoint in ("overview", "profile", "layout", "layout-history", "works"):
                self.assertEqual(self.client.get(self.url(endpoint)).status_code, 404)
            self.assertEqual(self.patch("layout", {"content_width": "wide"}).status_code, 404)
        self.client.force_login(self.owner)
        self.assertEqual(self.client.get(reverse("tenant-layout", kwargs={"site_id": 99999999})).status_code, 404)

    def test_reading_never_leaks_other_sites_or_orphans(self):
        self.client.force_login(self.owner)
        overview = self.client.get(self.url("overview")).json()
        self.assertEqual(overview["site"]["id"], self.site_a.pk)
        self.assertEqual(overview["works"], {"total": 2, "published": 1, "drafts": 1})
        response = self.client.get(self.url("works")+"?site_id="+str(self.site_b.pk))
        self.assertEqual(response.status_code, 200)
        self.assertEqual({w["title"] for w in response.json()["results"]}, {"A public", "A draft"})
        self.assertIn("no-store", response["Cache-Control"])
        self.assertEqual(self.client.get(self.url("layout-history")+"?revision="+str(self.foreign_revision.pk)).status_code, 404)

    def test_viewer_of_a_cannot_write_a_even_if_editor_of_b(self):
        self.client.force_login(self.viewer)
        self.assertFalse(self.client.get(self.url("layout")).json()["permissions"]["canChange"])
        self.assertEqual(self.patch("layout", {"content_width": "wide"}).status_code, 403)
        self.assertEqual(self.patch("profile", {"name": "Changed"}).status_code, 403)
        self.assertEqual(self.patch("layout", {"content_width": "wide"}, self.site_b).status_code, 200)
        self.site_a.refresh_from_db()
        self.site_b.refresh_from_db()
        self.assertEqual(self.site_a.layout_settings["content_width"], "standard")
        self.assertEqual(self.site_b.layout_settings["content_width"], "wide")

    def test_owner_changes_only_own_profile_layout_and_history(self):
        self.client.force_login(self.owner)
        self.assertFalse(self.owner.is_staff)
        self.assertEqual(self.patch("layout", {"content_width": "wide"}).status_code, 200)
        self.assertEqual(self.patch("profile", {"name": "Novo nome", "bio": ""}).status_code, 200)
        self.assertEqual(self.patch("profile", {"account": self.b.pk}).status_code, 400)
        self.assertEqual(self.patch("profile", {"show_in_partners": True}).status_code, 403)
        self.site_a.refresh_from_db()
        self.site_b.refresh_from_db()
        self.assertEqual(self.site_a.name, "Novo nome")
        self.assertEqual(self.site_a.layout_settings["content_width"], "wide")
        self.assertEqual(self.site_a.account_id, self.a.pk)
        self.assertEqual(self.site_b.name, "Site B")
        self.assertEqual(self.site_b.layout_settings["content_width"], "compact")
        self.assertEqual(self.site_a.layout_revisions.count(), 1)
        self.assertEqual(self.site_b.layout_revisions.count(), 1)
        history = self.client.get(self.url("layout-history")).json()
        self.assertEqual(len(history["results"]), 1)

    def test_revocation_is_checked_on_every_request(self):
        self.client.force_login(self.owner)
        self.assertEqual(self.client.get(self.url("profile")).status_code, 200)
        ArtistMembership.objects.filter(account=self.a, user=self.owner).update(is_active=False)
        self.assertEqual(self.client.get(self.url("profile")).status_code, 404)
        self.assertEqual(self.patch("layout", {"content_width": "wide"}).status_code, 404)
        ArtistMembership.objects.filter(account=self.a, user=self.owner).update(is_active=True)
        ArtistAccount.objects.filter(pk=self.a.pk).update(is_active=False)
        self.assertEqual(self.client.get(self.url("works")).status_code, 404)

    def test_csrf_is_required_for_member_mutations(self):
        client = Client(enforce_csrf_checks=True)
        client.force_login(self.owner)
        self.assertEqual(self.patch("layout", {"content_width": "wide"}, client=client).status_code, 403)
        client.get(self.url("layout"))
        token = client.cookies["csrftoken"].value
        response = client.patch(self.url("layout"), json.dumps({"content_width":"wide"}), content_type="application/json", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(response.status_code, 200)
