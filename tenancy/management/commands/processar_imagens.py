from pathlib import Path
from signal import SIGINT, SIGTERM, signal
from time import sleep

from django.core.management.base import BaseCommand, CommandError
from django.db import connection

from tenancy.image_upload_queue import queue_enabled, exclusive_worker, recover_interrupted_jobs, process_next


class Command(BaseCommand):
    help = "Process queued private image jobs; never enable before staging validation."

    def add_arguments(self, parser):
        parser.add_argument("--once", action="store_true")
        parser.add_argument("--heartbeat-file", type=Path)

    def handle(self, *args, **options):
        if not queue_enabled():
            raise CommandError("Image queue disabled.")
        heartbeat = options["heartbeat_file"]
        stopping = False

        def request_stop(_signum, _frame):
            nonlocal stopping
            stopping = True

        handlers = {signum: signal(signum, request_stop) for signum in (SIGTERM, SIGINT)}
        try:
            with exclusive_worker() as session:
                recovered = recover_interrupted_jobs()
                if recovered:
                    self.stderr.write(f"{recovered} image jobs require reconciliation.")
                while not stopping:
                    if connection.connection is not session or not connection.is_usable():
                        raise CommandError("Lost exclusive worker database session.")
                    if heartbeat:
                        heartbeat.touch()
                    processed = process_next()
                    if options["once"]:
                        return
                    if not processed and not stopping:
                        sleep(3)
        except RuntimeError as exc:
            raise CommandError(str(exc)) from exc
        finally:
            for signum, handler in handlers.items():
                signal(signum, handler)
