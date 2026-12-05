"""Import only finalized, trusted delivery totals from a local JSON file."""
import json
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from tenancy.delivery_metering import import_delivery_days


class Command(BaseCommand):
    help = "Importa totais diários de mídia verificados pelo coletor confiável."

    def add_arguments(self, parser):
        parser.add_argument("arquivo")

    def handle(self, *args, **options):
        try:
            with open(options["arquivo"], "rb") as stream:
                data = stream.read(2 * 1024 * 1024 + 1)
            if len(data) > 2 * 1024 * 1024:
                raise ValidationError("Arquivo muito grande.")
            created = import_delivery_days(json.loads(data))
        except (OSError, ValueError, UnicodeError, ValidationError) as exc:
            raise CommandError("Importação rejeitada: " + str(exc)) from exc
        self.stdout.write(self.style.SUCCESS(f"{created} registros novos; reenvios idênticos ignorados."))
