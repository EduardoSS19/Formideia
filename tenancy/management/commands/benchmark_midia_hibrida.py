"""Synthetic, read-only comparison; no storage, database or production configuration."""
from io import BytesIO
from time import perf_counter, process_time
from statistics import median

from django.core.management.base import BaseCommand, CommandError

from tenancy.image_benchmark import synthetic_images
from tenancy.image_pipeline import prepare_image


class Command(BaseCommand):
    help = "Compare eager compact vs initial thumbnail+web fallback and deferred details."

    def add_arguments(self, parser):
        parser.add_argument("--repeats", type=int, default=1)

    def handle(self, *args, **options):
        repeats = options["repeats"]
        if not 1 <= repeats <= 5:
            raise CommandError("Use 1–5 repetitions.")
        totals = {"all": [], "initial": [], "detail": []}
        for label, data, recipe in synthetic_images():
            samples = {mode: [] for mode in totals}
            for index in range(repeats):
                output = {}
                order = ("all", "initial", "detail") if index % 2 == 0 else ("initial", "detail", "all")
                for mode in order:
                    wall, cpu = perf_counter(), process_time()
                    bundle = prepare_image(BytesIO(data), recipe=recipe, compact=True, rendition_stage=mode)
                    samples[mode].append((perf_counter()-wall, process_time()-cpu, sum(r.size_bytes for r in bundle.renditions)))
                    if bundle.original != data:
                        raise CommandError("Original changed.")
                    output[mode] = bundle
                if set(output["initial"].renditions + output["detail"].renditions) != set(output["all"].renditions):
                    raise CommandError("Variant mismatch.")
            self.stdout.write(f"image={label} original_bytes={len(data)} exact_variants=true")
            for mode, values in samples.items():
                wall, cpu, size = (median(column) for column in zip(*values))
                totals[mode].append((wall, cpu, size))
                self.stdout.write(f"  {mode} wall_ms={wall*1000:.1f} cpu_ms={cpu*1000:.1f} derivative_bytes={size:.0f}")
        for mode, values in totals.items():
            wall, cpu, size = (sum(column) for column in zip(*values))
            self.stdout.write(f"TOTAL {mode} wall_ms={wall*1000:.1f} cpu_ms={cpu*1000:.1f} derivative_bytes={size:.0f}")
        self.stdout.write("Initial stage retains compatible gallery size; detail stage re-decodes source. No R2 writes, queue, HTTP or cache measured. Live uploads unchanged.")
