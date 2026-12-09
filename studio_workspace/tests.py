from django.contrib.auth import get_user_model
from django.test import TestCase, Client
from django.urls import reverse
from portfolio.models import ArtistProfile
from tenancy.models import ArtistAccount, ArtistMembership
from .models import WorkspacePreference


class WorkspacePreferenceTests(TestCase):
    def setUp(self):
        U = get_user_model()
        self.owner = U.objects.create_user("pref-owner")
        self.editor = U.objects.create_user("pref-editor")
        self.viewer = U.objects.create_user("pref-viewer")
        a = ArtistAccount.objects.create(name="A", slug="pref-a")
        b = ArtistAccount.objects.create(name="B", slug="pref-b")
        self.site = ArtistProfile.objects.create(account=a, name="A")
        self.second = ArtistProfile.objects.create(account=a, name="Second A")
        self.other = ArtistProfile.objects.create(account=b, name="B")
        for user, role in [(self.owner, "owner"), (self.editor, "editor"), (self.viewer, "viewer")]:
            ArtistMembership.objects.create(account=a, user=user, role=role)
        self.data = {"profile": "design", "enabled": ["projects", "portfolio"]}
        self.client.force_login(self.owner)

    def url(self, site=None):
        return reverse("tenant-workspace-preferences", kwargs={"site_id": (site or self.site).pk})

    def save(self, data=None, site=None):
        return self.client.put(self.url(site), self.data if data is None else data, content_type="application/json")

    def test_persistence_and_scope(self):
        self.assertIsNone(self.client.get(self.url()).json()["selection"])
        self.assertEqual(self.save().status_code, 200)
        expected = {"profile": "design", "enabled": ["portfolio", "projects"]}
        self.assertEqual(self.client.get(self.url()).json()["selection"], expected)
        self.assertIsNone(self.client.get(self.url(self.second)).json()["selection"])
        self.assertEqual(self.save(site=self.other).status_code, 404)
        self.client.force_login(self.editor)
        self.assertIsNone(self.client.get(self.url()).json()["selection"])
        self.assertEqual(self.save({"profile":"artist","enabled":[]}).status_code, 200)
        self.client.force_login(self.owner)
        self.assertEqual(self.client.get(self.url()).json()["selection"], expected)
        self.assertEqual(WorkspacePreference.objects.count(), 2)

    def test_validation_and_permission(self):
        for invalid in [{"profile":"unknown","enabled":[]}, {"profile":"artist","enabled":["portfolio","portfolio"]}, {"profile":"artist","enabled":[{}]}, {"profile":"artist","enabled":["not-real"]}]:
            self.assertEqual(self.save(invalid).status_code,400)
        self.assertFalse(WorkspacePreference.objects.exists())
        self.client.force_login(self.viewer)
        self.assertEqual(self.save().status_code,403)
        self.client.logout()
        self.assertEqual(self.client.get(self.url()).status_code,401)
        csrf = Client(enforce_csrf_checks=True)
        csrf.force_login(self.owner)
        self.assertEqual(csrf.put(self.url(),self.data,content_type="application/json").status_code,403)
