from io import BytesIO
from hashlib import sha256
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.urls import reverse
from PIL import Image

from portfolio.models import ArtistProfile, Category, Work
from tenancy.models import ArtistAccount, ArtistMembership, TenantCloudinaryOriginal
from tenancy.cloudinary_accounts import CloudinaryConnectionError

MODULE = "tenancy.cloudinary_original_api"


@override_settings(TENANT_CLOUDINARY_PRIVATE_ORIGINALS_ENABLED=True)
class OriginalVaultTests(TestCase):
    def setUp(self):
        U = get_user_model()
        self.owner = U.objects.create_user("vault-owner")
        self.viewer = U.objects.create_user("vault-viewer")
        self.a = ArtistAccount.objects.create(name="A", slug="vault-a")
        self.b = ArtistAccount.objects.create(name="B", slug="vault-b")
        self.site = ArtistProfile.objects.create(account=self.a, name="A")
        self.other = ArtistProfile.objects.create(account=self.b, name="B")
        self.same_account = ArtistProfile.objects.create(account=self.a, name="Other A")
        ArtistMembership.objects.create(account=self.a, user=self.owner, role="owner")
        ArtistMembership.objects.create(account=self.b, user=self.owner, role="owner")
        ArtistMembership.objects.create(account=self.a, user=self.viewer, role="viewer")
        self.work = self.make_work(self.site, "one")
        self.other_work = self.make_work(self.other, "two")
        self.same_work = self.make_work(self.same_account, "three")
        self.reference = f"tenant-original/{self.a.pk}/private-test/o-" + "a"*32 + ".png"
        out = BytesIO()
        Image.new("RGB", (12, 8), "red").save(out, format="PNG")
        self.raw = out.getvalue()
        self.client.force_login(self.owner)

    def make_work(self, site, key):
        return Work.objects.create(category=Category.objects.create(portfolio=site, title=key, key=key), title=key, is_active=False)

    def url(self, site=None, work=None, original=None):
        kwargs = {"site_id": (site or self.site).pk, "work_id": (work or self.work).pk}
        if original is not None:
            kwargs["original_id"] = original
        return reverse("tenant-cloudinary-originals" if original is None else "tenant-cloudinary-original-download", kwargs=kwargs)

    def file(self):
        return SimpleUploadedFile("original.png", self.raw, content_type="image/png")

    @patch(MODULE + ".store_private_original")
    @patch(MODULE + ".original_download_url")
    def test_upload_list_download_scope_and_public_fields(self, sign, store):
        store.return_value = self.reference
        sign.return_value = "https://api.cloudinary.com/signed"
        result = self.client.post(self.url(), {"image": self.file()})
        self.assertEqual(result.status_code, 201, result.content)
        row = TenantCloudinaryOriginal.objects.get()
        self.assertEqual(row.sha256, sha256(self.raw).hexdigest())
        self.assertEqual(row.created_by, self.owner)
        self.assertNotContains(result, self.reference, status_code=201)
        self.work.refresh_from_db()
        self.assertFalse(self.work.image)
        self.assertEqual(self.work.gallery_images.count(), 0)
        self.assertEqual(self.client.get(self.url()).json()["results"][0]["id"], row.pk)
        for site, work in [(self.other, self.other_work), (self.same_account, self.same_work), (self.site, self.other_work)]:
            self.assertEqual(self.client.get(self.url(site, work, row.pk)).status_code, 404)
        sign.assert_not_called()
        response = self.client.get(self.url(original=row.pk))
        self.assertEqual(response.status_code, 302)
        self.assertIn("no-store", response["Cache-Control"])
        self.assertEqual(response["Referrer-Policy"], "no-referrer")
        sign.assert_called_once_with(self.a.pk, self.reference)
        self.client.force_login(self.viewer)
        self.assertEqual(self.client.get(self.url(original=row.pk)).status_code, 403)
        self.assertEqual(self.client.post(self.url(), {"image": self.file()}).status_code, 403)
        self.client.logout()
        self.assertEqual(self.client.get(self.url(original=row.pk)).status_code, 401)

    @patch(MODULE + ".store_private_original", side_effect=CloudinaryConnectionError)
    def test_failure_no_record_or_fallback(self, store):
        response = self.client.post(self.url(), {"image": self.file()})
        self.assertEqual(response.status_code, 503)
        self.assertFalse(TenantCloudinaryOriginal.objects.exists())

    @override_settings(TENANT_CLOUDINARY_PRIVATE_ORIGINALS_ENABLED=False)
    def test_disabled(self):
        self.assertEqual(self.client.get(self.url()).status_code, 503)
