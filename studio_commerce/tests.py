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
        created=response.json()
        self.assertEqual(created["work"]["id"],wa.pk)
        self.assertEqual(created["work"]["title"],"A")
        self.assertTrue(created["work"]["published"])
        self.assertEqual(created["work"]["category"],"A")
        pk=created["id"]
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


    def test_filters_apply_before_pagination_and_preserve_scope(self):
        from .models import Product
        user=get_user_model().objects.create_user(username="catalog-filter-owner")
        a=ArtistAccount.objects.create(name="A",slug="catalog-filter-a")
        b=ArtistAccount.objects.create(name="B",slug="catalog-filter-b")
        sa=ArtistProfile.objects.create(account=a,name="A")
        sb=ArtistProfile.objects.create(account=b,name="B")
        ArtistMembership.objects.create(account=a,user=user,role="owner")
        ArtistMembership.objects.create(account=b,user=user,role="owner")
        target=Product.objects.create(portfolio=sa,title="Gravura azul",description="Edição especial",kind="physical",stock=0)
        Product.objects.create(portfolio=sa,title="Gravura verde",kind="physical",stock=3,active=False)
        Product.objects.bulk_create([Product(portfolio=sa,title=f"Digital {i}",kind="digital") for i in range(35)])
        Product.objects.create(portfolio=sb,title="Gravura secreta",kind="physical",stock=0)
        self.client.force_login(user)
        url=reverse("tenant-products",kwargs={"site_id":sa.pk})
        def get(**params):
            response=self.client.get(url,params)
            self.assertEqual(response.status_code,200)
            return response.json()
        self.assertTrue(get()["hasMore"])
        result=get(q="especial",kind="physical",status="sold-out")
        self.assertEqual([x["id"] for x in result["results"]],[target.pk])
        self.assertFalse(result["hasMore"])
        self.assertEqual(len(get(status="inactive")["results"]),1)
        self.assertEqual(len(get(kind="digital",offset=30)["results"]),5)
        self.assertEqual(get(q="secreta")["results"],[])
        self.assertEqual(self.client.get(url,{"kind":"unknown"}).status_code,400)
        self.assertEqual(self.client.get(url,{"status":"unknown"}).status_code,400)

    def test_work_media_is_scoped_to_the_site(self):
        from .models import Product
        user=get_user_model().objects.create_user(username="catalog-work-owner")
        a=ArtistAccount.objects.create(name="A",slug="catalog-work-a")
        b=ArtistAccount.objects.create(name="B",slug="catalog-work-b")
        sa=ArtistProfile.objects.create(account=a,name="A")
        sb=ArtistProfile.objects.create(account=b,name="B")
        ArtistMembership.objects.create(account=a,user=user,role="owner")
        ArtistMembership.objects.create(account=b,user=user,role="owner")
        ca=Category.objects.create(portfolio=sa,title="Pintura",key="catalog-work-a")
        cb=Category.objects.create(portfolio=sb,title="Outra",key="catalog-work-b")
        own=Work.objects.create(category=ca,title="Estudo de cor",image_url="https://images.example/estudo.jpg")
        foreign=Work.objects.create(category=cb,title="Obra reservada")
        linked=Product.objects.create(portfolio=sa,title="Estudo",kind="service",work=own)
        stray=Product.objects.create(portfolio=sa,title="Sem vínculo",kind="service")
        crossed=Product.objects.create(portfolio=sa,title="Vínculo indevido",kind="service",work=foreign)
        self.client.force_login(user)
        response=self.client.get(reverse("tenant-products",kwargs={"site_id":sa.pk}))
        self.assertEqual(response.status_code,200)
        by_id={item["id"]:item for item in response.json()["results"]}
        self.assertEqual(by_id[linked.pk]["work"]["title"],"Estudo de cor")
        self.assertEqual(by_id[linked.pk]["work"]["image"],"https://images.example/estudo.jpg")
        self.assertIsNone(by_id[stray.pk]["work"])
        self.assertIsNone(by_id[stray.pk]["workId"])
        self.assertIsNone(by_id[crossed.pk]["work"])
        self.assertIsNone(by_id[crossed.pk]["workId"])
