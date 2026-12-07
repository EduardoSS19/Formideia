from django.core.exceptions import ImproperlyConfigured, PermissionDenied
from django.core.files.storage.handler import StorageHandler
from django.test import SimpleTestCase

from config.r2_settings import public_media_host, tenant_r2_storage
from tenancy.r2_storage import PrivateR2Storage


class PrivateR2ConfigurationTests(SimpleTestCase):
    def test_public_media_requires_a_hostname_without_url_components(self):
        self.assertEqual(public_media_host({}), "")
        self.assertEqual(public_media_host({"TENANT_PUBLIC_MEDIA_HOST": " Media.Example.Test "}), "media.example.test")
        for host in ("https://media.example.test", "media.example.test:443", "user@media.example.test",
                     "media.example.test/path", "media.example-", "127.0.0.1"):
            with self.subTest(host=host), self.assertRaises(ImproperlyConfigured):
                public_media_host({"TENANT_PUBLIC_MEDIA_HOST": host})

    def environment(self):
        return {
            "TENANT_R2_ENABLED": "true",
            "TENANT_R2_ACCOUNT_ID": "a" * 32,
            "TENANT_R2_BUCKET": "studio-private-ci",
            "TENANT_R2_ACCESS_KEY_ID": "test-key",
            "TENANT_R2_SECRET_ACCESS_KEY": "test-secret",
        }

    def test_disabled_never_configures_a_backend_or_uses_ambient_credentials(self):
        self.assertIsNone(tenant_r2_storage({}))
        self.assertIsNone(tenant_r2_storage({
            "TENANT_R2_ENABLED": "false", "AWS_ACCESS_KEY_ID": "unrelated",
        }))
        with self.assertRaises(ImproperlyConfigured):
            tenant_r2_storage({"TENANT_R2_ENABLED": "typo"})

    def test_partial_credentials_and_invalid_endpoint_fail_closed(self):
        for name in self.environment():
            if name == "TENANT_R2_ENABLED":
                continue
            env = self.environment()
            del env[name]
            with self.assertRaises(ImproperlyConfigured):
                tenant_r2_storage(env)
        for name, value in [
            ("TENANT_R2_ACCOUNT_ID", "evil.example/path"),
            ("TENANT_R2_BUCKET", "../public"),
        ]:
            env = self.environment()
            env[name] = value
            with self.assertRaises(ImproperlyConfigured):
                tenant_r2_storage(env)

    def test_dedicated_storage_instantiates_without_network_or_public_url(self):
        config = tenant_r2_storage(self.environment())
        backend = StorageHandler({"tenant_private": config})["tenant_private"]
        self.assertIsInstance(backend, PrivateR2Storage)
        self.assertEqual(backend.bucket_name, "studio-private-ci")
        self.assertEqual(backend.endpoint_url, "https://" + "a" * 32 + ".r2.cloudflarestorage.com")
        self.assertEqual(backend.region_name, "auto")
        self.assertEqual(backend.addressing_style, "path")
        self.assertIsNone(backend.default_acl)
        self.assertFalse(backend.file_overwrite)
        self.assertEqual(backend.object_parameters["CacheControl"], "private, no-store")
        with self.assertRaises(PermissionDenied):
            backend.url("sites/1/images/example.jpg")

    def test_verified_put_checks_digest_and_refuses_ambiguous_receipt(self):
        from base64 import b64encode
        from hashlib import md5
        from unittest.mock import Mock
        from django.core.exceptions import ValidationError
        from tenancy.r2_storage import verified_put
        data = b"private bytes"
        digest = md5(data, usedforsecurity=False)
        client = Mock()
        client.put_object.return_value = {"ETag": '"' + digest.hexdigest() + '"',
                                          "ResponseMetadata": {"HTTPStatusCode": 200}}
        self.assertEqual(verified_put(client, "bucket", "key", data, "image/png"), "key")
        client.put_object.assert_called_once_with(Bucket="bucket", Key="key", Body=data,
            ContentLength=len(data), ContentMD5=b64encode(digest.digest()).decode("ascii"),
            ContentType="image/png", CacheControl="private, no-store", IfNoneMatch="*")
        client.get_object.assert_not_called()
        for response in ({"ETag": "wrong", "ResponseMetadata": {"HTTPStatusCode": 200}},
                         {"ETag": digest.hexdigest(), "ResponseMetadata": {"HTTPStatusCode": 500}}, {}):
            client.put_object.return_value = response
            with self.assertRaises(ValidationError):
                verified_put(client, "bucket", "key", data, "image/png")

    def test_verified_bundle_rejects_unregistered_key_shape_or_hash(self):
        from unittest.mock import Mock
        from hashlib import sha256
        from django.core.exceptions import ValidationError
        backend = StorageHandler({"tenant_private": tenant_r2_storage(self.environment())})["tenant_private"]
        backend.verified_client = Mock()
        data = b"private bytes"
        key = "sites/1/bundles/" + "a"*32 + "/original/" + sha256(data).hexdigest() + ".png"
        for bad in ("outside.png", key.replace("/original/", "/public/"), key):
            with self.assertRaises(ValidationError):
                backend.put_verified_bundle_object(bad, b"wrong bytes")
        backend.verified_client.put_object.assert_not_called()
