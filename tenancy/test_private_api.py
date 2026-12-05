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


    def test_work_detail_update_creation_and_publication_are_site_scoped(self):
        self.client.force_login(self.owner)
        ca = self.site_a.categories.get()
        cb = self.site_b.categories.get()
        own = ca.works.get(title="A public")
        other = cb.works.get()
        detail = reverse("tenant-work-detail", kwargs={"site_id": self.site_a.pk, "work_id": own.pk})
        foreign = reverse("tenant-work-detail", kwargs={"site_id": self.site_a.pk, "work_id": other.pk})
        self.assertEqual(self.client.get(detail).status_code, 200)
        self.assertEqual(self.client.get(foreign).status_code, 404)
        self.assertEqual(self.client.patch(foreign, json.dumps({"title": "Forbidden"}), content_type="application/json").status_code, 404)
        self.assertEqual(self.client.patch(detail, json.dumps({"category": cb.pk}), content_type="application/json").status_code, 400)
        self.assertEqual(self.client.patch(detail, json.dumps({"title": "A revised"}), content_type="application/json").status_code, 200)
        own.refresh_from_db()
        self.assertEqual(own.category_id, ca.pk)
        self.assertEqual(own.title, "A revised")
        payload = {"category": ca.pk, "title": "New draft", "position": 10, "dimension_unit": "cm", "currency": "BRL"}
        create = self.url("work-create")
        self.assertEqual(self.client.post(create, json.dumps({**payload, "category": cb.pk}), content_type="application/json").status_code, 400)
        created = self.client.post(create, json.dumps(payload), content_type="application/json")
        self.assertEqual(created.status_code, 201, created.content)
        work = Work.objects.get(pk=created.json()["id"])
        self.assertEqual(work.category_id, ca.pk)
        self.assertFalse(work.is_active)
        publish = reverse("tenant-work-publish", kwargs={"site_id": self.site_a.pk, "work_id": work.pk})
        self.assertEqual(self.client.post(publish, json.dumps({"published": True}), content_type="application/json").status_code, 200)
        bulk = self.url("work-bulk-publish")
        self.assertEqual(self.client.post(bulk, json.dumps({"ids": [work.pk, other.pk], "published": False}), content_type="application/json").status_code, 400)
        work.refresh_from_db()
        other.refresh_from_db()
        self.assertTrue(work.is_active)
        self.assertEqual(other.title, "B secret")
        self.assertFalse(other.is_active)
        self.client.force_login(self.viewer)
        self.assertEqual(self.client.patch(detail, json.dumps({"title": "Viewer edit"}), content_type="application/json").status_code, 403)
        self.assertEqual(self.client.post(create, json.dumps(payload), content_type="application/json").status_code, 403)

    def test_category_slugs_are_independent_and_order_rejects_foreign_ids(self):
        self.client.force_login(self.viewer)
        data = json.dumps({"title": "Fotografia", "key": "fotografia"})
        self.assertEqual(self.client.post(self.url("categories"), data, content_type="application/json").status_code, 403)
        b = self.client.post(self.url("categories", self.site_b), data, content_type="application/json")
        self.assertEqual(b.status_code, 201, b.content)
        self.client.force_login(self.owner)
        a = self.client.post(self.url("categories"), data, content_type="application/json")
        self.assertEqual(a.status_code, 201, a.content)
        self.assertNotEqual(a.json()["id"], b.json()["id"])
        self.assertEqual(a.json()["key"], b.json()["key"])
        self.assertEqual(self.client.post(self.url("categories"), data, content_type="application/json").status_code, 409)
        foreign = reverse("tenant-category-detail", kwargs={"site_id": self.site_a.pk, "category_id": b.json()["id"]})
        self.assertEqual(self.client.get(foreign).status_code, 404)
        self.assertEqual(self.client.patch(foreign, json.dumps({"title": "Changed"}), content_type="application/json").status_code, 404)
        own_ids = list(self.site_a.categories.values_list("pk", flat=True))
        self.assertEqual(self.patch("categories", {"ids": [own_ids[0], b.json()["id"]]}).status_code, 400)
        self.assertEqual(self.patch("categories", {"ids": own_ids[::-1]}).status_code, 200)
        self.assertEqual(list(self.site_a.categories.order_by("position").values_list("pk", flat=True)), own_ids[::-1])


    def test_private_preview_and_image_reuse_are_scoped(self):
        for endpoint in ("preview", "reusable-images"):
            self.assertEqual(self.client.get(self.url(endpoint)).status_code, 401)
        self.client.force_login(self.outsider)
        for endpoint in ("preview", "reusable-images"):
            self.assertEqual(self.client.get(self.url(endpoint)).status_code, 404)
        self.client.force_login(self.owner)
        work = Work.objects.get(title="A public")
        work.image_url = "https://example.test/own.jpg"
        work.save(update_fields=["image_url"])
        draft = Work.objects.get(title="A draft")
        draft.image_url = "https://example.test/draft.jpg"
        draft.save(update_fields=["image_url"])
        response = self.client.get(self.url("preview") + "?site_id=" + str(self.site_b.pk))
        self.assertEqual(response.status_code, 200)
        self.assertIn("no-store", response["Cache-Control"])
        data = response.json()
        self.assertEqual(data["sobre"]["nome"], "Site A")
        self.assertEqual([category["titulo"] for category in data["categorias"]], ["A"])
        self.assertEqual([work["titulo"] for work in data["categorias"][0]["obras"]], ["A public"])
        self.assertEqual(self.client.get(self.url("reusable-images")).json()["results"], [{"title": "A public", "url": "https://example.test/own.jpg"}])
        self.assertEqual(self.client.get(self.url("preview") + "?preview_token=invalid").status_code, 403)
        ArtistMembership.objects.filter(account=self.a, user=self.owner).update(is_active=False)
        self.assertEqual(self.client.get(self.url("preview")).status_code, 404)

    def test_private_preview_html_denies_unrelated_users(self):
        url = "/?layout_preview=1&tenant_preview=" + str(self.site_a.pk)
        self.assertEqual(self.client.get(url).status_code, 404)
        self.client.force_login(self.outsider)
        self.assertEqual(self.client.get(url).status_code, 404)
        self.client.force_login(self.owner)
        self.assertEqual(self.client.get("/?tenant_preview=" + str(self.site_a.pk)).status_code, 404)


    def test_editorial_content_permissions_and_cross_site_ids(self):
        from portfolio.models import SocialLink, Reference
        foreign = SocialLink.objects.create(portfolio=self.site_b, title="Foreign", url="https://example.test/b")
        own = SocialLink.objects.create(portfolio=self.site_a, title="Own", url="https://example.test/a")
        url = self.url("content")
        self.client.force_login(self.owner)
        self.assertEqual([item["id"] for item in self.client.get(url+"?type=social-links").json()["results"]], [own.pk])
        foreign_url = url+"social-links/"+str(foreign.pk)+"/"
        self.assertEqual(self.client.delete(foreign_url).status_code, 404)
        self.assertEqual(self.client.post(foreign_url+"toggle/").status_code, 404)
        self.assertEqual(self.client.patch(url, json.dumps({"type":"social-links","ids":[foreign.pk],"active":False}), content_type="application/json").status_code, 400)
        response = self.client.post(url, json.dumps({"type":"references","title":"Minha referência","period":"2026","position":0,"is_active":True,"links":[{"text":"Site","url":"https://example.test"}]}), content_type="application/json")
        self.assertEqual(response.status_code, 201, response.content)
        reference = Reference.objects.get(pk=response.json()["result"]["id"])
        self.assertEqual(reference.portfolio_id, self.site_a.pk)
        self.assertEqual(reference.links.count(), 1)
        self.assertEqual(self.client.get(url+"?type=backgrounds").status_code, 400)
        self.client.force_login(self.viewer)
        self.assertEqual(self.client.get(url+"?type=references").status_code, 200)
        self.assertEqual(self.client.delete(url+"social-links/"+str(own.pk)+"/").status_code, 403)
        self.assertTrue(SocialLink.objects.filter(pk=foreign.pk, is_active=True).exists())


    def test_video_and_work_order_reject_other_site_ids(self):
        from portfolio.models import WorkVideo
        from unittest.mock import patch
        own = Work.objects.get(title="A public")
        draft = Work.objects.get(title="A draft")
        foreign = Work.objects.get(title="B secret")
        v = WorkVideo.objects.create(work=foreign, youtube_url="https://www.youtube.com/watch?v=abcdefghijk", video_id="abcdefghijk", video_title="Foreign", position=0)
        self.client.force_login(self.owner)
        base = self.url("works")
        self.assertEqual(self.client.get(base+str(foreign.pk)+"/videos/").status_code, 404)
        own_videos = base+str(own.pk)+"/videos/"
        self.assertEqual(self.client.post(own_videos+str(v.pk)+"/delete/").status_code, 404)
        self.assertEqual(self.client.patch(own_videos,json.dumps({"videoIds":[v.pk]}),content_type="application/json").status_code, 400)
        with patch("portfolio.cms_api.fetch_youtube_video_metadata", return_value={"video_id":"ABCDEFGHIJK","title":"Own video","thumbnail_url":"https://example.test/thumb.jpg"}):
            response=self.client.post(own_videos,json.dumps({"youtubeUrl":"https://www.youtube.com/watch?v=ABCDEFGHIJK"}),content_type="application/json")
        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(WorkVideo.objects.get(pk=response.json()["id"]).work_id, own.pk)
        order = self.url("categories")+str(own.category_id)+"/works/order/"
        self.assertEqual(self.client.post(order,json.dumps({"workIds":[own.pk,foreign.pk]}),content_type="application/json").status_code, 400)
        self.assertEqual(self.client.post(order,json.dumps({"workIds":[draft.pk,own.pk]}),content_type="application/json").status_code, 200)
        own.refresh_from_db()
        self.assertEqual(own.position,1)
        self.client.force_login(self.viewer)
        self.assertEqual(self.client.get(own_videos).status_code,200)
        self.assertEqual(self.client.post(order,json.dumps({"workIds":[own.pk,draft.pk]}),content_type="application/json").status_code,403)
        self.assertEqual(self.client.post(own_videos+str(response.json()["id"])+"/delete/").status_code,403)
        self.assertTrue(WorkVideo.objects.filter(pk=v.pk).exists())


    def test_scoped_analytics_denies_unrelated_members_and_unconfigured_sites(self):
        from django.test import override_settings
        from unittest.mock import patch
        with override_settings(LEGACY_PORTFOLIO_ID=self.site_a.pk), patch(
            "tenancy.site_analytics.get_ga4_dashboard_data",
            return_value={"status": "ok", "historical": None, "realtime": None},
        ) as provider:
            self.client.force_login(self.outsider)
            self.assertEqual(self.client.get(self.url("analytics")).status_code, 404)
            self.assertEqual(self.client.get(self.url("analytics", self.site_b)).json()["status"], "not_configured")
            provider.assert_not_called()
            self.client.force_login(self.owner)
            self.assertEqual(self.client.get(self.url("analytics")).json()["status"], "ok")
            provider.assert_called_once_with(hostnames=("lulibecker.com.br", "www.lulibecker.com.br"))
            self.assertEqual(self.client.get(reverse("platform-site-analytics", kwargs={"site_id": self.site_a.pk})).status_code, 403)
