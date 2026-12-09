from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from portfolio.models import ArtistProfile
from tenancy.models import ArtistAccount, ArtistMembership


class AgendaTests(TestCase):
    def test_scoped_schedule_and_conflicts(self):
        user = get_user_model().objects.create_user(username="agenda-owner")
        viewer = get_user_model().objects.create_user(username="agenda-viewer")
        a = ArtistAccount.objects.create(name="A", slug="agenda-a")
        b = ArtistAccount.objects.create(name="B", slug="agenda-b")
        sa = ArtistProfile.objects.create(account=a, name="A")
        sb = ArtistProfile.objects.create(account=b, name="B")
        ArtistMembership.objects.create(account=a, user=user, role="owner")
        ArtistMembership.objects.create(account=b, user=user, role="owner")
        ArtistMembership.objects.create(account=a, user=viewer, role="viewer")
        url = reverse("tenant-appointments", kwargs={"site_id": sa.pk})
        other = reverse("tenant-appointments", kwargs={"site_id": sb.pk})
        data = {"title": "Sessão", "startsAt": "2027-01-15T10:00:00-03:00", "endsAt": "2027-01-15T11:00:00-03:00", "notes": "privado", "cancelled": False}
        self.assertEqual(self.client.post(url, data, content_type="application/json").status_code, 401)
        self.client.force_login(user)
        result = self.client.post(url, data, content_type="application/json")
        self.assertEqual(result.status_code, 201)
        pk = result.json()["id"]
        self.assertEqual(self.client.post(url, data, content_type="application/json").status_code, 409)
        self.assertEqual(self.client.post(other, data, content_type="application/json").status_code, 201)
        self.assertEqual(self.client.post(url, dict(data, startsAt="2027-01-15T11:00:00-03:00", endsAt="2027-01-15T12:00:00-03:00"), content_type="application/json").status_code, 201)
        self.assertEqual(self.client.post(url, dict(data, startsAt="2027-01-15T10:00:00"), content_type="application/json").status_code, 400)
        detail = reverse("tenant-appointment-detail", kwargs={"site_id": sa.pk, "appointment_id": pk})
        wrong = reverse("tenant-appointment-detail", kwargs={"site_id": sb.pk, "appointment_id": pk})
        self.assertEqual(self.client.delete(wrong).status_code, 404)
        self.assertEqual(self.client.put(detail, dict(data, cancelled=True), content_type="application/json").status_code, 200)
        self.assertEqual(self.client.post(url, data, content_type="application/json").status_code, 201)
        self.client.force_login(viewer)
        self.assertEqual(self.client.delete(detail).status_code, 403)
        self.assertEqual(self.client.get(url, {"from": "2027-01-01T00:00:00Z", "to": "2027-02-01T00:00:00Z"}).status_code, 200)
        self.assertEqual(self.client.get(other, {"from": "2027-01-01T00:00:00Z", "to": "2027-02-01T00:00:00Z"}).status_code, 404)
