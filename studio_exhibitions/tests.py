from datetime import timedelta
from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from portfolio.models import ArtistProfile, PortfolioCollection
from tenancy.models import ArtistAccount, ArtistMembership


class ExhibitionTests(TestCase):
    def test_schedule_and_scope(self):
        user=get_user_model().objects.create_user(username="exhibition-owner")
        viewer=get_user_model().objects.create_user(username="exhibition-viewer")
        a=ArtistAccount.objects.create(name="A",slug="exhibition-a")
        b=ArtistAccount.objects.create(name="B",slug="exhibition-b")
        sa=ArtistProfile.objects.create(account=a,name="A")
        sb=ArtistProfile.objects.create(account=b,name="B")
        ArtistMembership.objects.create(account=a,user=user,role="owner")
        ArtistMembership.objects.create(account=b,user=user,role="owner")
        ArtistMembership.objects.create(account=a,user=viewer,role="viewer")
        ca=PortfolioCollection.objects.create(portfolio=sa,title="A")
        cb=PortfolioCollection.objects.create(portfolio=sb,title="B")
        url=reverse("tenant-exhibitions",kwargs={"site_id":sa.pk})
        other=reverse("tenant-exhibitions",kwargs={"site_id":sb.pk})
        now=timezone.now()
        data=dict(title="Mostra",introduction="",collectionId=ca.pk,startsAt=(now+timedelta(days=1)).isoformat(),endsAt=(now+timedelta(days=2)).isoformat(),cancelled=False)
        self.assertEqual(self.client.get(url).status_code,401)
        self.client.force_login(user)
        for invalid in (dict(data,collectionId=cb.pk),dict(data,endsAt=data["startsAt"]),dict(data,startsAt="2027-01-01T10:00:00")):
            self.assertEqual(self.client.post(url,invalid,content_type="application/json").status_code,400)
        response=self.client.post(url,data,content_type="application/json")
        self.assertEqual(response.status_code,201)
        self.assertEqual(response.json()["status"],"upcoming")
        pk=response.json()["id"]
        detail=reverse("tenant-exhibition-detail",kwargs={"site_id":sa.pk,"exhibition_id":pk})
        wrong=reverse("tenant-exhibition-detail",kwargs={"site_id":sb.pk,"exhibition_id":pk})
        self.assertEqual(self.client.delete(wrong).status_code,404)
        current=dict(data,startsAt=(now-timedelta(days=1)).isoformat())
        self.assertEqual(self.client.put(detail,current,content_type="application/json").json()["status"],"current")
        self.assertEqual(self.client.put(detail,dict(current,cancelled=True),content_type="application/json").json()["status"],"cancelled")
        self.assertEqual(self.client.get(other).json()["results"],[])
        self.client.force_login(viewer)
        self.assertEqual(self.client.delete(detail).status_code,403)
        self.client.force_login(user)
        self.assertEqual(self.client.delete(detail).status_code,200)
        self.assertTrue(PortfolioCollection.objects.filter(pk=ca.pk).exists())
