from hashlib import sha256
from io import BytesIO

from django.core.exceptions import ValidationError
from django.test import SimpleTestCase
from PIL import Image, PngImagePlugin

from tenancy.image_pipeline import prepare_image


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
