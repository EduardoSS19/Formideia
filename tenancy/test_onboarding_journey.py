"""Exercise the customer journey through the real HTTP APIs, without real mail or media."""
from django.contrib.auth import get_user_model
from django.core import mail
from django.test import TestCase, override_settings
from django.urls import reverse

from portfolio.models import ArtistProfile, Category, Work
from tenancy.models import ArtistAccount, ArtistMembership


@override_settings(
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    DEFAULT_FROM_EMAIL="studio@example.test",
    STUDIO_PASSWORD_RESET_ORIGIN="https://studio.example.test",
    TENANT_PUBLIC_ROUTING=False,
)
class TenantOnboardingJourneyTests(TestCase):
    def test_invitation_to_private_preview_and_cross_site_isolation(self):
        User = get_user_model()
        admin = User.objects.create_superuser("journey-admin", "admin@example.test", "test-password")
        other = ArtistAccount.objects.create(name="Existing customer", slug="journey-existing")
        existing = ArtistProfile.objects.create(account=other, name="Existing private portfolio", bio="Keep this")
        category = Category.objects.create(portfolio=existing, title="Existing category", key="existing")
        existing_work = Work.objects.create(category=category, title="Existing work", is_active=True)
        self.client.force_login(admin)
        result = self.client.post(reverse("platform-invitation-action"), {
            "operation": "new", "name": "Journey customer", "slug": "journey-customer",
            "email": "journey@example.test",
        })
        self.assertEqual(result.status_code, 302)
        site = ArtistAccount.objects.get(slug="journey-customer").portfolios.get()
        self.assertEqual(site.domains.get().status, "pending")
        self.assertEqual(len(mail.outbox), 1)
        link = next(line for line in mail.outbox[0].body.splitlines() if line.startswith("https://"))
        self.client.logout()
        self.client.get(link.removeprefix("https://studio.example.test"))
        password = "Journey-strong-password-847!"
        result = self.client.post(reverse("studio-invite-accept"), {
            "username": "journey-customer", "password1": password, "password2": password,
        })
        self.assertEqual(result.status_code, 302)
        self.assertTrue(self.client.login(username="journey-customer", password=password))
        user = User.objects.get(username="journey-customer")
        self.assertFalse(user.is_staff or user.is_superuser)
        self.assertEqual(ArtistMembership.objects.get(user=user).role, "owner")
        sites = self.client.get(reverse("cms-sites")).json()["sites"]
        self.assertEqual([entry["id"] for entry in sites], [site.pk])

        def url(name, **kwargs):
            return reverse(name, kwargs={"site_id": site.pk, **kwargs})

        result = self.client.post(url("tenant-categories"), {
            "title": "Journey gallery", "key": "journey-gallery",
        }, content_type="application/json")
        self.assertEqual(result.status_code, 201, result.content)
        category_id = result.json()["id"]
        result = self.client.post(url("tenant-work-create"), {
            "category": category_id, "title": "Journey work", "position": 0,
        }, content_type="application/json")
        self.assertEqual(result.status_code, 201, result.content)
        work_id = result.json()["id"]
        self.assertFalse(result.json()["published"])
        preview = self.client.get(url("tenant-preview"))
        self.assertEqual(preview.status_code, 200, preview.content)
        self.assertNotContains(preview, "Journey work")
        self.assertNotContains(preview, "Existing work")
        result = self.client.post(url("tenant-work-publish", work_id=work_id), {
            "published": True,
        }, content_type="application/json")
        self.assertEqual(result.status_code, 200, result.content)
        preview = self.client.get(url("tenant-preview"))
        self.assertContains(preview, "Journey work")
        self.assertNotContains(preview, "Existing work")
        self.assertIn("no-store", preview["Cache-Control"])
        self.assertEqual(self.client.get(reverse("tenant-overview", kwargs={"site_id": existing.pk})).status_code, 404)
        self.assertEqual(self.client.get(url("tenant-work-detail", work_id=existing_work.pk)).status_code, 404)
        existing.refresh_from_db()
        existing_work.refresh_from_db()
        self.assertEqual(existing.bio, "Keep this")
        self.assertTrue(existing_work.is_active)
        self.assertEqual(existing_work.title, "Existing work")
        self.client.logout()
        self.assertEqual(self.client.get(url("tenant-preview")).status_code, 401)
