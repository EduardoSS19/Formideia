from io import BytesIO
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, RequestFactory, override_settings
from django.contrib.auth.models import AnonymousUser
from unittest.mock import patch
import json
from portfolio.views import portfolio_data
from tenancy.cloudinary_accounts import CloudinaryConnectionError
from django.urls import reverse
from PIL import Image
from portfolio.models import ArtistProfile, Category, Work
from tenancy.models import ArtistAccount, ArtistMembership, TenantAsset, TenantWorkCover

@override_settings(TENANT_CLOUDINARY_UPLOADS_ENABLED=True, STORAGES={
    "default":{"BACKEND":"django.core.files.storage.InMemoryStorage"},
    "staticfiles":{"BACKEND":"django.contrib.staticfiles.storage.StaticFilesStorage"},
})
class TenantCloudinaryMediaTests(TestCase):
    def setUp(self):
        User=get_user_model()
        self.owner=User.objects.create_user("cloud-owner")
        self.viewer=User.objects.create_user("cloud-viewer")
        a=ArtistAccount.objects.create(name="One",slug="cloud-one")
        b=ArtistAccount.objects.create(name="Two",slug="cloud-two")
        self.site=ArtistProfile.objects.create(account=a,name="One")
        other=ArtistProfile.objects.create(account=b,name="Two")
        ArtistMembership.objects.create(account=a,user=self.owner,role="owner")
        ArtistMembership.objects.create(account=a,user=self.viewer,role="viewer")
        self.work=Work.objects.create(category=Category.objects.create(portfolio=self.site,title="One",key="one"),title="One",is_active=True)
        self.other=Work.objects.create(category=Category.objects.create(portfolio=other,title="Two",key="two"),title="Two")
        self.client.force_login(self.owner)

    def file(self):
        b=BytesIO()
        Image.new("RGB",(12,8),"blue").save(b,format="PNG")
        return SimpleUploadedFile("photo.png",b.getvalue(),content_type="image/png")

    def url(self,name,work=None,**kwargs):
        return reverse(name,kwargs={"site_id":self.site.pk,"work_id":(work or self.work).pk,**kwargs})

    def test_upload_and_update_live_work_without_publication_queue(self):
        response=self.client.post(self.url("tenant-cloudinary-cover"),{"image":self.file()})
        self.assertEqual(response.status_code,200,response.content)
        self.work.refresh_from_db()
        self.assertTrue(self.work.is_active)
        self.assertIn(f"sites/{self.site.pk}/works/{self.work.pk}/",self.work.image.name)
        gallery=self.url("tenant-cloudinary-gallery")
        a=self.client.post(gallery,{"image":self.file()})
        b=self.client.post(gallery,{"image":self.file()})
        self.assertEqual(a.status_code,201,a.content)
        self.assertEqual(b.status_code,201,b.content)
        ids=[b.json()["id"],a.json()["id"]]
        self.assertEqual(self.client.patch(gallery,{"imageIds":ids},content_type="application/json").status_code,200)
        self.assertEqual([i["id"] for i in self.client.get(gallery).json()["results"]],ids)

    def test_site_and_viewer_isolation(self):
        self.assertEqual(self.client.post(self.url("tenant-cloudinary-cover",self.other),{"image":self.file()}).status_code,404)
        self.client.force_login(self.viewer)
        self.assertEqual(self.client.post(self.url("tenant-cloudinary-cover"),{"image":self.file()}).status_code,403)

    @override_settings(TENANT_CLOUDINARY_UPLOADS_ENABLED=False)
    def test_opt_in_disabled(self):
        self.assertEqual(self.client.post(self.url("tenant-cloudinary-cover"),{"image":self.file()}).status_code,503)

    def public_works(self, site=None):
        request = RequestFactory().get("/api/portfolio/")
        request.user = AnonymousUser()
        request.tenant_portfolio = site or self.site
        response = portfolio_data(request)
        self.assertEqual(response.status_code, 200)
        self.assertIn("no-store", response["Cache-Control"])
        return [work for category in json.loads(response.content)["categorias"] for work in category["obras"]]

    def test_saved_live_changes_reach_public_serializer_without_republish(self):
        self.assertEqual(self.client.patch(self.url("tenant-work-detail"), {"title": "Novo título"}, content_type="application/json").status_code, 200)
        cover = self.client.post(self.url("tenant-cloudinary-cover"), {"image": self.file()})
        self.assertEqual(cover.status_code, 200, cover.content)
        gallery = self.url("tenant-cloudinary-gallery")
        a = self.client.post(gallery, {"image": self.file()})
        b = self.client.post(gallery, {"image": self.file()})
        self.assertEqual(a.status_code, 201, a.content)
        self.assertEqual(b.status_code, 201, b.content)
        self.assertEqual(self.client.patch(gallery, {"imageIds": [b.json()["id"], a.json()["id"]]}, content_type="application/json").status_code, 200)
        live = self.public_works()[0]
        self.assertEqual(live["titulo"], "Novo título")
        self.assertEqual(live["imagens"], [cover.json()["image"], b.json()["url"], a.json()["url"]])
        preview = self.client.get(reverse("tenant-published-preview", kwargs={"site_id": self.site.pk}))
        self.assertEqual(preview.status_code, 200)
        self.assertEqual(preview.json()["categorias"][0]["obras"][0], live)
        replace = self.client.post(self.url("tenant-cloudinary-gallery-item", image_id=b.json()["id"]), {"image": self.file()})
        self.assertEqual(replace.status_code, 200, replace.content)
        self.assertEqual(self.public_works()[0]["imagens"][1], replace.json()["url"])
        self.assertNotIn(b.json()["url"], self.public_works()[0]["imagens"])
        self.assertEqual(self.client.post(self.url("tenant-cloudinary-gallery-delete", image_id=a.json()["id"])).status_code, 200)
        self.assertEqual(self.public_works()[0]["imagens"], [cover.json()["image"], replace.json()["url"]])

    def test_draft_edits_do_not_publish_and_failed_upload_keeps_live_cover(self):
        draft = Work.objects.create(category=self.work.category, title="Rascunho privado", is_active=False)
        uploaded = self.client.post(self.url("tenant-cloudinary-cover", draft), {"image": self.file()})
        self.assertEqual(uploaded.status_code, 200, uploaded.content)
        self.assertEqual(self.client.patch(self.url("tenant-work-detail", draft), {"title": "Rascunho editado"}, content_type="application/json").status_code, 200)
        draft.refresh_from_db()
        self.assertFalse(draft.is_active)
        self.assertNotIn("Rascunho editado", [work["titulo"] for work in self.public_works()])
        # This verifies public listing isolation, not secrecy of legacy Cloudinary URLs.
        self.assertNotIn(uploaded.json()["image"], json.dumps(self.public_works()))
        cover = self.client.post(self.url("tenant-cloudinary-cover"), {"image": self.file()})
        self.assertEqual(cover.status_code, 200, cover.content)
        with patch("tenancy.cloudinary_media_api.store", side_effect=CloudinaryConnectionError):
            failed = self.client.post(self.url("tenant-cloudinary-cover"), {"image": self.file()})
        self.assertEqual(failed.status_code, 503)
        self.assertEqual(self.public_works()[0]["imagem"], cover.json()["image"])
        self.assertEqual(self.client.post(self.url("tenant-work-publish", draft), {"published": True}, content_type="application/json").status_code, 200)
        self.assertIn("Rascunho editado", [work["titulo"] for work in self.public_works()])
