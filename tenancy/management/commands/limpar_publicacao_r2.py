from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError, PermissionDenied
from django.core.management.base import BaseCommand, CommandError
from portfolio.models import ArtistProfile
from tenancy.models import TenantAsset
from tenancy.publication import PublicationService, roots
from tenancy.publication_queue import exclusive_worker
from tenancy.work_publication import assert_unreferenced


class Command(BaseCommand):
    help = "Inspect or safely remove an unreferenced public bundle, preserving originals."

    def add_arguments(self, parser):
        parser.add_argument("site_id", type=int)
        parser.add_argument("bundle")
        parser.add_argument("--operator", required=True)
        parser.add_argument("--confirm", action="store_true")
        parser.add_argument("--reconcile-pending", action="store_true")

    def handle(self, *args, **options):
        user = get_user_model().objects.filter(username=options["operator"], is_superuser=True, is_active=True).first()
        site = ArtistProfile.objects.filter(pk=options["site_id"]).first()
        if not user or not site:
            raise CommandError("Operador ou site inválido.")
        if options["reconcile_pending"] and not options["confirm"]:
            raise CommandError("Conciliação exige confirmação explícita e manutenção.")
        try:
            _, root = roots(site, options["bundle"])
            if not options["confirm"]:
                assert_unreferenced(site, options["bundle"])
                count = TenantAsset.objects.filter(portfolio=site, storage_key__startswith=root).count()
                self.stdout.write(f"Simulação: {count} registros públicos, sem referências detectadas. Nenhum objeto alterado.")
                return
            with exclusive_worker():
                count = PublicationService(user, site.pk).revoke(
                    options["bundle"], only_unreferenced=True, reconcile_pending=options["reconcile_pending"])
            self.stdout.write(self.style.SUCCESS(f"{count} objetos públicos removidos; originais preservados."))
        except (ValidationError, PermissionDenied, RuntimeError) as exc:
            raise CommandError(str(exc)) from exc
