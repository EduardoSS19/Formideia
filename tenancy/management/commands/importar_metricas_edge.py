import os
from datetime import date
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from tenancy.edge_metrics import query_day
from tenancy.delivery_metering import import_delivery_days


class Command(BaseCommand):
    help="Consulta métricas estimadas do Worker e importa dia UTC já validado."
    def add_arguments(self,parser):
        parser.add_argument("day")
        parser.add_argument("--confirm-coverage",action="store_true")
    def handle(self,*args,**options):
        if not options["confirm_coverage"]:
            raise CommandError("Confirme cobertura completa, atraso e ausência de falhas do coletor.")
        try:
            day=date.fromisoformat(options["day"])
            rows=query_day(os.environ.get("MEDIA_ANALYTICS_ACCOUNT_ID",""),os.environ.get("MEDIA_ANALYTICS_DATASET",""),
                os.environ.get("MEDIA_ANALYTICS_API_TOKEN",""),day)
            created=import_delivery_days(rows) if rows else 0
        except Exception as exc:
            # Never echo upstream errors or authorization credentials.
            raise CommandError("Consulta ou importação não confirmada; confira configuração e cobertura.") from None
        self.stdout.write(self.style.SUCCESS(f"{created} novos registros estimados. Dias sem dados continuam sem medição."))
