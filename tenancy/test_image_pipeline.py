from hashlib import sha256
from io import BytesIO, StringIO
from unittest.mock import patch

from django.core.exceptions import ValidationError
from django.core.management import call_command
from django.test import SimpleTestCase
from PIL import Image, PngImagePlugin

from tenancy.image_pipeline import FULL_RECIPE, prepare_image


class ImagePipelineTests(SimpleTestCase):
    def source(self, image, fmt, **options):
        stream = BytesIO()
        image.save(stream, format=fmt, **options)
        return stream.getvalue()

    def test_original_bytes_and_transparency_are_preserved(self):
        image = Image.new("RGBA", (32, 24), (13, 71, 195, 143))
        metadata = PngImagePlugin.PngInfo()
        metadata.add_text("private-note", "do not publish")
        original = self.source(image, "PNG", pnginfo=metadata)
        bundle = prepare_image(BytesIO(original))
        self.assertEqual(bundle.original, original)
        self.assertEqual(bundle.original_sha256, sha256(original).hexdigest())
        self.assertEqual(len(bundle.renditions), 2)
        self.assertEqual(bundle.total_bytes, len(original) + sum(r.size_bytes for r in bundle.renditions))
        for item in bundle.renditions:
            with Image.open(BytesIO(item.content)) as result:
                self.assertEqual(result.size, image.size)
                self.assertEqual(result.convert("RGBA").tobytes(), image.tobytes())
                self.assertNotIn("private-note", result.info)
                self.assertIn("icc_profile", result.info)

    def test_photo_orientation_fallback_and_no_upscaling(self):
        image = Image.new("RGB", (800, 400), "blue")
        exif = Image.Exif()
        exif[274] = 6
        original = self.source(image, "JPEG", exif=exif)
        bundle = prepare_image(BytesIO(original))
        self.assertEqual((bundle.width, bundle.height), (400, 800))
        self.assertEqual({(r.width, r.height) for r in bundle.renditions},
                         {(160, 320), (320, 640), (400, 800)})
        self.assertEqual({r.extension for r in bundle.renditions}, {"jpg", "webp"})
        for item in bundle.renditions:
            with Image.open(BytesIO(item.content)) as result:
                self.assertEqual(result.size, (item.width, item.height))
                self.assertNotIn(274, result.getexif())
                self.assertIn("icc_profile", result.info)

    def test_invalid_data_and_untagged_cmyk_fail_explicitly(self):
        with self.assertRaises(ValidationError):
            prepare_image(BytesIO(b"not an image"))
        original = self.source(Image.new("CMYK", (8, 8)), "JPEG")
        with self.assertRaises(ValidationError):
            prepare_image(BytesIO(original))

    def test_profile_preserves_output_and_records_pipeline_phases(self):
        original = self.source(Image.new("RGBA", (32, 24), (13, 71, 195, 143)), "PNG")
        recipe = {**FULL_RECIPE, "rotation": 90}
        timings = {}
        baseline = prepare_image(BytesIO(original), recipe=recipe)
        observed = prepare_image(BytesIO(original), recipe=recipe, timings=timings)
        self.assertEqual(observed, baseline)
        self.assertEqual(set(timings), {"read_memory", "decode", "orient_color", "edit", "resize", "encode_webp", "encode_png"})
        self.assertTrue(all(wall >= 0 and cpu >= 0 for wall, cpu in timings.values()))

    def test_synthetic_benchmark_reads_no_db_and_reports_comparison(self):
        original = self.source(Image.new("RGB", (32, 24), "blue"), "PNG")
        output = StringIO()
        with patch("tenancy.management.commands.benchmark_compressao.synthetic_images",
                   return_value=[("small", original, FULL_RECIPE)]):
            call_command("benchmark_compressao", synthetic=True, repeats=2, stdout=output)
        report = output.getvalue()
        self.assertIn("r2_read_wall_ms=0.0", report)
        self.assertIn("standard generation_wall_median_ms=", report)
        self.assertIn("fast generation_wall_median_ms=", report)
        self.assertIn("encode_webp wall_median_ms=", report)
        self.assertEqual(report.count("pixels_equal=True"), 2)

    def test_invalid_icc_does_not_silently_change_colors(self):
        original = self.source(Image.new("RGB", (8, 8)), "PNG", icc_profile=b"invalid")
        with self.assertRaises(ValidationError):
            prepare_image(BytesIO(original))

    def test_animated_webp_rejected(self):
        original = self.source(Image.new("RGB", (8, 8), "red"), "WEBP", save_all=True,
                               append_images=[Image.new("RGB", (8, 8), "blue")], duration=100)
        with self.assertRaises(ValidationError):
            prepare_image(BytesIO(original))

    def test_identity_crop_produces_identical_renditions(self):
        from tenancy.image_pipeline import FULL_RECIPE
        original = self.source(Image.new("RGBA", (32, 24), (10, 20, 30, 128)), "PNG")
        a = prepare_image(BytesIO(original))
        b = prepare_image(BytesIO(original), recipe=FULL_RECIPE)
        self.assertEqual(a, b)

    def test_compact_retains_byte_identical_selected_variants(self):
        original = self.source(Image.new("RGBA", (2600, 500), (10, 20, 30, 128)), "PNG")
        normal = prepare_image(BytesIO(original))
        compact = prepare_image(BytesIO(original), compact=True)
        self.assertEqual(compact.original, original)
        self.assertEqual(len(normal.renditions), 10)
        self.assertEqual(len(compact.renditions), 4)
        self.assertEqual({max(r.width, r.height) for r in compact.renditions}, {320, 1280, 2560})
        self.assertEqual([max(r.width, r.height) for r in compact.renditions if r.extension == "png"], [1280])
        for rendition in compact.renditions:
            self.assertIn(rendition, normal.renditions)
        self.assertLess(compact.total_bytes, normal.total_bytes)

    def test_compact_preserves_public_fallback_for_portrait(self):
        original = self.source(Image.new("RGB", (400, 1350), "blue"), "JPEG")
        normal = prepare_image(BytesIO(original))
        compact = prepare_image(BytesIO(original), compact=True)
        fallback = [r for r in compact.renditions if r.extension == "jpg"]
        self.assertEqual([(r.width, r.height) for r in fallback], [(400, 1350)])
        self.assertIn(fallback[0], normal.renditions)
        self.assertTrue(all(r in normal.renditions for r in compact.renditions))

    def test_fast_lossless_keeps_decoded_pixels_dimensions_profile_and_original(self):
        image = Image.new("RGBA", (640, 480))
        image.putdata([(x % 256, y % 256, (x+y) % 256, 64+(x*y)%192)
                       for y in range(480) for x in range(640)])
        original = self.source(image, "PNG")
        old = prepare_image(BytesIO(original), compact=True)
        new = prepare_image(BytesIO(original), compact=True, fast_lossless=True)
        self.assertEqual(old.original, new.original)
        self.assertEqual(len(old.renditions), len(new.renditions))
        for a, b in zip(old.renditions, new.renditions):
            self.assertEqual((a.width,a.height,a.extension),(b.width,b.height,b.extension))
            with Image.open(BytesIO(a.content)) as pa, Image.open(BytesIO(b.content)) as pb:
                self.assertEqual(pa.convert("RGBA").tobytes(), pb.convert("RGBA").tobytes())
                self.assertEqual(pa.info["icc_profile"], pb.info["icc_profile"])

    def test_fast_lossless_does_not_change_jpeg_policy(self):
        original = self.source(Image.new("RGB", (800, 400), "blue"), "JPEG")
        self.assertEqual(prepare_image(BytesIO(original), compact=True),
                         prepare_image(BytesIO(original), compact=True, fast_lossless=True))

    def test_experimental_hybrid_matches_compact_bytes_for_every_variant(self):
        for mode, fmt in (("RGB", "JPEG"), ("RGBA", "PNG")):
            with self.subTest(fmt=fmt):
                color = (40, 80, 160, 120) if mode == "RGBA" else (40, 80, 160)
                original = self.source(Image.new(mode, (1600, 900), color), fmt)
                recipe = {**FULL_RECIPE, "rotation": 90}
                baseline = prepare_image(BytesIO(original), compact=True, recipe=recipe)
                initial = prepare_image(BytesIO(original), compact=True, recipe=recipe, rendition_stage="initial")
                detail = prepare_image(BytesIO(original), compact=True, recipe=recipe, rendition_stage="detail")
                self.assertEqual(initial.original, original)
                self.assertEqual(detail.original, original)
                self.assertEqual(len(initial.renditions), 2)
                self.assertEqual(set(initial.renditions + detail.renditions), set(baseline.renditions))
                self.assertLess(initial.total_bytes, baseline.total_bytes)

    def test_experimental_hybrid_small_image_has_no_duplicate_detail(self):
        original = self.source(Image.new("RGB", (32, 24), "blue"), "PNG")
        initial = prepare_image(BytesIO(original), compact=True, rendition_stage="initial")
        detail = prepare_image(BytesIO(original), compact=True, rendition_stage="detail")
        self.assertEqual(initial, prepare_image(BytesIO(original), compact=True))
        self.assertEqual(detail.renditions, ())
        with self.assertRaises(ValueError):
            prepare_image(BytesIO(original), rendition_stage="initial")
