from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from portfolio.models import ArtistProfile
from tenancy.models import ArtistAccount, ArtistMembership


class ClientTests(TestCase):
    def test_crud_and_isolation(self):
        user = get_user_model().objects.create_user(username="client-owner")
        viewer = get_user_model().objects.create_user(username="client-viewer")
        a = ArtistAccount.objects.create(name="A", slug="client-a")
        b = ArtistAccount.objects.create(name="B", slug="client-b")
        sa = ArtistProfile.objects.create(account=a, name="A")
        sb = ArtistProfile.objects.create(account=b, name="B")
        ArtistMembership.objects.create(account=a, user=user, role="owner")
        ArtistMembership.objects.create(account=b, user=user, role="owner")
        ArtistMembership.objects.create(account=a, user=viewer, role="viewer")
        url = reverse("tenant-clients", kwargs={"site_id": sa.pk})
        data = {"name": "Cliente", "email": "a@example.test", "phone": "", "notes": "Privado", "status": "lead"}
        self.assertEqual(self.client.get(url).status_code, 401)
        self.client.force_login(user)
        response = self.client.post(url, data, content_type="application/json")
        self.assertEqual(response.status_code, 201)
        pk = response.json()["id"]
        detail = reverse("tenant-client-detail", kwargs={"site_id": sa.pk, "client_id": pk})
        foreign = reverse("tenant-client-detail", kwargs={"site_id": sb.pk, "client_id": pk})
        self.assertEqual(self.client.put(foreign, data, content_type="application/json").status_code, 404)
        self.assertEqual(self.client.put(detail, dict(data, status="active"), content_type="application/json").json()["status"], "active")
        self.assertEqual(len(self.client.get(url+"?q=Cliente").json()["results"]), 1)
        self.client.force_login(viewer)
        self.assertEqual(self.client.delete(detail).status_code, 403)
        self.assertEqual(self.client.get(reverse("tenant-clients", kwargs={"site_id": sb.pk})).status_code, 404)
        self.client.force_login(user)
        self.assertEqual(self.client.delete(detail).status_code, 200)
        self.assertEqual(self.client.get(url).json()["results"], [])
