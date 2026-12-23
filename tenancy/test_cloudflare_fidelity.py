from io import BytesIO

from django.test import SimpleTestCase
from PIL import Image

from tenancy.management.commands.benchmark_midia_cloudflare import metrics, compare_outputs


class CloudflareFidelityTests(SimpleTestCase):
    def test_identical_and_different_alpha(self):
        ref=Image.new("RGBA",(2,2),(20,30,40,120))
        same=metrics(ref,ref)
        self.assertTrue(same["rgba_exact"])
        self.assertTrue(same["alpha_exact"])
        self.assertIsNone(same["black_psnr_db"])
        other=Image.new("RGBA",(2,2),(20,30,40,121))
        self.assertFalse(metrics(ref,other)["alpha_exact"])
        self.assertFalse(metrics(ref,Image.new("RGBA",(1,1)))["dimensions_match"])

    def test_comparison_normalizes_color_and_reports_format(self):
        b=BytesIO()
        Image.new("RGB",(2,2),"blue").save(b,format="PNG")
        result=compare_outputs(b.getvalue(),b.getvalue())
        self.assertTrue(result["white_exact"])
        self.assertEqual(result["format"],"PNG")
