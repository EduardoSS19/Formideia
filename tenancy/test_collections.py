from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse

from portfolio.models import ArtistProfile, Category, Work
from tenancy.models import ArtistAccount, ArtistMembership


class CollectionTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.owner = get_user_model().objects.create_user(username="collection-owner")
        cls.viewer = get_user_model().objects.create_user(username="collection-viewer")
        a = ArtistAccount.objects.create(name="A", slug="collections-a")
        b = ArtistAccount.objects.create(name="B", slug="collections-b")
        cls.site = ArtistProfile.objects.create(account=a, name="A")
        cls.other = ArtistProfile.objects.create(account=b, name="B")
        ArtistMembership.objects.create(account=a, user=cls.owner, role="owner")
        ArtistMembership.objects.create(account=b, user=cls.owner, role="owner")
        ArtistMembership.objects.create(account=a, user=cls.viewer, role="viewer")
        ca = Category.objects.create(portfolio=cls.site, title="A", key="a")
        cb = Category.objects.create(portfolio=cls.other, title="B", key="b")
        cls.one = Work.objects.create(category=ca, title="One", is_active=False)
        cls.two = Work.objects.create(category=ca, title="Two")
        cls.foreign = Work.objects.create(category=cb, title="Foreign")

    def url(self, site=None, collection=None):
        kwargs = {"site_id": (site or self.site).pk}
        if collection is not None:
            kwargs["collection_id"] = collection
        return reverse("tenant-collection-detail" if collection is not None else "tenant-collections", kwargs=kwargs)

    def payload(self, ids):
        return {"title": "Edital", "introduction": "Seleção", "workIds": ids}

    def test_order_update_and_delete_preserve_works(self):
        self.client.force_login(self.owner)
        result = self.client.post(self.url(), self.payload([self.two.pk, self.one.pk]), content_type="application/json")
        self.assertEqual(result.status_code, 201)
        data = result.json()
        self.assertEqual(data["workIds"], [self.two.pk, self.one.pk])
        url = self.url(collection=data["id"])
        self.assertEqual(self.client.get(self.url(self.other, data["id"])).status_code, 404)
        self.assertEqual(self.client.put(url, self.payload([self.one.pk]), content_type="application/json").json()["workIds"], [self.one.pk])
        self.assertEqual(self.client.delete(url).status_code, 200)
        self.assertTrue(Work.objects.filter(pk=self.one.pk, is_active=False).exists())
        self.assertTrue(Work.objects.filter(pk=self.two.pk).exists())

    def test_cross_site_and_viewer_denied(self):
        self.assertEqual(self.client.get(self.url()).status_code, 401)
        self.client.force_login(self.owner)
        for ids in ([self.foreign.pk], [self.one.pk, self.one.pk], [True]):
            self.assertEqual(self.client.post(self.url(), self.payload(ids), content_type="application/json").status_code, 400)
        self.client.force_login(self.viewer)
        self.assertEqual(self.client.get(self.url()).status_code, 200)
        self.assertEqual(self.client.post(self.url(), self.payload([]), content_type="application/json").status_code, 403)
        self.assertEqual(self.client.get(self.url(self.other)).status_code, 404)
