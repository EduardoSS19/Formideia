from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from portfolio.models import ArtistProfile
from portfolio.tenant_content import PortfolioContent
from tenancy.models import TenantAsset, TenantPublishedWorkCover, TenantWorkCover
from tenancy.public_media import stored_cover_variants
from tenancy.publication import BUNDLE
from tenancy.work_publication import prepared_bundle
from django.core.exceptions import ValidationError


class Command(BaseCommand):
    help = "Aplica a capa privada selecionada à obra pública ou restaura a capa legada."

    def add_arguments(self, parser):
        parser.add_argument("action", choices=["publish", "revoke"])
        parser.add_argument("site_id", type=int)
        parser.add_argument("work_id", type=int)
        parser.add_argument("--bundle", help="ID do conjunto conferido pelo operador, obrigatório ao publicar.")
        parser.add_argument("--operator", required=True)
        parser.add_argument("--confirm", action="store_true")

    @transaction.atomic
    def handle(self, *args, **options):
        if not options["confirm"]:
            raise CommandError("Confirme a operação com --confirm.")
        if not get_user_model().objects.filter(
            username=options["operator"], is_superuser=True, is_active=True,
        ).exists():
            raise CommandError("Operador inválido.")
        site = ArtistProfile.objects.filter(pk=options["site_id"], account__is_active=True).first()
        if site is None:
            raise CommandError("Site indisponível.")
        work = PortfolioContent(site.pk).works().select_for_update(of=("self",)).filter(pk=options["work_id"]).first()
        if work is None:
            raise CommandError("Obra indisponível neste site.")
        if options["action"] == "revoke":
            TenantPublishedWorkCover.objects.filter(work=work).delete()
            return "Capa legada restaurada."

        prefix = f"sites/{site.pk}/bundles/"
        selection = TenantWorkCover.objects.filter(
            work=work, original__portfolio=site, original__state=TenantAsset.State.STORED,
            original__storage_key__startswith=prefix,
        ).select_related("original").first()
        if selection is None or not work.is_active or not work.category.is_active:
            raise CommandError("Publique a obra e selecione uma capa privada do mesmo site.")
        bundle, _, path = selection.original.storage_key.removeprefix(prefix).partition("/")
        if bundle != options["bundle"]:
            raise CommandError("Informe em --bundle o ID conferido da seleção privada atual.")
        if not BUNDLE.fullmatch(bundle) or not path.startswith("original/") or not stored_cover_variants(site, {bundle}):
            raise CommandError("Publique as variantes deste conjunto antes de aplicar a capa.")
        try:
            prepared_bundle(site, bundle)
        except ValidationError as exc:
            raise CommandError("Conjunto público incompleto.") from exc
        TenantPublishedWorkCover.objects.update_or_create(work=work, defaults={"original": selection.original})
        return "Capa R2 aplicada à obra."
