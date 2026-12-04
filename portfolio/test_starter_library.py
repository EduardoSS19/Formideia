from django.test import SimpleTestCase
from .page_schema import normalize_page_schema
from .layout_settings import normalize_layout_settings

class StarterLibraryTests(SimpleTestCase):
    def test_new_site_blocks_preserve_selected_order_and_items(self):
        types = ["locations", "programs", "resources", "opportunities", "partners", "client-stories", "milestones"]
        sections = [
            {"id": "starter-" + kind, "type": kind, "settings": {"title": kind, "layout": "list"},
             "items": [{"title": "Example", "description": "Content", "period": "2026", "link_url": "https://example.com"}]}
            for kind in types
        ]
        result = normalize_page_schema({"version": 1, "engine": "modular", "pages": [
            {"id": "inicio", "slug": "inicio", "title": "Início", "published": True, "sections": sections}
        ]})
        self.assertEqual([section["type"] for section in result["pages"][0]["sections"]], types)
        self.assertEqual(result["pages"][0]["sections"], sections)

    def test_new_gallery_modes_require_modular_renderer(self):
        for mode in ("contact-sheet", "accordion-gallery", "diptych"):
            with self.subTest(mode=mode):
                schema = {"version": 1, "engine": "modular", "pages": [
                    {"id": "inicio", "slug": "inicio", "title": "Início", "published": True, "sections": [
                        {"id": "obras", "type": "gallery", "settings": {"gallery_mode": mode}},
                        {"id": "flash", "type": "tattoo-flash", "settings": {"gallery_mode": mode}}
                    ]}
                ]}
                normalized = normalize_layout_settings({"presentation_mode": mode, "page_schema": schema})
                self.assertEqual(normalized["presentation_mode"], mode)
                self.assertEqual([section["settings"]["gallery_mode"] for section in normalized["page_schema"]["pages"][0]["sections"]], [mode, mode])
                self.assertEqual(normalize_layout_settings({"presentation_mode": mode})["presentation_mode"], "editorial")
