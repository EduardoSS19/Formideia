from io import StringIO

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase, override_settings

from portfolio.models import ArtistProfile
from tenancy.models import ArtistAccount, ArtistDomain
from tenancy.routing import resolve_public_domain


@override_settings(
    PLATFORM_ROOT_DOMAIN="formideia.test",
    TENANT_PUBLIC_ROUTING=True,
    ALLOWED_HOSTS=[".formideia.test", "legacy.test"],
    LEGACY_SITE_HOSTS=frozenset({"legacy.test"}),
)
class ActivateSiteDomainTests(TestCase):
    def setUp(self):
        self.account = ArtistAccount.objects.create(name="Cliente", slug="cliente")
        self.profile = ArtistProfile.objects.create(
            name="Cliente", bio="", account=self.account, show_in_partners=False
        )
        self.domain = ArtistDomain.objects.create(
            portfolio=self.profile, subdomain="cliente", status=ArtistDomain.Status.PENDING
        )

    def run_command(self, *args):
        output = StringIO()
        call_command("activate_site_domain", *args, stdout=output)
        return output.getvalue()

    def test_pending_domain_is_not_public_until_explicit_activation(self):
        self.assertIsNone(resolve_public_domain("cliente.formideia.test"))
        self.assertEqual(
            self.client.get("/api/portfolio/", HTTP_HOST="cliente.formideia.test").status_code, 404
        )
        self.run_command("--subdomain", "cliente.formideia.test")
        self.domain.refresh_from_db()
        self.assertEqual(self.domain.status, ArtistDomain.Status.ACTIVE)
        self.assertTrue(self.domain.is_verified)
        self.assertEqual(resolve_public_domain("cliente.formideia.test"), self.domain)
        self.assertEqual(
            self.client.get("/api/portfolio/", HTTP_HOST="cliente.formideia.test").status_code, 200
        )

    def test_disable_removes_public_access_without_deleting_the_domain(self):
        self.run_command("--subdomain", "cliente")
        self.run_command("--subdomain", "cliente", "--disable")
        self.domain.refresh_from_db()
        self.assertEqual(self.domain.status, ArtistDomain.Status.DISABLED)
        self.assertEqual(
            self.client.get("/api/portfolio/", HTTP_HOST="cliente.formideia.test").status_code, 404
        )
        self.assertTrue(ArtistDomain.objects.filter(pk=self.domain.pk).exists())

    def test_reserved_unknown_root_and_inactive_account_fail(self):
        with self.assertRaises(CommandError):
            self.run_command("--subdomain", "admin")
        with self.assertRaises(CommandError):
            self.run_command("--subdomain", "nao-cadastrado")
        self.account.is_active = False
        self.account.save(update_fields=["is_active"])
        with self.assertRaises(CommandError):
            self.run_command("--subdomain", "cliente")
        with override_settings(PLATFORM_ROOT_DOMAIN=""):
            with self.assertRaises(CommandError):
                self.run_command("--subdomain", "cliente")

    def test_legacy_hostname_and_nested_labels_are_rejected(self):
        with self.assertRaises(CommandError):
            self.run_command("--subdomain", "legacy.test")
        with self.assertRaises(CommandError):
            self.run_command("--subdomain", "a.b.formideia.test")
        with self.assertRaises(CommandError):
            self.run_command("--subdomain", "cliente_errado")
