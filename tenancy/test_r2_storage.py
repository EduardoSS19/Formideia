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
