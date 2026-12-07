from io import BytesIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.exceptions import PermissionDenied, ValidationError
from django.core.files.base import ContentFile
from django.core.files.storage import InMemoryStorage
from django.test import TestCase, override_settings
from PIL import Image

from portfolio.models import ArtistProfile
from tenancy.image_pipeline import MAX_BUNDLE_BYTES
from tenancy.image_upload_queue import enqueue, process_next, claim_job, recover_interrupted_jobs
from tenancy.models import ArtistAccount, ArtistMembership, TenantAsset, TenantImageUploadJob


class VerifiedMemoryStorage(InMemoryStorage):
    def __init__(self):
        super().__init__()
        self.puts = []

    def put_verified_bundle_object(self, key, data):
        self.puts.append(key)
        return self.save(key, ContentFile(data))


@override_settings(TENANT_MEDIA_QUEUE_ENABLED=True, TENANT_MEDIA_UPLOADS_ENABLED=True,
                   TENANT_R2_VERIFIED_PUT=True, TENANT_MEDIA_COMPACT_VARIANTS=True)
class ImageUploadQueueTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()
        cls.owner = User.objects.create_user("queue-owner")
        cls.other = User.objects.create_user("queue-other")
        cls.account = ArtistAccount.objects.create(name="Queue", slug="image-queue", storage_limit_bytes=MAX_BUNDLE_BYTES * 8)
        cls.site = ArtistProfile.objects.create(account=cls.account, name="Queue site", bio="")
        ArtistMembership.objects.create(account=cls.account, user=cls.owner, role="owner")

    def image(self):
        data = BytesIO()
        Image.new("RGBA", (32, 24), (20, 30, 40, 128)).save(data, format="PNG")
        return data.getvalue()

    def test_original_is_uploaded_once_and_invisible_until_worker_finishes(self):
        storage = VerifiedMemoryStorage()
        source = self.image()
        with patch("tenancy.image_upload_queue.prepare_image") as prepare:
            job = enqueue(self.owner, self.site.pk, BytesIO(source), private=storage)
            prepare.assert_not_called()
        self.assertEqual(job.status, "queued")
        self.assertEqual(job.original.size_bytes, MAX_BUNDLE_BYTES)
        self.assertEqual(storage.puts, [job.original.storage_key])
        self.assertFalse(TenantAsset.objects.filter(state=TenantAsset.State.STORED).exists())
        self.assertTrue(process_next(private=storage))
        job.refresh_from_db()
        self.assertEqual(job.status, "succeeded")
        self.assertEqual(job.original.size_bytes, len(source))
        self.assertEqual(storage.puts.count(job.original.storage_key), 1)
        self.assertEqual(TenantAsset.objects.filter(state=TenantAsset.State.STORED).count(), 3)
        for asset in TenantAsset.objects.all():
            self.assertEqual(asset.size_bytes, storage.size(asset.storage_key))
        self.assertFalse(process_next(private=storage))

    def test_permissions_and_quota_are_checked_before_original_put(self):
        storage = VerifiedMemoryStorage()
        with self.assertRaises(PermissionDenied):
            enqueue(self.other, self.site.pk, BytesIO(self.image()), private=storage)
        self.account.storage_limit_bytes = MAX_BUNDLE_BYTES - 1
        self.account.save(update_fields=["storage_limit_bytes"])
        with self.assertRaises(ValidationError):
            enqueue(self.owner, self.site.pk, BytesIO(self.image()), private=storage)
        self.assertEqual(storage.puts, [])
        self.assertFalse(TenantAsset.objects.exists())

    def test_quota_reservation_blocks_next_job_before_worker(self):
        storage = VerifiedMemoryStorage()
        self.account.storage_limit_bytes = MAX_BUNDLE_BYTES
        self.account.save(update_fields=["storage_limit_bytes"])
        enqueue(self.owner, self.site.pk, BytesIO(self.image()), private=storage)
        with self.assertRaises(ValidationError):
            enqueue(self.owner, self.site.pk, BytesIO(self.image()), private=storage)
        self.assertEqual(len(storage.puts), 1)

    def test_worker_failure_retains_reservation_and_does_not_retry(self):
        storage = VerifiedMemoryStorage()
        job = enqueue(self.owner, self.site.pk, BytesIO(self.image()), private=storage)
        with patch.object(storage, "put_verified_bundle_object", side_effect=OSError("uncertain")):
            self.assertTrue(process_next(private=storage))
        job.refresh_from_db()
        self.assertEqual(job.status, "failed")
        self.assertEqual(job.error, "reconciliation_required")
        self.assertEqual(TenantAsset.objects.filter(state=TenantAsset.State.FAILED).count(), 3)
        self.assertFalse(process_next(private=storage))

    def test_interrupted_job_not_replayed(self):
        storage = VerifiedMemoryStorage()
        job = enqueue(self.owner, self.site.pk, BytesIO(self.image()), private=storage)
        self.assertEqual(claim_job(), job.pk)
        self.assertEqual(recover_interrupted_jobs(), 1)
        job.refresh_from_db()
        self.assertEqual(job.status, "failed")
        self.assertEqual(job.original.state, TenantAsset.State.FAILED)
        self.assertEqual(job.original.size_bytes, MAX_BUNDLE_BYTES)
        self.assertFalse(process_next(private=storage))

    def test_membership_revocation_prevents_processing(self):
        storage = VerifiedMemoryStorage()
        job = enqueue(self.owner, self.site.pk, BytesIO(self.image()), private=storage)
        ArtistMembership.objects.filter(user=self.owner, account=self.account).delete()
        self.assertTrue(process_next(private=storage))
        job.refresh_from_db()
        self.assertEqual(job.status, "failed")
        self.assertEqual(len(storage.puts), 1)

    @override_settings(TENANT_MEDIA_QUEUE_ENABLED=False)
    def test_disabled_queue_never_writes(self):
        storage = VerifiedMemoryStorage()
        with self.assertRaises(PermissionDenied):
            enqueue(self.owner, self.site.pk, BytesIO(self.image()), private=storage)
        self.assertFalse(process_next(private=storage))
        self.assertEqual(storage.puts, [])
