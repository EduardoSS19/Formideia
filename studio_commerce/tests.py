from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from portfolio.models import ArtistProfile, Category, Work
from tenancy.models import ArtistAccount, ArtistMembership


class CommercialCatalogTests(TestCase):
    def test_crud_and_scope(self):
        user=get_user_model().objects.create_user(username="commerce-owner")
        viewer=get_user_model().objects.create_user(username="commerce-viewer")
        a=ArtistAccount.objects.create(name="A",slug="commerce-a")
        b=ArtistAccount.objects.create(name="B",slug="commerce-b")
        sa=ArtistProfile.objects.create(account=a,name="A")
        sb=ArtistProfile.objects.create(account=b,name="B")
        ArtistMembership.objects.create(account=a,user=user,role="owner")
        ArtistMembership.objects.create(account=b,user=user,role="owner")
        ArtistMembership.objects.create(account=a,user=viewer,role="viewer")
        ca=Category.objects.create(portfolio=sa,title="A",key="commerce-a")
        cb=Category.objects.create(portfolio=sb,title="B",key="commerce-b")
        wa=Work.objects.create(category=ca,title="A")
        wb=Work.objects.create(category=cb,title="B")
        url=reverse("tenant-products",kwargs={"site_id":sa.pk})
        other=reverse("tenant-products",kwargs={"site_id":sb.pk})
        data={"title":"Gravura","description":"","kind":"physical","priceCents":15000,"stock":2,"active":True,"workId":wa.pk}
        self.assertEqual(self.client.get(url).status_code,401)
        self.client.force_login(user)
        response=self.client.post(url,data,content_type="application/json")
        self.assertEqual(response.status_code,201)
        pk=response.json()["id"]
        detail=reverse("tenant-product-detail",kwargs={"site_id":sa.pk,"product_id":pk})
        wrong=reverse("tenant-product-detail",kwargs={"site_id":sb.pk,"product_id":pk})
        self.assertEqual(self.client.delete(wrong).status_code,404)
        for invalid in (dict(data,workId=wb.pk),dict(data,priceCents=True),dict(data,kind="digital",stock=1)):
            self.assertEqual(self.client.post(url,invalid,content_type="application/json").status_code,400)
        self.assertEqual(self.client.put(detail,dict(data,stock=0),content_type="application/json").json()["stock"],0)
        self.assertEqual(self.client.get(other).json()["results"],[])
        self.client.force_login(viewer)
        self.assertEqual(self.client.delete(detail).status_code,403)
        self.client.force_login(user)
        self.assertEqual(self.client.delete(detail).status_code,200)
        self.assertTrue(Work.objects.filter(pk=wa.pk).exists())
