from django.test import SimpleTestCase
from .page_schema import normalize_page_schema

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
