from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from portfolio.models import ArtistProfile
from tenancy.models import ArtistAccount, ArtistMembership


class ProposalTests(TestCase):
    def test_totals_and_permissions(self):
        user = get_user_model().objects.create_user(username="proposal-owner")
        viewer = get_user_model().objects.create_user(username="proposal-viewer")
        a = ArtistAccount.objects.create(name="A", slug="proposal-a")
        b = ArtistAccount.objects.create(name="B", slug="proposal-b")
        sa = ArtistProfile.objects.create(account=a, name="A")
        sb = ArtistProfile.objects.create(account=b, name="B")
        ArtistMembership.objects.create(account=a, user=user, role="owner")
        ArtistMembership.objects.create(account=b, user=user, role="owner")
        ArtistMembership.objects.create(account=a, user=viewer, role="viewer")
        url = reverse("tenant-proposals", kwargs={"site_id": sa.pk})
        other = reverse("tenant-proposals", kwargs={"site_id": sb.pk})
        data = {"title":"Proposta", "recipient":"Cliente", "status":"draft", "validUntil":None, "items":[{"description":"Serviço", "quantity":3, "unitCents":1999}], "discountCents":100, "notes":""}
        self.assertEqual(self.client.post(url, data, content_type="application/json").status_code, 401)
        self.client.force_login(user)
        response = self.client.post(url, data, content_type="application/json")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["subtotalCents"], 5997)
        self.assertEqual(response.json()["totalCents"], 5897)
        pk = response.json()["id"]
        detail = reverse("tenant-proposal-detail", kwargs={"site_id": sa.pk, "proposal_id": pk})
        wrong = reverse("tenant-proposal-detail", kwargs={"site_id": sb.pk, "proposal_id": pk})
        self.assertEqual(self.client.delete(wrong).status_code, 404)
        self.assertEqual(self.client.get(other).json()["results"], [])
        for invalid in (dict(data, discountCents=6000), dict(data, totalCents=1), dict(data, items=[{"description":"x","quantity":True,"unitCents":1}])):
            self.assertEqual(self.client.post(url, invalid, content_type="application/json").status_code, 400)
        self.assertEqual(self.client.put(detail, dict(data, status="sent"), content_type="application/json").json()["status"], "sent")
        self.client.force_login(viewer)
        self.assertEqual(self.client.delete(detail).status_code, 403)
        self.assertEqual(self.client.get(other).status_code, 404)
        self.client.force_login(user)
        self.assertEqual(self.client.delete(detail).status_code, 200)
