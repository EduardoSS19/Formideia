from io import BytesIO
from unittest.mock import patch
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, Client, override_settings
from django.urls import reverse
from PIL import Image
from portfolio.models import ArtistProfile
from tenancy.models import ArtistAccount, ArtistMembership, TenantAsset, TenantImageUploadJob
from tenancy.image_pipeline import MAX_BUNDLE_BYTES
from tenancy.image_upload_queue import process_next
from tenancy.test_image_upload_queue import VerifiedMemoryStorage


@override_settings(TENANT_MEDIA_QUEUE_ENABLED=True, TENANT_MEDIA_UPLOADS_ENABLED=True,
                   TENANT_R2_VERIFIED_PUT=True, TENANT_MEDIA_COMPACT_VARIANTS=True)
class ImageQueueApiTests(TestCase):
    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)
        self.owner = get_user_model().objects.create_user("api-owner")
        self.other = get_user_model().objects.create_user("api-other")
        self.viewer = get_user_model().objects.create_user("api-viewer")
        self.account = ArtistAccount.objects.create(name="Queue", slug="api-queue", storage_limit_bytes=MAX_BUNDLE_BYTES*8)
        self.site = ArtistProfile.objects.create(account=self.account, name="Site", bio="")
        self.sibling = ArtistProfile.objects.create(account=self.account, name="Sibling", bio="")
        ArtistMembership.objects.create(account=self.account, user=self.owner, role="owner")
        ArtistMembership.objects.create(account=self.account, user=self.viewer, role="viewer")
        self.storage = VerifiedMemoryStorage()
        p = patch("tenancy.image_upload_queue.storage_for", return_value=self.storage)
        p.start()
        self.addCleanup(p.stop)
        p = patch("tenancy.image_queue_api.enabled", return_value=True)
        p.start()
        self.addCleanup(p.stop)
        self.client.force_login(self.owner)

    def intake(self):
        return reverse("tenant-image-intake", args=[self.site.pk])

    def image(self):
        data = BytesIO()
        Image.new("RGB", (32, 24), "blue").save(data, format="PNG")
        return SimpleUploadedFile("image.png", data.getvalue(), content_type="image/png")

    def send(self):
        return self.client.post(self.intake(), {"image": self.image()})

    def status(self, job, site=None):
        return reverse("tenant-image-status", args=[(site or self.site).pk, job])

    def test_intake_and_status_until_ready(self):
        response = self.send()
        self.assertEqual(response.status_code, 202)
        job = response.json()["id"]
        self.assertEqual(response.json()["status"], "queued")
        self.assertEqual(len(self.storage.puts), 1)
        self.assertEqual(self.client.get(self.status(job)).json(), {"id": job, "status": "queued"})
        self.assertTrue(process_next(private=self.storage))
        result = self.client.get(self.status(job)).json()
        self.assertEqual(result["status"], "succeeded")
        self.assertTrue(result["item"]["variants"])
        self.assertNotIn("/original/", str(result))
        self.assertNotIn("storage_key", str(result))

    def test_category_is_reserved_at_intake_and_preserved_after_processing(self):
        response=self.client.post(self.intake(), {"image":self.image(),"category":"  Ensaio  externo  "})
        self.assertEqual(response.status_code,202,response.content)
        job=response.json()["id"]
        self.assertEqual(TenantImageUploadJob.objects.get(pk=job).original.library_category,"Ensaio externo")
        self.assertTrue(process_next(private=self.storage))
        self.assertEqual(self.client.get(self.status(job)).json()["item"]["category"],"Ensaio externo")
        self.assertEqual(self.client.post(self.intake(),{"image":self.image(),"category":"x"*101}).status_code,400)

    def test_isolation_and_revocation(self):
        job = self.send().json()["id"]
        self.assertEqual(self.client.get(self.status(job, self.sibling)).status_code, 404)
        self.client.force_login(self.viewer)
        self.assertEqual(self.client.get(self.status(job)).status_code, 404)
        self.assertEqual(self.send().status_code, 403)
        self.client.force_login(self.other)
        self.assertEqual(self.client.get(self.status(job)).status_code, 404)
        self.assertEqual(self.send().status_code, 404)
        self.client.logout()
        self.assertEqual(self.client.get(self.status(job)).status_code, 401)

    def test_quota_and_uncertain_write(self):
        self.account.storage_limit_bytes = 1
        self.account.save(update_fields=["storage_limit_bytes"])
        self.assertEqual(self.send().status_code, 409)
        self.assertFalse(TenantAsset.objects.exists())
        self.account.storage_limit_bytes = MAX_BUNDLE_BYTES*8
        self.account.save(update_fields=["storage_limit_bytes"])
        with patch.object(self.storage, "put_verified_bundle_object", side_effect=OSError("private detail")):
            response = self.send()
        self.assertEqual(response.status_code, 503)
        self.assertNotIn("private detail", str(response.content))
        self.assertEqual(TenantImageUploadJob.objects.get().status, "failed")
        self.assertEqual(TenantAsset.objects.get().size_bytes, MAX_BUNDLE_BYTES)

    def test_csrf(self):
        client = Client(enforce_csrf_checks=True)
        client.force_login(self.owner)
        self.assertEqual(client.post(self.intake(), {"image": self.image()}).status_code, 403)
        self.assertFalse(TenantAsset.objects.exists())

    @override_settings(TENANT_MEDIA_QUEUE_ENABLED=False)
    def test_disabled(self):
        self.assertEqual(self.send().status_code, 503)
        self.assertFalse(TenantAsset.objects.exists())
