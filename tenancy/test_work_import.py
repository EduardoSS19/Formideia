from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse

from portfolio.models import ArtistProfile, Category, Work
from tenancy.models import ArtistAccount, ArtistMembership


class WorkImportTests(TestCase):
    def test_preview_commit_and_site_scope(self):
        user = get_user_model().objects.create_user(username="import-owner")
        viewer = get_user_model().objects.create_user(username="import-viewer")
        a = ArtistAccount.objects.create(name="A",slug="import-a")
        b = ArtistAccount.objects.create(name="B",slug="import-b")
        sa = ArtistProfile.objects.create(account=a,name="A")
        sb = ArtistProfile.objects.create(account=b,name="B")
        ArtistMembership.objects.create(account=a,user=user,role="owner")
        ArtistMembership.objects.create(account=b,user=user,role="owner")
        ArtistMembership.objects.create(account=a,user=viewer,role="viewer")
        ca = Category.objects.create(portfolio=sa,title="A",key="import-a")
        cb = Category.objects.create(portfolio=sb,title="B",key="import-b")
        url = reverse("tenant-works-import",kwargs={"site_id":sa.pk})
        data = dict(csv='title;year;description\nObra A;2025;"texto; vírgula"\nObra B;;Outro',categoryId=ca.pk,delimiter=";",commit=False)
        self.assertEqual(self.client.post(url,data,content_type="application/json").status_code,401)
        self.client.force_login(user)
        preview=self.client.post(url,data,content_type="application/json")
        self.assertTrue(preview.json()["valid"])
        self.assertFalse(Work.objects.filter(category=ca).exists())
        self.assertEqual(self.client.post(url,dict(data,categoryId=cb.pk),content_type="application/json").status_code,404)
        invalid=dict(data,csv="title;year\nA;abc\nB;2026",commit=True)
        self.assertEqual(self.client.post(url,invalid,content_type="application/json").status_code,400)
        self.assertFalse(Work.objects.filter(category=ca).exists())
        self.assertEqual(self.client.post(url,dict(data,commit=True),content_type="application/json").status_code,201)
        self.assertEqual(Work.objects.filter(category=ca,is_active=False).count(),2)
        self.assertEqual(Work.objects.get(category=ca,title="Obra A").year,2025)
        self.assertEqual(self.client.post(url,dict(data,commit=True),content_type="application/json").status_code,400)
        self.assertEqual(Work.objects.filter(category=ca).count(),2)
        self.client.force_login(viewer)
        self.assertEqual(self.client.post(url,data,content_type="application/json").status_code,403)
