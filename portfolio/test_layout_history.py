from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse

from portfolio.layout_settings import normalize_layout_settings
from portfolio.models import ArtistProfile, LayoutRevision
from portfolio.tenant_content import legacy_profile


class LayoutHistoryTests(TestCase):
    def setUp(self):
        self.profile = legacy_profile() or ArtistProfile.objects.create(name="Artista", bio="")
        self.profile.layout_settings = {}
        self.profile.save(update_fields=["layout_settings"])
        self.admin = get_user_model().objects.create_superuser("layout-history-admin", password="test-history-password", email="history@example.com")
        self.client.force_login(self.admin)
        self.layout_url = reverse("cms-layout")
        self.history_url = reverse("cms-layout-history")

    def test_snapshot_preserves_original_and_read_does_not_publish(self):
        original = normalize_layout_settings({}, legacy_profile=True)
        chosen = "claro" if original["default_theme"] != "claro" else "escuro"
        response = self.client.patch(self.layout_url, {"default_theme": chosen}, content_type="application/json")
        self.assertEqual(response.status_code, 200)
        revision = LayoutRevision.objects.get(portfolio=self.profile)
        self.assertEqual(revision.settings, original)
        self.assertEqual(self.client.get(self.history_url).json()["results"][0]["id"], revision.pk)
        self.assertEqual(self.client.get(self.history_url, {"revision": revision.pk}).json()["settings"], original)
        self.profile.refresh_from_db()
        self.assertEqual(self.profile.layout_settings["default_theme"], chosen)
        response = self.client.patch(self.layout_url, {"default_theme": chosen}, content_type="application/json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.profile.layout_revisions.count(), 1)

    def test_history_is_scoped_and_requires_edit_permission(self):
        other = ArtistProfile.objects.create(name="Outro portfólio", bio="")
        revision = LayoutRevision.objects.create(portfolio=other, settings={"default_theme": "claro"})
        self.assertEqual(self.client.get(self.history_url, {"revision": revision.pk}).status_code, 404)
        self.assertEqual(self.client.get(self.history_url).json()["results"], [])
        viewer = get_user_model().objects.create_user("layout-history-viewer", is_staff=True)
        self.client.force_login(viewer)
        self.assertEqual(self.client.get(self.history_url).status_code, 403)
        self.client.logout()
        self.assertEqual(self.client.get(self.history_url).status_code, 401)

    def test_history_keeps_latest_30_versions(self):
        for i in range(31):
            response = self.client.patch(self.layout_url, {"default_theme": "claro" if i % 2 == 0 else "escuro"}, content_type="application/json")
            self.assertEqual(response.status_code, 200)
        self.assertLessEqual(self.profile.layout_revisions.count(), 30)
        self.assertEqual(len(self.client.get(self.history_url).json()["results"]), self.profile.layout_revisions.count())
