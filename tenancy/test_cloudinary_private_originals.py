from io import BytesIO
from types import SimpleNamespace
from unittest.mock import patch

from django.test import SimpleTestCase

from .cloudinary_accounts import CloudinaryConnectionError
from .cloudinary_private_originals import store_private_original, original_download_url

MODULE = "tenancy.cloudinary_private_originals"


class PrivateOriginalTests(SimpleTestCase):
    def setUp(self):
        self.connection = SimpleNamespace(cloud_name="private-test")
        self.ref = "tenant-original/7/private-test/o-" + "a" * 32 + ".png"

    @patch(MODULE + ".provider_request")
    @patch(MODULE + ".unseal", return_value=("key", "secret"))
    @patch(MODULE + "._connection")
    def test_original_upload_is_authenticated_and_bytes_unchanged(self, connection, unseal, provider):
        connection.return_value = self.connection
        def upload(method, cloud, credentials, path, **kwargs):
            self.assertEqual((method, cloud, credentials, path),
                             ("POST", "private-test", ("key", "secret"), "image/upload"))
            self.assertEqual(kwargs["data"]["type"], "authenticated")
            self.assertEqual(kwargs["data"]["overwrite"], "false")
            self.assertEqual(kwargs["files"]["file"][1].read(), b"original")
            return {"public_id": kwargs["data"]["public_id"], "resource_type": "image",
                    "type": "authenticated", "format": "png"}
        provider.side_effect = upload
        ref = store_private_original(7, BytesIO(b"original"), "png")
        self.assertTrue(ref.startswith("tenant-original/7/private-test/o-"))
        self.assertTrue(ref.endswith(".png"))
        connection.assert_called_once_with(7)

    @patch(MODULE + ".provider_request")
    @patch(MODULE + ".unseal", return_value=("key", "secret"))
    @patch(MODULE + "._connection")
    def test_public_response_rejected(self, connection, unseal, provider):
        connection.return_value = self.connection
        provider.side_effect = lambda *args, **kw: {
            "public_id": kw["data"]["public_id"], "resource_type": "image",
            "type": "upload", "format": "png"}
        with self.assertRaises(CloudinaryConnectionError):
            store_private_original(7, BytesIO(b"original"), "png")

    @patch(MODULE + ".TenantCloudinaryConnection.objects.filter")
    @patch(MODULE + ".provider_request")
    def test_no_shared_fallback(self, provider, query):
        query.return_value.first.return_value = None
        with self.assertRaises(CloudinaryConnectionError):
            store_private_original(7, BytesIO(b"original"), "png")
        provider.assert_not_called()

    @patch(MODULE + ".private_download_url")
    @patch(MODULE + "._connection")
    def test_cross_account_and_malformed_reference_rejected(self, connection, sign):
        for ref in (self.ref, "https://example.com/private"):
            with self.assertRaises(CloudinaryConnectionError):
                original_download_url(8, ref)
        connection.assert_not_called()
        sign.assert_not_called()

    @patch(MODULE + ".private_download_url")
    @patch(MODULE + "._connection")
    def test_changed_cloud_rejected(self, connection, sign):
        connection.return_value = SimpleNamespace(cloud_name="another-cloud")
        with self.assertRaises(CloudinaryConnectionError):
            original_download_url(7, self.ref)
        sign.assert_not_called()

    @patch(MODULE + ".time.time", return_value=1000)
    @patch(MODULE + ".private_download_url", return_value="https://api.cloudinary.com/signed")
    @patch(MODULE + ".unseal", return_value=("key", "secret"))
    @patch(MODULE + "._connection")
    def test_download_has_short_expiry_and_explicit_credentials(self, connection, unseal, sign, clock):
        connection.return_value = self.connection
        original_download_url(7, self.ref)
        sign.assert_called_once_with("o-" + "a" * 32, "png", resource_type="image",
            type="authenticated", cloud_name="private-test", api_key="key",
            api_secret="secret", expires_at=1120, attachment=True)

    @patch(MODULE + ".provider_request")
    @patch(MODULE + "._connection")
    def test_unsupported_format_does_not_contact_provider(self, connection, provider):
        with self.assertRaises(CloudinaryConnectionError):
            store_private_original(7, BytesIO(b"original"), "svg")
        connection.assert_not_called()
        provider.assert_not_called()
