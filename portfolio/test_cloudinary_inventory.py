from datetime import datetime, timedelta, timezone
from io import StringIO
from unittest.mock import patch

from django.core.management import call_command, CommandError
from django.test import TestCase
from portfolio.media_references import reference_inventory, is_referenced
from portfolio.models import ArtistProfile, Category, Work, LayoutRevision
from studio_catalog.models import StudioTemplate


class CloudinaryInventoryTests(TestCase):
    def test_keeps_drafts_history_and_catalog_images(self):
        profile = ArtistProfile.objects.create(name="Inventário", bio="", layout_settings={"page_schema":{"image":"https://res.cloudinary.com/test/image/upload/w_500/v1/media/obras/2026/12/layout-only.jpg"}})
        category = Category.objects.create(portfolio=profile, title="Teste", key="inventory")
        Work.objects.create(category=category, title="Rascunho", image="obras/2026/12/draft-only", is_active=False)
        LayoutRevision.objects.create(portfolio=profile, settings={"image":"fundos/2026/12/history-only"})
        StudioTemplate.objects.create(slug="inventory-test",title="Teste",description="",presentation_mode="editorial",preview_shape="editorial",layout_config={"image":"sobre/2026/12/model-only.png"})
        refs = reference_inventory()
        for key in ["media/obras/2026/12/layout-only","media/obras/2026/12/draft-only","media/fundos/2026/12/history-only","media/sobre/2026/12/model-only"]:
            self.assertTrue(is_referenced(key, refs), key)
        self.assertFalse(is_referenced("media/obras/2026/12/truly-unused", refs))

    @patch("cloudinary.api.delete_resources")
    @patch("cloudinary.api.resources")
    def test_dry_run_and_confirmed_deletion(self, resources, delete):
        old = (datetime.now(timezone.utc)-timedelta(days=3)).isoformat()
        new = datetime.now(timezone.utc).isoformat()
        key = "media/identidade/2026/12/orphan-unique"
        resources.return_value = {"resources":[
            {"public_id":key,"created_at":old,"bytes":4321},
            {"public_id":"other/obras/unrelated","created_at":old,"bytes":999},
            {"public_id":"media/obras/new","created_at":new,"bytes":555}
        ]}
        output = StringIO()
        call_command("limpar_cloudinary", stdout=output)
        self.assertIn("4321",output.getvalue())
        delete.assert_not_called()
        delete.return_value = {"deleted":{key:"deleted"}}
        with patch.dict("os.environ", {"RAILWAY_ENVIRONMENT_NAME":"production"}):
            call_command("limpar_cloudinary", apagar=True, stdout=output)
        delete.assert_called_once_with([key], resource_type="image", type="upload", invalidate=True)
        self.assertIn("Exclusões confirmadas: 1",output.getvalue())

    @patch("cloudinary.api.resources")
    def test_preview_cannot_delete(self, resources):
        with patch.dict("os.environ", {"RAILWAY_ENVIRONMENT_NAME":"preview"}):
            with self.assertRaises(CommandError):
                call_command("limpar_cloudinary", apagar=True)
        resources.assert_not_called()
