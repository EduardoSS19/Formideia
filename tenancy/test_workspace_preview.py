from unittest.mock import patch
from django.contrib.auth import get_user_model
from django.http import HttpResponse
from django.test import TestCase, override_settings
from django.urls import reverse
from portfolio.models import ArtistProfile, Category, Work
from tenancy.models import ArtistAccount, ArtistMembership


@override_settings(
    STAGING_WORKSPACE_ENTRY_HOSTS={"localhost"},
    ALLOWED_HOSTS=["localhost", "testserver", "www.lulibecker.com.br"],
    TENANT_PUBLIC_ROUTING=False,
    SECURE_SSL_REDIRECT=False,
)
class WorkspacePreviewTests(TestCase):
    def setUp(self):
        self.account = ArtistAccount.objects.create(name="Test", slug="workspace-preview")
        self.site = ArtistProfile.objects.create(name="Test site", account=self.account)
        self.user = get_user_model().objects.create_user(username="workspace-preview-owner")
        ArtistMembership.objects.create(account=self.account, user=self.user, role=ArtistMembership.Role.OWNER)
        cat = Category.objects.create(portfolio=self.site, title="Works", key="works")
        Work.objects.create(category=cat, title="Published", image_url="https://example.test/photo.jpg", is_active=True)
        Work.objects.create(category=cat, title="Draft", is_active=False)
        self.url = reverse("tenant-published-preview", kwargs={"site_id": self.site.pk})

    def test_staging_root_opens_workspace(self):
        response = self.client.get("/", HTTP_HOST="localhost")
        self.assertRedirects(response, "/painel/?workspace=sites", fetch_redirect_response=False)
        self.assertIn("no-store", response["Cache-Control"])

    @patch("tenancy.workspace_preview.frontend", return_value=HttpResponse("existing frontend"))
    def test_production_root_and_preview_queries_keep_original_behavior(self, frontend):
        self.assertContains(self.client.get("/", HTTP_HOST="www.lulibecker.com.br"), "existing frontend")
        self.assertContains(self.client.get("/?layout_preview=1", HTTP_HOST="localhost"), "existing frontend")
        self.assertEqual(frontend.call_count, 2)

    def test_published_preview_is_scoped_and_excludes_drafts(self):
        self.assertEqual(self.client.get(self.url).status_code, 401)
        self.client.force_login(self.user)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["sobre"]["nome"], "Test site")
        self.assertEqual([w["titulo"] for w in response.json()["categorias"][0]["obras"]], ["Published"])
        self.assertIn("no-store", response["Cache-Control"])
        other = ArtistProfile.objects.create(name="Other", account=ArtistAccount.objects.create(name="Other", slug="workspace-other"))
        self.assertEqual(self.client.get(reverse("tenant-published-preview", kwargs={"site_id": other.pk})).status_code, 404)
