from io import BytesIO
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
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
