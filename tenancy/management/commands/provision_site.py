"""Create a private, pending site for an existing active user."""
import re

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import IntegrityError, transaction

from portfolio.models import ArtistProfile
from tenancy.models import ArtistAccount, ArtistDomain, ArtistMembership
from tenancy.routing import RESERVED_LABELS


def validate_site_identity(name, slug):
    name = name.strip()
    slug = slug.strip().lower()
    if not name or len(name) > 120:
        raise CommandError("Informe um nome de 1 a 120 caracteres.")
    if not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", slug) or slug in RESERVED_LABELS:
        raise CommandError("Identificador inválido ou reservado.")
    if settings.PLATFORM_ROOT_DOMAIN and f"{slug}.{settings.PLATFORM_ROOT_DOMAIN}" in settings.LEGACY_SITE_HOSTS:
        raise CommandError("Endereço reservado ao site legado.")
    return name, slug


class Command(BaseCommand):
    help = "Create an account, owner membership and unpublished domain in one transaction."

    def add_arguments(self, parser):
        parser.add_argument("--name", required=True)
        parser.add_argument("--slug", required=True)
        parser.add_argument("--owner-email", required=True)

    def handle(self, *args, **options):
        name, slug = validate_site_identity(options["name"], options["slug"])
        email = options["owner_email"].strip()
        try:
            with transaction.atomic():
                users = list(get_user_model().objects.filter(email__iexact=email, is_active=True).select_for_update()[:2])
                if len(users) != 1:
                    raise CommandError("O e-mail deve identificar exatamente uma conta de usuário ativa.")
                account = ArtistAccount.objects.create(name=name, slug=slug)
                profile = ArtistProfile.objects.create(
                    account=account, name=name, bio="", show_in_partners=False,
                )
                ArtistMembership.objects.create(account=account, user=users[0], role=ArtistMembership.Role.OWNER)
                ArtistDomain.objects.create(portfolio=profile, subdomain=slug, status=ArtistDomain.Status.PENDING, is_verified=False)
        except IntegrityError as exc:
            raise CommandError("Conta ou endereço já existe; nenhuma alteração foi aplicada.") from exc
        self.stdout.write(self.style.SUCCESS(f"Site {profile.pk} criado. Domínio pendente; nenhuma publicação ou permissão global foi concedida."))
