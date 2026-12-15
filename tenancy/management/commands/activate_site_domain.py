"""Explicitly activate or disable one platform subdomain after DNS configuration."""
import re

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from tenancy.models import ArtistDomain
from tenancy.routing import RESERVED_LABELS


SUBDOMAIN_RE = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?")


def normalize_subdomain(value, root_domain):
    hostname = (value or "").strip().lower().rstrip(".")
    if root_domain and hostname.endswith("." + root_domain):
        hostname = hostname[: -len(root_domain) - 1]
    if not hostname or not SUBDOMAIN_RE.fullmatch(hostname) or hostname in RESERVED_LABELS:
        raise CommandError("Informe um subdomínio válido; rótulos reservados não podem ser ativados.")
    if root_domain and f"{hostname}.{root_domain}" in settings.LEGACY_SITE_HOSTS:
        raise CommandError("Endereço reservado ao site legado.")
    return hostname


class Command(BaseCommand):
    help = "Ativa ou desativa um subdomínio de site já cadastrado, após conferir o DNS."

    def add_arguments(self, parser):
        parser.add_argument("--subdomain", required=True, help="Rótulo ou host completo, por exemplo augusto.formideia.com.br")
        parser.add_argument("--disable", action="store_true", help="Desativa o endereço sem apagar o cadastro.")

    def handle(self, *args, **options):
        root = settings.PLATFORM_ROOT_DOMAIN
        if not root:
            raise CommandError("Configure PLATFORM_ROOT_DOMAIN antes de ativar subdomínios.")
        subdomain = normalize_subdomain(options["subdomain"], root)
        domain = (
            ArtistDomain.objects.select_related("portfolio", "portfolio__account")
            .filter(subdomain=subdomain)
            .first()
        )
        if domain is None:
            raise CommandError(
                f"Subdomínio {subdomain!r} não cadastrado. Provisione o site e confira o identificador."
            )

        if options["disable"]:
            if domain.status != ArtistDomain.Status.DISABLED:
                domain.status = ArtistDomain.Status.DISABLED
                domain.save(update_fields=["status", "updated_at"])
            self.stdout.write(self.style.WARNING(f"{domain.hostname} desativado. O endereço deixa de responder."))
            return

        account = domain.portfolio.account
        if account is None or not account.is_active:
            raise CommandError("A conta do site precisa estar ativa para publicar o subdomínio.")
        if domain.status == ArtistDomain.Status.ACTIVE and domain.is_verified:
            self.stdout.write(f"{domain.hostname} já está ativo.")
            return
        domain.status = ArtistDomain.Status.ACTIVE
        domain.is_verified = True
        domain.save(update_fields=["status", "is_verified", "updated_at"])
        self.stdout.write(
            self.style.SUCCESS(
                f"{domain.hostname} ativado para o site #{domain.portfolio_id}. "
                "Confira HTTPS, conteúdo público e isolamento antes de divulgar."
            )
        )
