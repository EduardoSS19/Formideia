from io import BytesIO
from unittest.mock import Mock

from django.contrib.auth import get_user_model
from django.core.exceptions import PermissionDenied, ValidationError
from django.core.files.base import ContentFile
from django.core.files.storage import InMemoryStorage
from django.test import TestCase
from PIL import Image

from portfolio.models import ArtistProfile
from tenancy.media_storage import TenantMediaStorage
from tenancy.models import ArtistAccount, ArtistMembership


class TenantMediaStorageTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()
        cls.owner = User.objects.create_user(username="media-owner")
        cls.reader = User.objects.create_user(username="media-reader")
        cls.other = User.objects.create_user(username="media-other")
        a = ArtistAccount.objects.create(name="A", slug="media-a")
        b = ArtistAccount.objects.create(name="B", slug="media-b")
        cls.a = ArtistProfile.objects.create(account=a, name="A", bio="")
        cls.b = ArtistProfile.objects.create(account=b, name="B", bio="")
        ArtistMembership.objects.create(account=a, user=cls.owner, role="owner")
        ArtistMembership.objects.create(account=a, user=cls.reader, role="viewer")
        ArtistMembership.objects.create(account=b, user=cls.other, role="owner")

    def setUp(self):
        self.backend = InMemoryStorage()

    def image(self):
        stream = BytesIO()
        Image.new("RGB", (12, 12), "blue").save(stream, format="PNG", pnginfo=None)
        return ContentFile(stream.getvalue(), name="untrusted-client-name.png")

    def scope(self, user, site):
        return TenantMediaStorage(user, site.pk, storage=self.backend)

    def test_generated_keys_separate_sites_and_ignore_original_filename(self):
        a = self.scope(self.owner, self.a)
        b = self.scope(self.other, self.b)
        ka, kb = a.save_image(self.image()), b.save_image(self.image())
        self.assertRegex(ka, rf"^sites/{self.a.pk}/images/[0-9a-f]{{32}}\.jpg$")
        self.assertRegex(kb, rf"^sites/{self.b.pk}/images/[0-9a-f]{{32}}\.jpg$")
        self.assertNotEqual(ka, kb)
        with a.open_image(ka) as stored:
            self.assertEqual(Image.open(stored).format, "JPEG")
        with self.assertRaises(PermissionDenied):
            a.open_image(kb)
        with self.assertRaises(PermissionDenied):
            b.open_image(ka)
        with self.assertRaises(PermissionDenied):
            self.scope(self.other, self.a).open_image(ka)

    def test_traversal_and_noncanonical_paths_never_reach_backend(self):
        backend = Mock()
        storage = TenantMediaStorage(self.owner, self.a.pk, storage=backend)
        prefix = f"sites/{self.a.pk}/images/"
        for key in (prefix+"../secret.jpg", prefix+"a/b.jpg", prefix+"%2e%2e.jpg",
                    "/"+prefix+"0"*32+".jpg", prefix+"0"*32+".svg"):
            with self.assertRaises(PermissionDenied):
                storage.open_image(key)
        backend.open.assert_not_called()

    def test_viewer_cannot_upload_and_revoked_membership_cannot_read(self):
        a = self.scope(self.owner, self.a)
        key = a.save_image(self.image())
        reader = self.scope(self.reader, self.a)
        with reader.open_image(key) as stored:
            self.assertTrue(stored.read(1))
        with self.assertRaises(PermissionDenied):
            reader.save_image(self.image())
        ArtistMembership.objects.filter(account=self.a.account, user=self.owner).update(is_active=False)
        with self.assertRaises(PermissionDenied):
            a.open_image(key)
        with self.assertRaises(PermissionDenied):
            a.save_image(self.image())

    def test_nonimage_and_animated_uploads_rejected_without_storage_write(self):
        backend = Mock()
        a = TenantMediaStorage(self.owner, self.a.pk, storage=backend)
        with self.assertRaises(ValidationError):
            a.save_image(ContentFile(b"<svg/>", name="fake.png"))
        stream = BytesIO()
        Image.new("RGB", (8,8), "blue").save(stream, format="GIF", save_all=True, append_images=[Image.new("RGB", (8,8), "red")])
        with self.assertRaises(ValidationError):
            a.save_image(ContentFile(stream.getvalue(), name="animated.png"))
        backend.save.assert_not_called()
