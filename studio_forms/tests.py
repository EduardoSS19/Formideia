from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from portfolio.models import ArtistProfile
from tenancy.models import ArtistAccount, ArtistMembership


class FormTemplateTests(TestCase):
    def test_schema_crud_and_isolation(self):
        user=get_user_model().objects.create_user(username="form-owner")
        viewer=get_user_model().objects.create_user(username="form-viewer")
        a=ArtistAccount.objects.create(name="A",slug="forms-a")
        b=ArtistAccount.objects.create(name="B",slug="forms-b")
        sa=ArtistProfile.objects.create(account=a,name="A")
        sb=ArtistProfile.objects.create(account=b,name="B")
        ArtistMembership.objects.create(account=a,user=user,role="owner")
        ArtistMembership.objects.create(account=b,user=user,role="owner")
        ArtistMembership.objects.create(account=a,user=viewer,role="viewer")
        url=reverse("tenant-forms",kwargs={"site_id":sa.pk})
        other=reverse("tenant-forms",kwargs={"site_id":sb.pk})
        field=dict(key="f_name",label="Nome",kind="text",required=True,options=[])
        choice=dict(key="f_type",label="Tipo",kind="select",required=False,options=["A","B"])
        data=dict(title="Briefing",introduction="",fields=[field,choice])
        self.assertEqual(self.client.get(url).status_code,401)
        self.client.force_login(user)
        response=self.client.post(url,data,content_type="application/json")
        self.assertEqual(response.status_code,201)
        pk=response.json()["id"]
        detail=reverse("tenant-form-detail",kwargs={"site_id":sa.pk,"form_id":pk})
        wrong=reverse("tenant-form-detail",kwargs={"site_id":sb.pk,"form_id":pk})
        self.assertEqual(self.client.delete(wrong).status_code,404)
        for fields in ([field,field],[dict(field,kind="html")],[dict(choice,options=["A","A"])],[dict(field,required=1)]):
            self.assertEqual(self.client.post(url,dict(data,fields=fields),content_type="application/json").status_code,400)
        self.assertEqual(self.client.put(detail,dict(data,fields=[choice,field]),content_type="application/json").json()["fields"],[choice,field])
        self.assertEqual(self.client.get(other).json()["results"],[])
        self.client.force_login(viewer)
        self.assertEqual(self.client.delete(detail).status_code,403)
        self.client.force_login(user)
        self.assertEqual(self.client.delete(detail).status_code,200)
