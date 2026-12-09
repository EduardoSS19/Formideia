from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from portfolio.models import ArtistProfile, PortfolioCollection
from studio_clients.models import Client
from tenancy.models import ArtistAccount, ArtistMembership


class ProjectTests(TestCase):
    def test_relationships_tasks_and_permissions(self):
        user=get_user_model().objects.create_user(username="project-owner")
        viewer=get_user_model().objects.create_user(username="project-viewer")
        a=ArtistAccount.objects.create(name="A",slug="project-a")
        b=ArtistAccount.objects.create(name="B",slug="project-b")
        sa=ArtistProfile.objects.create(account=a,name="A")
        sb=ArtistProfile.objects.create(account=b,name="B")
        ArtistMembership.objects.create(account=a,user=user,role="owner")
        ArtistMembership.objects.create(account=b,user=user,role="owner")
        ArtistMembership.objects.create(account=a,user=viewer,role="viewer")
        ca=Client.objects.create(portfolio=sa,name="Cliente Alfa")
        cb=Client.objects.create(portfolio=sb,name="Cliente Beta")
        collection=PortfolioCollection.objects.create(portfolio=sa,title="Seleção")
        other_collection=PortfolioCollection.objects.create(portfolio=sb,title="Privada")
        url=reverse("tenant-projects",kwargs={"site_id":sa.pk})
        other=reverse("tenant-projects",kwargs={"site_id":sb.pk})
        data=dict(title="Projeto",status="active",dueDate="2027-01-20",notes="interno",tasks=[{"label":"Briefing","done":False}],clientId=ca.pk,collectionId=collection.pk)
        self.assertEqual(self.client.get(url).status_code,401)
        self.client.force_login(user)
        for invalid in (dict(data,clientId=cb.pk),dict(data,collectionId=other_collection.pk),dict(data,dueDate="2027-02-30"),dict(data,tasks=[{"label":"x","done":1}])):
            self.assertEqual(self.client.post(url,invalid,content_type="application/json").status_code,400)
        response=self.client.post(url,data,content_type="application/json")
        self.assertEqual(response.status_code,201)
        self.assertEqual(response.json()["clientName"],"Cliente Alfa")
        pk=response.json()["id"]
        detail=reverse("tenant-project-detail",kwargs={"site_id":sa.pk,"project_id":pk})
        wrong=reverse("tenant-project-detail",kwargs={"site_id":sb.pk,"project_id":pk})
        self.assertEqual(self.client.delete(wrong).status_code,404)
        self.assertEqual(self.client.put(detail,dict(data,tasks=[{"label":"Briefing","done":True}]),content_type="application/json").json()["tasks"][0]["done"],True)
        self.assertEqual(len(self.client.get(url,{"q":"Alfa","status":"active"}).json()["results"]),1)
        self.assertEqual(self.client.get(other).json()["results"],[])
        self.client.force_login(viewer)
        self.assertEqual(self.client.delete(detail).status_code,403)
        self.assertEqual(self.client.get(other).status_code,404)
        self.client.force_login(user)
        ca.delete()
        self.assertIsNone(self.client.get(url).json()["results"][0]["clientId"])
        self.assertEqual(self.client.delete(detail).status_code,200)
        self.assertTrue(PortfolioCollection.objects.filter(pk=collection.pk).exists())
