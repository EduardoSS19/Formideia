import json

from django.contrib.auth import get_user_model
from django.core import mail
from django.core.cache import cache
from django.test import TestCase, override_settings

from portfolio.models import ArtistProfile, Category, Work, Reference, SocialLink
from tenancy.models import ArtistAccount, ArtistDomain


@override_settings(
    TENANT_PUBLIC_ROUTING=True,
    PLATFORM_ROOT_DOMAIN="sites.example.test",
    LEGACY_SITE_HOSTS=frozenset({"legacy.example.test"}),
    ALLOWED_HOSTS=["legacy.example.test", ".sites.example.test", "custom.example.test", "unknown.example.test"],
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    DEFAULT_FROM_EMAIL="platform@example.test",
)
class PublicTenantRoutingTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.legacy = ArtistProfile.objects.order_by("pk").first()
        if cls.legacy is None:
            cls.legacy = ArtistProfile.objects.create(name="Legado", bio="")
        cls.legacy.name = "Legado"
        cls.legacy.contact_email = "legacy@example.test"
        cls.legacy.save()
        cls.account_a = ArtistAccount.objects.create(name="Conta A", slug="tenant-a")
        cls.account_b = ArtistAccount.objects.create(name="Conta B", slug="tenant-b")
        cls.a = ArtistProfile.objects.create(name="Site A", bio="Bio A", account=cls.account_a, contact_email="a@example.test", show_in_partners=False)
        cls.b = ArtistProfile.objects.create(name="Site B", bio="Bio B", account=cls.account_b, contact_email="b@example.test", show_in_partners=False)
        cls.domain_a = ArtistDomain.objects.create(portfolio=cls.a, subdomain="alpha", status="active", is_verified=True)
        cls.domain_b = ArtistDomain.objects.create(portfolio=cls.b, custom_domain="custom.example.test", status="active", is_verified=True)
        cls.pending = ArtistDomain.objects.create(portfolio=cls.b, subdomain="pending", status="pending", is_verified=False, is_primary=False)
        for profile, label in [(cls.legacy, "legacy"), (cls.a, "alpha"), (cls.b, "beta"), (None, "orphan")]:
            category = Category.objects.create(portfolio=profile, title=label, key="routing-"+label)
            Work.objects.create(category=category, title=label+" published")
            Work.objects.create(category=category, title=label+" draft", is_active=False)
            Reference.objects.create(portfolio=profile, title=label+" reference")
            SocialLink.objects.create(portfolio=profile, title=label, url="https://example.test/")

    def test_each_host_reads_only_its_own_published_content(self):
        for host, label, title in [("alpha.sites.example.test", "alpha", "Site A"), ("custom.example.test", "beta", "Site B")]:
            response = self.client.get("/api/portfolio/?portfolio_id="+str(self.legacy.pk), HTTP_HOST=host)
            self.assertEqual(response.status_code, 200)
            body = response.json()
            self.assertEqual(body["sobre"]["nome"], title)
            self.assertEqual([c["titulo"] for c in body["categorias"]], [label])
            self.assertEqual([w["titulo"] for w in body["categorias"][0]["obras"]], [label+" published"])
            self.assertEqual([r["titulo"] for r in body["referencias"]], [label+" reference"])
            self.assertEqual([r["titulo"] for r in body["redes"]], [label])
            self.assertIn("no-store", response["Cache-Control"])

    def test_unknown_pending_disabled_and_unverified_domains_fail_closed(self):
        for host in ["unknown.example.test", "missing.sites.example.test", "pending.sites.example.test", "www.sites.example.test", "sites.example.test"]:
            self.assertEqual(self.client.get("/api/portfolio/", HTTP_HOST=host).status_code, 404)
        self.domain_a.is_verified = False
        self.domain_a.save()
        self.assertEqual(self.client.get("/api/portfolio/", HTTP_HOST="alpha.sites.example.test").status_code, 404)
        self.domain_a.is_verified = True
        self.domain_a.save()
        self.account_a.is_active = False
        self.account_a.save()
        self.assertEqual(self.client.get("/api/portfolio/", HTTP_HOST="alpha.sites.example.test").status_code, 404)

    def test_no_legacy_cms_or_preview_access_even_for_staff(self):
        user = get_user_model().objects.create_superuser(username="routing-admin", email="admin@example.test", password="test-password")
        self.client.force_login(user)
        for path in ["/painel/", "/admin/", "/gestao/", "/api/cms/overview/", "/api/cms/layout/", "/api/cms/sites/"]:
            self.assertEqual(self.client.get(path, HTTP_HOST="alpha.sites.example.test").status_code, 404)
        for parameter in ["preview_token", "category_preview_token"]:
            self.assertEqual(self.client.get("/api/portfolio/?"+parameter+"=fake", HTTP_HOST="alpha.sites.example.test").status_code, 403)

    def test_contact_uses_resolved_site_not_payload_recipient(self):
        cache.clear()
        response = self.client.post("/api/contact/", json.dumps({"nome":"Pessoa","email":"sender@example.test","mensagem":"Olá","recipient":"legacy@example.test"}), content_type="application/json", HTTP_HOST="alpha.sites.example.test")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(mail.outbox[-1].to, ["a@example.test"])

    def test_legacy_host_still_reads_legacy_content(self):
        with override_settings(LEGACY_PORTFOLIO_ID=self.legacy.pk):
            response = self.client.get("/api/portfolio/", HTTP_HOST="legacy.example.test")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["sobre"]["nome"], "Legado")
        keys = {item["chave"] for item in response.json()["categorias"]}
        self.assertIn("routing-legacy", keys)
        self.assertNotIn("routing-alpha", keys)
        self.assertNotIn("routing-beta", keys)

    @override_settings(TENANT_PUBLIC_ROUTING=False)
    def test_flag_off_retains_original_behavior(self):
        response = self.client.get("/api/portfolio/", HTTP_HOST="alpha.sites.example.test")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["sobre"]["nome"], "Legado")


class SiteProvisioningTests(TestCase):
    def test_provisioning_is_atomic_private_and_does_not_grant_staff(self):
        from django.core.management import call_command
        from django.core.management.base import CommandError
        from tenancy.models import ArtistMembership
        from io import StringIO

        owner = get_user_model().objects.create_user(username="site-owner", email="site-owner@example.test", password="test-password")
        options = {"name": "Negócio de exemplo", "slug": "example-shop", "owner_email": owner.email, "stdout": StringIO()}
        call_command("provision_site", **options)
        account = ArtistAccount.objects.get(slug="example-shop")
        profile = account.portfolios.get()
        domain = profile.domains.get()
        self.assertFalse(profile.show_in_partners)
        self.assertFalse(domain.is_verified)
        self.assertEqual(domain.status, ArtistDomain.Status.PENDING)
        self.assertEqual(account.memberships.get(user=owner).role, ArtistMembership.Role.OWNER)
        owner.refresh_from_db()
        self.assertFalse(owner.is_staff)
        self.assertFalse(owner.is_superuser)
        with self.assertRaises(CommandError):
            call_command("provision_site", **options)
        self.assertEqual(ArtistAccount.objects.filter(slug="example-shop").count(), 1)
        with self.assertRaises(CommandError):
            call_command("provision_site", **{**options, "slug": "admin"})
        self.assertFalse(ArtistAccount.objects.filter(slug="admin").exists())
