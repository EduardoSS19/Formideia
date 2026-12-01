from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.core.exceptions import ValidationError
from django.test import TestCase
from django.utils import timezone

from portfolio.models import ArtistProfile

from .models import ArtistAccount, ArtistDomain, ArtistInvitation, ArtistMembership


class ArtistAccountModelTests(TestCase):
    def test_one_account_can_manage_multiple_portfolios(self):
        account = ArtistAccount.objects.create(name="Estúdio Exemplo", slug="estudio-exemplo")
        first = ArtistProfile.objects.create(name="Artista Um", bio="Bio um", account=account)
        second = ArtistProfile.objects.create(name="Artista Dois", bio="Bio dois", account=account)

        self.assertEqual(account.portfolios.count(), 2)
        self.assertEqual({first.account_id, second.account_id}, {account.pk})

    def test_membership_is_unique_per_user_and_account(self):
        account = ArtistAccount.objects.create(name="Conta", slug="conta")
        user = get_user_model().objects.create_user(username="artista", password="safe-test-password")
        ArtistMembership.objects.create(account=account, user=user, role=ArtistMembership.Role.OWNER)

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                ArtistMembership.objects.create(account=account, user=user, role=ArtistMembership.Role.EDITOR)

    def test_subdomain_is_unique_and_assigned_to_account(self):
        account = ArtistAccount.objects.create(name="Conta", slug="conta")
        portfolio = ArtistProfile.objects.create(name="Artista", bio="Bio", account=account)
        domain = ArtistDomain.objects.create(portfolio=portfolio, subdomain="artista-exemplo")

        self.assertEqual(domain.portfolio_id, portfolio.pk)
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                ArtistDomain.objects.create(portfolio=portfolio, subdomain="artista-exemplo")

    def test_custom_domain_is_unique_and_assigned_to_account(self):
        account = ArtistAccount.objects.create(name="Conta", slug="conta")
        portfolio = ArtistProfile.objects.create(name="Luli", bio="Bio", account=account)
        domain = ArtistDomain.objects.create(
            portfolio=portfolio, custom_domain="www.lulibecker.com.br"
        )

        self.assertEqual(domain.hostname, "www.lulibecker.com.br")
        self.assertEqual(domain.status, ArtistDomain.Status.PENDING)
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                ArtistDomain.objects.create(
                    portfolio=portfolio, custom_domain="www.lulibecker.com.br"
                )

    def test_only_one_primary_domain_is_allowed_per_portfolio(self):
        account = ArtistAccount.objects.create(name="Conta", slug="conta")
        portfolio = ArtistProfile.objects.create(name="Artista", bio="Bio", account=account)
        ArtistDomain.objects.create(portfolio=portfolio, subdomain="artista-principal")
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                ArtistDomain.objects.create(
                    portfolio=portfolio,
                    custom_domain="www.artista.com.br",
                    is_primary=True,
                )

    def test_custom_domain_is_normalized_and_rejects_url_components(self):
        account = ArtistAccount.objects.create(name="Conta", slug="conta")
        portfolio = ArtistProfile.objects.create(name="Artista", bio="Bio", account=account)
        domain = ArtistDomain.objects.create(
            portfolio=portfolio, custom_domain=" WWW.Artista.COM.BR. "
        )
        self.assertEqual(domain.custom_domain, "www.artista.com.br")

        with self.assertRaises(ValidationError):
            ArtistDomain.objects.create(
                portfolio=portfolio, custom_domain="https://artista.com.br/pagina"
            )

    def test_domain_requires_exactly_one_hostname_type(self):
        account = ArtistAccount.objects.create(name="Conta", slug="conta")
        portfolio = ArtistProfile.objects.create(name="Artista", bio="Bio", account=account)
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                ArtistDomain.objects.create(portfolio=portfolio)

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                ArtistDomain.objects.create(
                    portfolio=portfolio,
                    subdomain="artista",
                    custom_domain="www.artista.com.br",
                )

    def test_invitation_is_pending_until_expiration_or_acceptance(self):
        account = ArtistAccount.objects.create(name="Conta", slug="conta")
        invitation = ArtistInvitation.objects.create(
            account=account,
            email="editor@example.com",
            token_hash="a" * 64,
            expires_at=timezone.now() + timedelta(days=2),
        )

        self.assertTrue(invitation.is_pending)
        invitation.accepted_at = timezone.now()
        invitation.save(update_fields=["accepted_at"])
        self.assertFalse(invitation.is_pending)
