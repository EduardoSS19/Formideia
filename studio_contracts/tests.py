from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from portfolio.models import ArtistProfile
from tenancy.models import ArtistAccount, ArtistMembership


class ContractDraftTests(TestCase):
    def test_crud_templates_and_permissions(self):
        user=get_user_model().objects.create_user(username="contract-owner")
        viewer=get_user_model().objects.create_user(username="contract-viewer")
        a=ArtistAccount.objects.create(name="A",slug="contract-a")
        b=ArtistAccount.objects.create(name="B",slug="contract-b")
        sa=ArtistProfile.objects.create(account=a,name="A")
        sb=ArtistProfile.objects.create(account=b,name="B")
        ArtistMembership.objects.create(account=a,user=user,role="owner")
        ArtistMembership.objects.create(account=b,user=user,role="owner")
        ArtistMembership.objects.create(account=a,user=viewer,role="viewer")
        url=reverse("tenant-contracts",kwargs={"site_id":sa.pk})
        other=reverse("tenant-contracts",kwargs={"site_id":sb.pk})
        data=dict(title="Modelo",body="Prestação: {{servico}}",isTemplate=True)
        self.assertEqual(self.client.get(url).status_code,401)
        self.client.force_login(user)
        response=self.client.post(url,data,content_type="application/json")
        self.assertEqual(response.status_code,201)
        pk=response.json()["id"]
        detail=reverse("tenant-contract-detail",kwargs={"site_id":sa.pk,"contract_id":pk})
        wrong=reverse("tenant-contract-detail",kwargs={"site_id":sb.pk,"contract_id":pk})
        self.assertEqual(self.client.delete(wrong).status_code,404)
        for invalid in (dict(data,body=" "),dict(data,isTemplate=1),dict(data,signed=True)):
            self.assertEqual(self.client.post(url,invalid,content_type="application/json").status_code,400)
        clone=self.client.post(url,dict(data,title="Rascunho",isTemplate=False),content_type="application/json")
        self.assertEqual(clone.status_code,201)
        self.assertNotEqual(clone.json()["id"],pk)
        self.assertEqual(self.client.put(detail,dict(data,title="Revisado"),content_type="application/json").json()["title"],"Revisado")
        self.assertEqual(self.client.get(other).json()["results"],[])
        self.client.force_login(viewer)
        self.assertEqual(self.client.delete(detail).status_code,403)
        self.client.force_login(user)
        self.assertEqual(self.client.delete(detail).status_code,200)
        self.assertEqual(len(self.client.get(url).json()["results"]),1)
