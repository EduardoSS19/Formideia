from io import BytesIO
from unittest.mock import Mock

from django.contrib.auth import get_user_model
from django.core.exceptions import PermissionDenied, ValidationError
from django.core.files.storage import InMemoryStorage
from django.test import TestCase
from PIL import Image

from portfolio.models import ArtistProfile
from tenancy.image_bundles import TenantImageBundles
from tenancy.models import ArtistAccount, ArtistMembership, TenantAsset
from tenancy.usage import usage_inventory


class ImageBundleStorageTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()
        cls.owner = User.objects.create_user("bundle-owner")
        cls.reader = User.objects.create_user("bundle-reader")
        cls.outsider = User.objects.create_user("bundle-outsider")
        cls.account = ArtistAccount.objects.create(name="Bundle account", slug="bundle-account")
        cls.site = ArtistProfile.objects.create(account=cls.account, name="Bundle site", bio="")
        cls.sibling = ArtistProfile.objects.create(account=cls.account, name="Sibling", bio="")
        ArtistMembership.objects.create(account=cls.account, user=cls.owner, role="owner")
        ArtistMembership.objects.create(account=cls.account, user=cls.reader, role="viewer")

    def image(self):
        stream = BytesIO()
        Image.new("RGBA", (24, 16), (15, 90, 180, 128)).save(stream, format="PNG")
        return stream.getvalue()

    def test_original_and_all_variants_count_toward_account_quota(self):
        backend = InMemoryStorage()
        original = self.image()
        service = TenantImageBundles(self.owner, self.site.pk, storage=backend)
        result = service.save_bundle(BytesIO(original))
        with backend.open(result["original_key"], "rb") as stream:
            self.assertEqual(stream.read(), original)
        rows = list(TenantAsset.objects.filter(portfolio=self.site))
        self.assertEqual(len(rows), 3)
        self.assertTrue(all(row.state == TenantAsset.State.STORED for row in rows))
        self.assertEqual(sum(row.size_bytes for row in rows), result["total_bytes"])
        for row in rows:
            self.assertEqual(backend.size(row.storage_key), row.size_bytes)
        sites, accounts, totals = usage_inventory()
        row = next(row for row in sites if row["site"].pk == self.site.pk)
        self.assertEqual(row["original_bytes"], len(original))
        self.assertEqual(row["rendition_bytes"], result["total_bytes"] - len(original))
        self.assertEqual(accounts[self.account.pk]["original_bytes"], len(original))
        self.assertEqual(totals["stored_bytes"], result["total_bytes"])
        ArtistAccount.objects.filter(pk=self.account.pk).update(storage_limit_bytes=result["total_bytes"])
        with self.assertRaises(ValidationError):
            TenantImageBundles(self.owner, self.sibling.pk, storage=backend).save_bundle(BytesIO(original))
        self.assertEqual(TenantAsset.objects.count(), 3)

    def test_quota_and_permissions_block_writes(self):
        backend = Mock()
        ArtistAccount.objects.filter(pk=self.account.pk).update(storage_limit_bytes=1)
        for user in (self.reader, self.outsider):
            with self.assertRaises(PermissionDenied):
                TenantImageBundles(user, self.site.pk, storage=backend).save_bundle(BytesIO(self.image()))
        with self.assertRaises(ValidationError):
            TenantImageBundles(self.owner, self.site.pk, storage=backend).save_bundle(BytesIO(self.image()))
        backend.save.assert_not_called()
        self.assertFalse(TenantAsset.objects.exists())

    def test_partial_write_retains_entire_bundle_reservation(self):
        backend = InMemoryStorage()
        real_save = backend.save
        calls = []
        def fail_second(name, content):
            calls.append(name)
            if len(calls) == 2:
                raise OSError("network failed")
            return real_save(name, content)
        backend.save = fail_second
        with self.assertRaises(OSError):
            TenantImageBundles(self.owner, self.site.pk, storage=backend).save_bundle(BytesIO(self.image()))
        rows = list(TenantAsset.objects.filter(portfolio=self.site))
        self.assertEqual(len(rows), 3)
        self.assertTrue(all(row.state == TenantAsset.State.FAILED for row in rows))
        self.assertTrue(backend.exists(calls[0]))
        sites, _, _ = usage_inventory()
        row = next(row for row in sites if row["site"].pk == self.site.pk)
        self.assertEqual(row["stored_bytes"], 0)
        self.assertEqual(row["reserved_bytes"], sum(item.size_bytes for item in rows))

    def test_same_size_corruption_fails_integrity_check(self):
        backend = InMemoryStorage()
        real_open = backend.open
        def corrupted(name, mode="rb"):
            with real_open(name, mode) as stream:
                data = stream.read()
            return BytesIO(b"X" * len(data))
        backend.open = corrupted
        with self.assertRaises(ValidationError):
            TenantImageBundles(self.owner, self.site.pk, storage=backend).save_bundle(BytesIO(self.image()))
        self.assertEqual(TenantAsset.objects.filter(state=TenantAsset.State.FAILED).count(), 3)

    def test_stream_verification_checks_length_without_separate_head(self):
        from tenancy.image_bundles import _verify_object
        backend = Mock()
        backend.open.side_effect = lambda *args: BytesIO(b"correct")
        _verify_object(backend, "object", b"correct")
        backend.size.assert_not_called()
        for wrong in (b"short", b"correct-extra", b"CORRECT"):
            backend.open.side_effect = lambda *args, wrong=wrong: BytesIO(wrong)
            with self.assertRaises(ValidationError):
                _verify_object(backend, "object", b"correct")

    def test_opt_in_verified_put_retains_ledger_and_no_readback(self):
        from django.test import override_settings
        from tenancy.r2_storage import PrivateR2Storage
        backend = Mock(spec=PrivateR2Storage)
        backend.put_verified_bundle_object.side_effect = lambda key, data: key
        with override_settings(TENANT_R2_VERIFIED_PUT=True, TENANT_MEDIA_COMPACT_VARIANTS=True):
            result = TenantImageBundles(self.owner, self.site.pk, storage=backend).save_bundle(BytesIO(self.image()))
        self.assertEqual(backend.put_verified_bundle_object.call_count, 3)
        backend.save.assert_not_called()
        backend.open.assert_not_called()
        self.assertEqual(TenantAsset.objects.filter(state=TenantAsset.State.STORED).count(), 3)
        self.assertEqual(sum(a.size_bytes for a in TenantAsset.objects.all()), result["total_bytes"])

    def test_opt_in_verified_put_does_not_fallback_on_uncertain_write(self):
        from django.test import override_settings
        from tenancy.r2_storage import PrivateR2Storage
        backend = Mock(spec=PrivateR2Storage)
        backend.put_verified_bundle_object.side_effect = OSError("ambiguous")
        with override_settings(TENANT_R2_VERIFIED_PUT=True), self.assertRaises(OSError):
            TenantImageBundles(self.owner, self.site.pk, storage=backend).save_bundle(BytesIO(self.image()))
        backend.save.assert_not_called()
        backend.open.assert_not_called()
        self.assertEqual(TenantAsset.objects.filter(state=TenantAsset.State.FAILED).count(), 3)

    def test_parallel_put_is_bounded_and_marks_complete_after_all_writes(self):
        from threading import Barrier, Lock
        from django.test import override_settings
        from tenancy.r2_storage import PrivateR2Storage
        backend = Mock(spec=PrivateR2Storage)
        backend.verified_client = Mock()
        barrier, lock = Barrier(2, timeout=5), Lock()
        keys = []
        def put(key, data):
            with lock:
                keys.append(key)
                n = len(keys)
            if n <= 2:
                barrier.wait()
            return key
        backend.put_verified_bundle_object.side_effect = put
        with override_settings(TENANT_R2_VERIFIED_PUT=True, TENANT_R2_PARALLEL_PUT=True):
            TenantImageBundles(self.owner, self.site.pk, storage=backend).save_bundle(BytesIO(self.image()))
        self.assertEqual(len(set(keys)), 3)
        self.assertEqual(TenantAsset.objects.filter(state=TenantAsset.State.STORED).count(), 3)
        backend.open.assert_not_called()

    def test_parallel_put_failure_retains_all_reservations(self):
        from django.test import override_settings
        from tenancy.r2_storage import PrivateR2Storage
        backend = Mock(spec=PrivateR2Storage)
        backend.verified_client = Mock()
        backend.put_verified_bundle_object.side_effect = OSError("uncertain")
        with override_settings(TENANT_R2_VERIFIED_PUT=True, TENANT_R2_PARALLEL_PUT=True), self.assertRaises(OSError):
            TenantImageBundles(self.owner, self.site.pk, storage=backend).save_bundle(BytesIO(self.image()))
        self.assertEqual(TenantAsset.objects.filter(state=TenantAsset.State.FAILED).count(), 3)
        backend.open.assert_not_called()
