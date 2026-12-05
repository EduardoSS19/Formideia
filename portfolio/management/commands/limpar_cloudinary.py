from datetime import datetime, timedelta, timezone
import os
import re

from django.core.management.base import BaseCommand, CommandError
from portfolio.media_references import is_referenced, reference_inventory

# Only known application upload namespaces. Unclassified assets are retained.
MANAGED = re.compile(r"^(?:media/)?(?:obras|fundos|sobre|identidade)/")


class Command(BaseCommand):
    help = "Inventaria imagens do Cloudinary e identifica órfãs. Por padrão não apaga nada."

    def add_arguments(self, parser):
        parser.add_argument("--apagar", action="store_true", help="Exclui órfãs elegíveis.")
        parser.add_argument("--idade-minima-horas", type=int, default=24)

    def handle(self, *args, **options):
        if options["idade_minima_horas"] < 24:
            raise CommandError("A idade mínima de segurança é 24 horas.")
        environment = os.environ.get("RAILWAY_ENVIRONMENT_NAME", "")
        if options["apagar"] and environment and environment.lower() != "production":
            raise CommandError("Exclusão bloqueada fora do ambiente de produção.")
        try:
            import cloudinary.api
            import cloudinary_storage.storage  # noqa: F401
        except ImportError as error:
            raise CommandError("Cloudinary não está instalado.") from error

        refs = reference_inventory()
        limite = datetime.now(timezone.utc) - timedelta(hours=options["idade_minima_horas"])
        orfas, mantidas, recentes, desconhecidas = {}, 0, 0, 0
        cursor = None
        while True:
            resposta = cloudinary.api.resources(
                type="upload", resource_type="image", max_results=500, next_cursor=cursor
            )
            for recurso in resposta.get("resources", []):
                public_id = recurso["public_id"]
                if not MANAGED.match(public_id):
                    desconhecidas += 1
                    continue
                if is_referenced(public_id, refs):
                    mantidas += 1
                    continue
                criado = datetime.fromisoformat(recurso["created_at"].replace("Z", "+00:00"))
                if criado > limite:
                    recentes += 1
                    continue
                orfas[public_id] = recurso.get("bytes") or 0
            cursor = resposta.get("next_cursor")
            if not cursor:
                break

        self.stdout.write(
            f"Referenciadas: {mantidas} | Recentes: {recentes} | "
            f"Fora das pastas gerenciadas: {desconhecidas} | Órfãs candidatas: {len(orfas)}"
        )
        self.stdout.write(f"Bytes originais candidatos à liberação: {sum(orfas.values())}")
        for public_id, size in sorted(orfas.items()):
            self.stdout.write(f"  candidata: {public_id} ({size} bytes)")

        if not options["apagar"] or not orfas:
            self.stdout.write("Nada foi apagado.")
            return

        # Re-read the database immediately before each batch, including any
        # new draft or historical layout created during the inventory.
        apagadas, protegidas, falhas = 0, 0, []
        ids = list(orfas)
        for i in range(0, len(ids), 100):
            refs = reference_inventory()
            batch = [key for key in ids[i:i+100] if not is_referenced(key, refs)]
            protegidas += len(ids[i:i+100]) - len(batch)
            if not batch:
                continue
            result = cloudinary.api.delete_resources(batch, resource_type="image", type="upload", invalidate=True)
            deleted = result.get("deleted", {})
            for key in batch:
                if deleted.get(key) == "deleted":
                    apagadas += 1
                elif deleted.get(key) != "not_found":
                    falhas.append(key)
        self.stdout.write(f"Exclusões confirmadas: {apagadas} | Referências novas protegidas: {protegidas} | Falhas: {len(falhas)}")
        if falhas:
            raise CommandError("Cloudinary não confirmou todas as exclusões: " + ", ".join(falhas))
