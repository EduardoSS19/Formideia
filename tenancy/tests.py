from datetime import timedelta
from io import StringIO

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import IntegrityError, connection, transaction
from django.db.migrations.executor import MigrationExecutor
from django.test import TestCase, TransactionTestCase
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
        with self.assertRaises(ValidationError):
            ArtistDomain.objects.create(portfolio=portfolio)

        with self.assertRaises(ValidationError):
            ArtistDomain.objects.create(
                portfolio=portfolio,
                subdomain="artista",
                custom_domain="www.artista.com.br",
            )

    def test_owner_bootstrap_assigns_existing_user_idempotently(self):
        account = ArtistAccount.objects.create(name="Luli", slug="luli")
        user = get_user_model().objects.create_user(
            username="luli", email="luli@example.com", password="safe-test-password"
        )
        output = StringIO()

        call_command(
            "assign_artist_owner",
            account_slug="luli",
            owner_email="LULI@example.com",
            stdout=output,
        )
        call_command(
            "assign_artist_owner",
            account_slug="luli",
            owner_email="luli@example.com",
            stdout=output,
        )

        membership = ArtistMembership.objects.get(account=account, user=user)
        self.assertEqual(membership.role, ArtistMembership.Role.OWNER)
        self.assertTrue(membership.is_active)
        self.assertEqual(ArtistMembership.objects.filter(account=account).count(), 1)

    def test_owner_bootstrap_does_not_replace_an_existing_owner(self):
        account = ArtistAccount.objects.create(name="Luli", slug="luli")
        first = get_user_model().objects.create_user(
            username="first", email="first@example.com", password="safe-test-password"
        )
        second = get_user_model().objects.create_user(
            username="second", email="second@example.com", password="safe-test-password"
        )
        ArtistMembership.objects.create(
            account=account, user=first, role=ArtistMembership.Role.OWNER
        )

        with self.assertRaises(CommandError):
            call_command(
                "assign_artist_owner",
                account_slug="luli",
                owner_email="second@example.com",
            )

        self.assertFalse(
            ArtistMembership.objects.filter(account=account, user=second).exists()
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



class ArtistProfileDataMigrationTests(TransactionTestCase):
    """Garante que a migração multiartista preserva o portfólio legado."""

    migrate_from = [
        ("portfolio", "0020_expand_category_animation_choices"),
        ("tenancy", "0001_initial"),
    ]
    migrate_to = [
        ("portfolio", "0023_content_portfolio_ownership"),
        ("tenancy", "0004_primary_domain_constraint"),
    ]

    def setUp(self):
        super().setUp()
        self.addCleanup(self.restore_latest_migrations)
        executor = MigrationExecutor(connection)
        executor.migrate(self.migrate_from)
        old_apps = executor.loader.project_state(self.migrate_from).apps

        ArtistProfileBefore = old_apps.get_model("portfolio", "ArtistProfile")
        CategoryBefore = old_apps.get_model("portfolio", "Category")
        WorkBefore = old_apps.get_model("portfolio", "Work")

        # Isola o cenário legado: o banco de testes pode conter registros
        # deixados por outras classes antes da troca temporária de schema.
        WorkBefore.objects.all().delete()
        CategoryBefore.objects.all().delete()
        ArtistProfileBefore.objects.all().delete()

        profile = ArtistProfileBefore.objects.create(
            id=1,
            name="Luli Becker",
            tagline="Arte e tecnologia",
            bio="Biografia original da artista",
            layout_settings={"model": "luli", "theme": "dark"},
            instagram_url="https://instagram.com/luli",
            contact_email="luli@example.com",
        )
        category = CategoryBefore.objects.create(
            title="Pintura",
            key="pintura",
            animation="obra",
            position=3,
        )
        work = WorkBefore.objects.create(
            category=category,
            title="Obra preservada",
            description="Descrição original",
            image="obras/2025/01/obra.jpg",
            position=7,
        )
        self.reference_pk = old_apps.get_model("portfolio", "Reference").objects.create(title="Referência preservada").pk
        self.social_pk = old_apps.get_model("portfolio", "SocialLink").objects.create(title="Rede", url="https://example.com/").pk
        self.frame_pk = old_apps.get_model("portfolio", "BackgroundFrame").objects.create(image="fundos/legacy.jpg").pk
        self.profile_pk = profile.pk
        self.category_pk = category.pk
        self.work_pk = work.pk

        executor = MigrationExecutor(connection)
        executor.migrate(self.migrate_to)
        self.apps_after_migration = executor.loader.project_state(self.migrate_to).apps

    @staticmethod
    def restore_latest_migrations():
        executor = MigrationExecutor(connection)
        executor.migrate(executor.loader.graph.leaf_nodes())

    def test_legacy_profile_and_editorial_content_are_preserved(self):
        ArtistProfileAfter = self.apps_after_migration.get_model("portfolio", "ArtistProfile")
        CategoryAfter = self.apps_after_migration.get_model("portfolio", "Category")
        WorkAfter = self.apps_after_migration.get_model("portfolio", "Work")
        ArtistAccountAfter = self.apps_after_migration.get_model("tenancy", "ArtistAccount")

        profile = ArtistProfileAfter.objects.get(pk=self.profile_pk)
        category = CategoryAfter.objects.get(pk=self.category_pk)
        work = WorkAfter.objects.get(pk=self.work_pk)

        self.assertEqual(profile.name, "Luli Becker")
        self.assertEqual(profile.tagline, "Arte e tecnologia")
        self.assertEqual(profile.bio, "Biografia original da artista")
        self.assertEqual(
            profile.layout_settings,
            {"model": "luli", "theme": "dark"},
        )
        self.assertEqual(profile.instagram_url, "https://instagram.com/luli")
        self.assertEqual(profile.contact_email, "luli@example.com")

        self.assertIsNotNone(profile.account_id)
        account = ArtistAccountAfter.objects.get(pk=profile.account_id)
        self.assertEqual(account.name, "Luli Becker")
        self.assertEqual(account.slug, "luli-becker")

        # Confirma que o novo BigAutoField gera IDs sem colidir com o perfil legado.
        next_profile = ArtistProfileAfter.objects.create(
            name="Artista futura",
            bio="Perfil criado após a migração",
        )
        self.assertGreater(next_profile.pk, profile.pk)

        for model, pk in (("Reference", self.reference_pk), ("SocialLink", self.social_pk), ("BackgroundFrame", self.frame_pk)):
            record = self.apps_after_migration.get_model("portfolio", model).objects.get(pk=pk)
            self.assertEqual(record.portfolio_id, profile.pk)
        self.assertEqual(category.portfolio_id, profile.pk)
        self.assertEqual(category.title, "Pintura")
        self.assertEqual(category.key, "pintura")
        self.assertEqual(category.position, 3)
        self.assertEqual(work.title, "Obra preservada")
        self.assertEqual(work.description, "Descrição original")
        self.assertEqual(work.image, "obras/2025/01/obra.jpg")
        self.assertEqual(work.position, 7)
        self.assertEqual(work.category_id, category.pk)


class SiteRegistryTests(TestCase):
    def test_registry_only_returns_active_memberships(self):
        user = get_user_model().objects.create_user(username="registry-user")
        allowed = ArtistAccount.objects.create(name="Minha conta", slug="mine")
        denied = ArtistAccount.objects.create(name="Outra conta", slug="other")
        own = ArtistProfile.objects.create(name="Meu site", bio="", account=allowed)
        ArtistProfile.objects.create(name="Site privado", bio="", account=denied)
        ArtistMembership.objects.create(account=allowed, user=user, role=ArtistMembership.Role.VIEWER)
        self.assertEqual(self.client.get("/api/cms/sites/").status_code, 401)
        self.client.force_login(user)
        response = self.client.get("/api/cms/sites/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual([site["id"] for site in response.json()["sites"]], [own.pk])
        self.assertTrue(response.json()["switchingEnabled"])
        self.assertFalse(response.json()["canUseLegacy"])
        self.assertEqual(response.json()["sites"][0]["publicUrl"], "")
        self.assertEqual(self.client.post("/api/cms/sites/").status_code, 405)
