from django.test import SimpleTestCase
from portfolio.layout_settings import normalize_custom_sections


class ComparisonSettingsTests(SimpleTestCase):
    def test_comparison_preserves_pair_and_rejects_unsafe_url(self):
        section = {"id": "comparison-one", "type": "comparison", "title": "Antes e depois",
                   "design": {"layout": "compare-slider"}, "items": [
                       {"title": "Reforma", "image_before": "https://example.test/before.png",
                        "image_after": "https://example.test/after.png"},
                       {"title": "Unsafe", "image_before": "javascript:alert(1)"}]}
        result = normalize_custom_sections([section])[0]
        self.assertEqual(result["design"]["layout"], "compare-slider")
        self.assertEqual(result["items"][0]["image_after"], "https://example.test/after.png")
        self.assertNotIn("image_before", result["items"][1])

    def test_existing_healed_work_layout_preserved(self):
        result = normalize_custom_sections([{"id": "healed", "type": "healed-work",
            "title": "Cicatrizados", "design": {"layout": "before-after"}, "items": []}])
        self.assertEqual(result[0]["design"]["layout"], "before-after")
