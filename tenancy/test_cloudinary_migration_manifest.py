from io import StringIO
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from django.core.management import call_command, CommandError
from django.test import TestCase

from portfolio.models import ArtistProfile
from tenancy.models import ArtistAccount


class CloudinaryMigrationManifestTests(TestCase):
    def setUp(self):
        account = ArtistAccount.objects.create(name="Manifest", slug="manifest")
        self.site = ArtistProfile.objects.create(
            account=account, name="Manifest", photo_url="https://res.cloudinary.com/demo/image/upload/v7/sobre/foto.png",
        )

    def resource(self, asset_id, public_id, **overrides):
        return {
            "asset_id": asset_id, "public_id": public_id, "resource_type": "image", "type": "upload",
            "version": 7, "format": "png", "bytes": 400, "width": 32, "height": 32,
            "secure_url": "https://example.invalid/should-not-be-exported",
            **overrides,
        }

    def run_manifest(self, resources, **overrides):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "inventory.json"
            path.write_text(json.dumps({
                "cloud_name": "demo", "complete": True, "resources": resources, **overrides,
            }), encoding="utf-8")
            output = StringIO()
            call_command("planejar_migracao_cloudinary", path, cloud_name="demo", stdout=output)
        return json.loads(output.getvalue())

    def test_candidates_are_deterministic_and_exclude_provider_urls(self):
        unused = self.resource("b", "sobre/outra")
        photo = self.resource("a", "sobre/foto")
        output = self.run_manifest([unused, photo])
        self.assertEqual(output, self.run_manifest([photo, unused]))
        self.assertEqual(output["mode"], "dry-run")
        self.assertEqual(output["unmatched_reference_count"], 0)
        candidate, unreferenced = output["assets"]
        self.assertEqual(candidate["status"], "candidate")
        self.assertEqual(candidate["sites"], [{"site_id": self.site.pk, "account_id": self.site.account_id}])
        self.assertNotIn("secure_url", candidate)
        self.assertEqual(unreferenced["status"], "no_reference_candidate")
        self.site.refresh_from_db()
        self.assertIn("sobre/foto.png", self.site.photo_url)

    def test_shared_and_ambiguous_references_require_review(self):
        ArtistProfile.objects.create(account=self.site.account, name="Shared", photo_url=self.site.photo_url)
        photo = self.resource("a", "sobre/foto")
        self.assertEqual(self.run_manifest([photo])["assets"][0]["status"], "ownership_review")
        ArtistProfile.objects.filter(pk=self.site.pk).update(photo="sobre/foto")
        alias = self.resource("b", "media/sobre/foto")
        output = self.run_manifest([photo, alias])
        self.assertEqual({row["status"] for row in output["assets"]}, {"ambiguous_reference"})

    def test_canonical_url_does_not_match_a_different_media_prefix(self):
        output = self.run_manifest([self.resource("a", "media/sobre/foto")])
        self.assertEqual(output["assets"][0]["status"], "no_reference_candidate")
        self.assertEqual(output["unmatched_reference_count"], 1)

    def test_incomplete_foreign_and_duplicate_inventories_fail(self):
        photo = self.resource("a", "sobre/foto")
        for overrides in ({"complete": False}, {"cloud_name": "other"}, {"next_cursor": "remaining"}):
            with self.subTest(overrides=overrides), self.assertRaises(CommandError):
                self.run_manifest([photo], **overrides)
        with self.assertRaises(CommandError):
            self.run_manifest([photo, photo])

    def test_assets_outside_pipeline_limits_are_reported(self):
        photo = self.resource("a", "sobre/foto", width=6000, height=6000)
        self.assertEqual(self.run_manifest([photo])["assets"][0]["status"], "outside_pipeline_limits")
