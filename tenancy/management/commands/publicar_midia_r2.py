from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError, PermissionDenied
from django.core.management.base import BaseCommand, CommandError
from tenancy.publication import PublicationService


class Command(BaseCommand):
    help = "Publicação explícita ou revogação de variantes; nunca publica originais."

    def add_arguments(self, parser):
        parser.add_argument("action", choices=["publish","revoke"])
        parser.add_argument("site_id", type=int)
        parser.add_argument("bundle")
        parser.add_argument("--operator", required=True)
        parser.add_argument("--confirm", action="store_true")

    def handle(self, *args, **options):
        if not options["confirm"]:
            raise CommandError("Confirme a operação explicitamente com --confirm.")
        user = get_user_model().objects.filter(username=options["operator"],is_superuser=True,is_active=True).first()
        if not user:
            raise CommandError("Operador inválido.")
        try:
            service = PublicationService(user, options["site_id"])
            result = getattr(service,options["action"])(options["bundle"])
        except (ValidationError, PermissionDenied) as exc:
            raise CommandError(str(exc)) from exc
        self.stdout.write(self.style.SUCCESS(f"Operação concluída: {len(result) if isinstance(result,list) else result} objetos."))
