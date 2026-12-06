from time import sleep
from django.core.management.base import BaseCommand, CommandError
from django.db import close_old_connections
from tenancy.publication_queue import queue_enabled, process_next


class Command(BaseCommand):
    help = "Process durable tenant publication jobs; no automatic replay of ambiguous writes."

    def add_arguments(self, parser):
        parser.add_argument("--once", action="store_true")

    def handle(self, *args, **options):
        if not queue_enabled():
            raise CommandError("Publication queue disabled.")
        while True:
            close_old_connections()
            processed = process_next()
            if options["once"]:
                return
            if not processed:
                sleep(3)
