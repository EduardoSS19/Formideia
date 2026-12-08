from contextlib import nullcontext
from pathlib import Path
from signal import SIGTERM
from tempfile import TemporaryDirectory
from unittest.mock import patch

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import SimpleTestCase, override_settings

MODULE = "tenancy.management.commands.processar_imagens"


class ImageWorkerCommandTests(SimpleTestCase):
    @override_settings(TENANT_MEDIA_QUEUE_ENABLED=False)
    def test_disabled_worker_does_not_acquire_the_database_lock(self):
        with patch(f"{MODULE}.exclusive_worker") as lock:
            with self.assertRaisesMessage(CommandError, "Image queue disabled."):
                call_command("processar_imagens")
        lock.assert_not_called()

    def test_sigterm_during_job_drains_current_job_and_never_claims_another(self):
        session = object()
        handlers = {}

        def install_handler(signum, handler):
            previous = handlers.get(signum)
            handlers[signum] = handler
            return previous

        def finish_current_job():
            handlers[SIGTERM](SIGTERM, None)
            return True

        with (
            TemporaryDirectory() as directory,
            patch(f"{MODULE}.queue_enabled", return_value=True),
            patch(f"{MODULE}.exclusive_worker", return_value=nullcontext(session)),
            patch(f"{MODULE}.recover_interrupted_jobs", return_value=0),
            patch(f"{MODULE}.connection") as database,
            patch(f"{MODULE}.signal", side_effect=install_handler),
            patch(f"{MODULE}.process_next", side_effect=finish_current_job) as process,
        ):
            database.connection = session
            database.is_usable.return_value = True
            heartbeat = Path(directory) / "heartbeat"
            call_command("processar_imagens", "--heartbeat-file", str(heartbeat))
            self.assertTrue(heartbeat.is_file())

        process.assert_called_once_with()
        self.assertIsNone(handlers[SIGTERM])

    def test_worker_never_claims_without_its_original_database_session(self):
        with (
            patch(f"{MODULE}.queue_enabled", return_value=True),
            patch(f"{MODULE}.exclusive_worker", return_value=nullcontext(object())),
            patch(f"{MODULE}.recover_interrupted_jobs", return_value=0),
            patch(f"{MODULE}.connection"),
            patch(f"{MODULE}.process_next") as process,
        ):
            with self.assertRaisesMessage(CommandError, "Lost exclusive worker database session."):
                call_command("processar_imagens", "--once")
        process.assert_not_called()
