import json

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Permission
from django.test import TestCase
from django.urls import reverse

from .layout_settings import normalize_layout_settings
from .models import ArtistProfile


class CmsLayoutApiTests(TestCase):
    def setUp(self):
        self.profile, _ = ArtistProfile.objects.get_or_create(
            pk=1, defaults={"name": "Artista", "bio": "Biografia"}
        )
        self.profile.layout_settings = {}
        self.profile.save(update_fields=["layout_settings"])
        self.staff = get_user_model().objects.create_user(
            username="layout-editor", password="test-password-123", is_staff=True
        )
        permission = Permission.objects.get(
            content_type__app_label="portfolio", codename="change_artistprofile"
        )
        self.staff.user_permissions.add(permission)

    def test_anonymous_and_non_staff_users_cannot_read_layout(self):
        self.assertEqual(self.client.get(reverse("cms-layout")).status_code, 401)
        visitor = get_user_model().objects.create_user(username="layout-visitor")
        self.client.force_login(visitor)
        response = self.client.get(reverse("cms-layout"))
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()["error"], "staff_required")

    def test_staff_can_read_default_layout_settings(self):
        self.client.force_login(self.staff)
        response = self.client.get(reverse("cms-layout"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["settings"], normalize_layout_settings({}, legacy_profile=True))
        self.assertTrue(response.json()["permissions"]["canChange"])

    def test_editor_can_update_allow_listed_layout_settings(self):
        self.client.force_login(self.staff)
        response = self.client.patch(
            reverse("cms-layout"),
            data=json.dumps({"content_width": "wide", "gallery_columns": "4", "default_gallery_view": "grade"}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200)
        self.profile.refresh_from_db()
        self.assertEqual(self.profile.layout_settings["content_width"], "wide")
        self.assertEqual(self.profile.layout_settings["gallery_columns"], "4")
        self.assertEqual(response.json()["settings"]["hero_alignment"], "center")

    def test_color_picker_accepts_hex_colors_and_persists_them(self):
        self.client.force_login(self.staff)
        response = self.client.patch(
            reverse("cms-layout"),
            data=json.dumps({"dark_color_background": "#F4F1E8", "light_color_accent": "#9a735e"}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200)
        self.profile.refresh_from_db()
        self.assertEqual(self.profile.layout_settings["dark_color_background"], "#f4f1e8")
        self.assertEqual(self.profile.layout_settings["light_color_accent"], "#9a735e")
        self.assertNotEqual(response.json()["settings"]["dark_color_accent"], response.json()["settings"]["light_color_accent"])

    def test_invalid_colors_and_unknown_keys_are_rejected_without_saving(self):
        self.client.force_login(self.staff)
        for payload in ({"dark_color_background": "red"}, {"light_color_accent": "#fff"}, {"dark_color_text": "url(javascript:alert(1))"}, {"color_background": "#ffffff"}, {"unknown": "#ffffff"}):
            response = self.client.patch(
                reverse("cms-layout"), data=json.dumps(payload), content_type="application/json"
            )
            self.assertEqual(response.status_code, 400)
        self.profile.refresh_from_db()
        self.assertEqual(self.profile.layout_settings, {})

    def test_invalid_values_and_unknown_keys_are_rejected_without_saving(self):
        self.client.force_login(self.staff)
        for payload in ({"content_width": "100vw"}, {"unknown": "anything"}, {"gallery_columns": 4}):
            response = self.client.patch(
                reverse("cms-layout"), data=json.dumps(payload), content_type="application/json"
            )
            self.assertEqual(response.status_code, 400)
        self.profile.refresh_from_db()
        self.assertEqual(self.profile.layout_settings, {})

    def test_staff_without_edit_permission_cannot_change_layout(self):
        readonly = get_user_model().objects.create_user(username="layout-readonly", is_staff=True)
        self.client.force_login(readonly)
        response = self.client.patch(
            reverse("cms-layout"), data=json.dumps({"content_width": "wide"}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()["error"], "layout_edit_permission_required")

    def test_layout_updates_require_csrf(self):
        from django.test import Client
        client = Client(enforce_csrf_checks=True)
        client.force_login(self.staff)
        payload = json.dumps({"hero_alignment": "left"})
        rejected = client.patch(reverse("cms-layout"), data=payload, content_type="application/json")
        client.get(reverse("cms-layout"))
        token = client.cookies["csrftoken"].value
        accepted = client.patch(
            reverse("cms-layout"), data=payload, content_type="application/json",
            HTTP_X_CSRFTOKEN=token,
        )
        self.assertEqual(rejected.status_code, 403)
        self.assertEqual(accepted.status_code, 200)


    def test_editor_can_save_independent_bio_and_references_visibility(self):
        self.client.force_login(self.staff)
        response = self.client.patch(
            reverse("cms-layout"),
            data=json.dumps({"show_bio_image": False, "show_bio": True, "show_references": False}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200)
        self.profile.refresh_from_db()
        self.assertFalse(response.json()["settings"]["show_bio_image"])
        self.assertTrue(response.json()["settings"]["show_bio"])
        self.assertFalse(response.json()["settings"]["show_references"])
        self.assertFalse(self.profile.layout_settings["show_references"])

    def test_visibility_options_reject_non_boolean_values(self):
        self.client.force_login(self.staff)
        response = self.client.patch(
            reverse("cms-layout"),
            data=json.dumps({"show_bio": "false"}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 400)

    def test_editor_can_save_artist_specific_sections(self):
        self.client.force_login(self.staff)
        sections = [{
            "id": "tattoo-flash-demo", "type": "tattoo-flash",
            "title": "Flash disponíveis", "intro": "Desenhos prontos.",
            "items": [{"title": "Lua crescente", "description": "Blackwork", "url": "https://example.com/flash", "image": "https://example.com/flash.jpg", "period": "Disponível"}],
        }]
        response = self.client.patch(
            reverse("cms-layout"), data=json.dumps({"custom_sections": sections}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200)
        self.profile.refresh_from_db()
        self.assertEqual(response.json()["settings"]["custom_sections"], sections)
        self.assertEqual(self.profile.layout_settings["custom_sections"], sections)


    def test_editor_can_save_section_design_and_type_specific_content(self):
        self.client.force_login(self.staff)
        sections = [{
            "id": "tattoo-booking-demo", "type": "tattoo-booking",
            "title": "Agendamento", "intro": "Como reservar.",
            "design": {"layout": "accordion", "columns": "1", "image_ratio": "portrait", "density": "compact"},
            "items": [{
                "title": "Solicitar orçamento", "step": "1 · Envie sua ideia",
                "channel": "Instagram", "response_time": "3 dias úteis",
                "policy": "Envie referências.", "url": "https://example.com/agendar",
            }],
        }]
        response = self.client.patch(
            reverse("cms-layout"), data=json.dumps({"custom_sections": sections}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200)
        self.profile.refresh_from_db()
        self.assertEqual(response.json()["settings"]["custom_sections"], sections)
        self.assertEqual(self.profile.layout_settings["custom_sections"], sections)

    def test_custom_sections_reject_unsafe_links(self):
        self.client.force_login(self.staff)
        response = self.client.patch(
            reverse("cms-layout"),
            data=json.dumps({"custom_sections": [{"id": "unsafe", "type": "services", "title": "Serviços", "intro": "", "items": [{"title": "Contato", "url": "javascript:alert(1)"}]}]}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 400)


    def test_existing_portfolio_loads_both_legacy_gallery_experiences(self):
        self.client.force_login(self.staff)
        response = self.client.get(reverse("cms-layout"))
        settings = response.json()["settings"]
        self.assertEqual(settings["presentation_mode"], "lista")
        self.assertEqual(settings["gallery_view_count"], "2")
        self.assertEqual(settings["gallery_secondary_mode"], "grade")

    def test_editor_can_save_both_gallery_experiences(self):
        self.client.force_login(self.staff)
        response = self.client.patch(
            reverse("cms-layout"),
            data=json.dumps({
                "presentation_mode": "lista",
                "gallery_view_count": "2",
                "gallery_secondary_mode": "grade",
            }),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["settings"]["gallery_view_count"], "2")
        self.assertEqual(response.json()["settings"]["gallery_secondary_mode"], "grade")
