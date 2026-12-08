"""Read-only comparison of lossless compression effort on private or synthetic images."""
from concurrent.futures import ProcessPoolExecutor
from contextlib import nullcontext
from hashlib import sha256
from multiprocessing import get_context
from statistics import median
from time import perf_counter

from django.core.files.storage import storages
from django.core.management.base import BaseCommand, CommandError
from PIL import __version__ as pillow_version

from tenancy.image_benchmark import align_benchmark_icc, measure_image, synthetic_images
from tenancy.image_pipeline import FULL_RECIPE, MAX_SOURCE_BYTES, SRGB_BYTES
from tenancy.models import TenantAsset, TenantImageEdit


def _ms(seconds):
    return round(seconds * 1000.0, 1)


class Command(BaseCommand):
    help = "Compare standard and fast lossless compression without writing any data."

    def add_arguments(self, parser):
        sources = parser.add_mutually_exclusive_group(required=True)
        sources.add_argument("--account")
        sources.add_argument("--synthetic", action="store_true")
        parser.add_argument("--limit", type=int, default=6)
        parser.add_argument("--repeats", type=int, default=1)
        parser.add_argument("--processes", type=int, choices=(1, 2), default=1)

    def handle(self, *args, **options):
        repeats, processes, limit = options["repeats"], options["processes"], options["limit"]
        if not 1 <= limit <= 6 or not 1 <= repeats <= 5:
            raise CommandError("Use 1–6 images and 1–5 repetitions.")
        reads = []
        fixtures = synthetic_images()[:limit] if options["synthetic"] else self._stored(
            options["account"], limit, reads
        )
        self.stdout.write(
            f"pillow={pillow_version} images={len(fixtures)} repeats={repeats} processes={processes} "
            f"r2_read_wall_ms={_ms(sum(reads))}"
        )
        runs = {"standard": [], "fast": []}
        signatures = None
        context = ProcessPoolExecutor(
            processes, mp_context=get_context("spawn"), initializer=align_benchmark_icc, initargs=(SRGB_BYTES,),
        ) if processes > 1 else nullcontext()
        with context as pool:
            for index in range(repeats):
                order = ("standard", "fast") if index % 2 == 0 else ("fast", "standard")
                for mode in order:
                    jobs = [(label, data, recipe, mode == "fast") for label, data, recipe in fixtures]
                    started = perf_counter()
                    results = list((pool.map if pool else map)(measure_image, jobs))
                    elapsed = perf_counter() - started
                    current = [result["signature"] for result in results]
                    if signatures is None:
                        signatures = current
                    elif signatures != current:
                        raise CommandError("A variant changed format, dimensions, RGBA pixels, ICC or metadata presence.")
                    runs[mode].append((elapsed, results))
        for mode, samples in runs.items():
            total_wall = [sum(item["wall"] for item in batch) for _, batch in samples]
            total_cpu = [sum(item["cpu"] for item in batch) for _, batch in samples]
            batch_wall = [elapsed for elapsed, _ in samples]
            total_bytes = [sum(item["bytes"] for item in batch) for _, batch in samples]
            self.stdout.write(
                f"{mode} generation_wall_median_ms={_ms(median(total_wall))} "
                f"generation_wall_min_ms={_ms(min(total_wall))} generation_wall_max_ms={_ms(max(total_wall))} "
                f"generation_cpu_median_ms={_ms(median(total_cpu))} "
                f"batch_with_validation_median_ms={_ms(median(batch_wall))} "
                f"variant_bytes_median={median(total_bytes):.0f} pixels_equal=True"
            )
            phases = sorted({phase for _, batch in samples for item in batch for phase in item["phases"]})
            for phase in phases:
                totals = [tuple(sum(item["phases"].get(phase, (0, 0))[metric] for item in batch)
                                for metric in (0, 1)) for _, batch in samples]
                wall, cpu = (median(values) for values in zip(*totals))
                self.stdout.write(f"  {phase} wall_median_ms={_ms(wall)} cpu_median_ms={_ms(cpu)}")
            for position, (label, _, _) in enumerate(fixtures):
                points = [batch[position] for _, batch in samples]
                self.stdout.write(
                    f"  image={label} wall_median_ms={_ms(median(p['wall'] for p in points))} "
                    f"bytes_median={median(p['bytes'] for p in points):.0f}"
                )
        self.stdout.write("Read-only. Generation excludes R2 reads, equality checks, writes, DB and queue.")

    def _stored(self, account, limit, reads):
        rows = list(TenantAsset.objects.filter(
            portfolio__account__slug=account, state=TenantAsset.State.STORED,
            storage_key__contains="/original/",
        ).order_by("-pk")[:limit])
        if not rows:
            raise CommandError("No stored originals found.")
        storage = storages["tenant_private"]
        fixtures = []
        for index, row in enumerate(reversed(rows), 1):
            started = perf_counter()
            with storage.open(row.storage_key, "rb") as stream:
                data = stream.read(MAX_SOURCE_BYTES + 1)
            reads.append(perf_counter() - started)
            expected = row.storage_key.rsplit("/", 1)[-1].split(".")[0]
            if len(data) != row.size_bytes or len(data) > MAX_SOURCE_BYTES or sha256(data).hexdigest() != expected:
                raise CommandError("Original integrity mismatch.")
            edit = TenantImageEdit.objects.filter(original=row).first()
            fixtures.append((str(index), data, edit.recipe if edit else FULL_RECIPE))
        return fixtures
