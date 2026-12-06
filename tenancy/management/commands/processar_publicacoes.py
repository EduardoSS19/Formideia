from time import sleep
from django.core.management.base import BaseCommand, CommandError
from django.db import connection
from tenancy.publication_queue import queue_enabled, process_next, exclusive_worker, recover_interrupted_jobs


class Command(BaseCommand):
    help = "Process durable publication jobs with exclusive PostgreSQL session ownership."

    def add_arguments(self, parser):
        parser.add_argument("--once", action="store_true")

    def handle(self, *args, **options):
        if not queue_enabled():
            raise CommandError("Publication queue disabled.")
        try:
            with exclusive_worker():
                session = connection.connection
                recovered = recover_interrupted_jobs()
                if recovered:
                    self.stderr.write(f"{recovered} interrupted jobs require reconciliation.")
                while True:
                    if connection.connection is not session or not connection.is_usable():
                        raise CommandError("Lost exclusive worker database session; restart required.")
                    processed = process_next()
                    if options["once"]:
                        return
                    if not processed:
                        sleep(3)
        except RuntimeError as exc:
            raise CommandError(str(exc)) from exc
