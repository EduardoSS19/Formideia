from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse

from portfolio.layout_settings import normalize_layout_settings, is_valid_layout_setting
from portfolio.models import ArtistProfile, Category, Work, WorkImage
from portfolio.page_schema import normalize_page_schema
from portfolio.tenant_content import legacy_profile


class EditorialUtilitiesTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.profile = legacy_profile() or ArtistProfile.objects.create(name="Site de teste", bio="")
        cls.category = Category.objects.create(portfolio=cls.profile, key="utilities-test", title="Coleção")
        cls.work = Work.objects.create(category=cls.category, title="Imagem pública de teste", image_url="/media/test.jpg", image_alt="Uma forma azul")
        cls.draft = Work.objects.create(category=cls.category, title="Imagem privada de teste", image_url="/media/private.jpg", is_active=False)
        cls.image = WorkImage.objects.create(work=cls.work, image="test/extra.jpg")
        other = ArtistProfile.objects.create(name="Site externo privado", bio="")
        category = Category.objects.create(portfolio=other, key="utilities-foreign", title="Coleção externa")
        cls.foreign = Work.objects.create(category=category, title="Imagem externa privada", image_url="/media/foreign.jpg")
        cls.admin = get_user_model().objects.create_superuser("utilities-admin", password="test-utility-password", email="utilities@example.com")

    def test_picker_only_offers_already_public_local_assets(self):
        self.assertEqual(self.client.get(reverse("cms-reusable-images")).status_code, 401)
        self.client.force_login(self.admin)
        response = self.client.get(reverse("cms-reusable-images"), {"q": "Imagem pública de teste"})
        self.assertContains(response, "/media/test.jpg")
        self.assertNotContains(response, "/media/private.jpg")
        self.assertNotContains(response, "/media/foreign.jpg")
        all_images = self.client.get(reverse("cms-reusable-images"), {"q": "Imagem"})
        self.assertNotContains(all_images, "Imagem privada de teste")
        self.assertNotContains(all_images, "Imagem externa privada")

    def test_export_is_private_scoped_and_includes_drafts_without_credentials(self):
        self.assertEqual(self.client.get(reverse("cms-export")).status_code, 401)
        self.client.force_login(self.admin)
        response = self.client.get(reverse("cms-export"))
        self.assertEqual(response.status_code, 200)
        self.assertIn("attachment", response["Content-Disposition"])
        self.assertFalse(response.json()["includes_files"])
        self.assertContains(response, "Imagem privada de teste")
        self.assertNotContains(response, "Imagem externa privada")
        self.assertNotContains(response, "utilities-admin")
        self.assertNotContains(response, "test-utility-password")

    def test_image_description_update_and_public_response(self):
        self.client.force_login(self.admin)
        endpoint = reverse("cms-work-gallery-item", args=[self.work.pk, self.image.pk])
        response = self.client.post(endpoint, {"alt_text": "Detalhe da textura azul"}, content_type="application/json")
        self.assertEqual(response.status_code, 200)
        self.image.refresh_from_db()
        self.assertEqual(self.image.alt_text, "Detalhe da textura azul")
        self.assertEqual(self.client.post(endpoint, {"alt_text": "x" * 251}, content_type="application/json").status_code, 400)
        self.assertContains(self.client.get(reverse("portfolio-data")), "Detalhe da textura azul")
        self.assertContains(self.client.get(reverse("portfolio-data")), "Uma forma azul")

    def test_seo_allowlist_and_legacy_home_setting(self):
        self.assertTrue(is_valid_layout_setting("home_seo", {"title": "Novo título", "description": "Descrição"}))
        self.assertFalse(is_valid_layout_setting("home_seo", {"image_url": "javascript:alert(1)"}))
        self.assertEqual(normalize_layout_settings({})["home_seo"], {})
        schema = {"version": 1, "pages": [{"id": "home", "slug": "inicio", "title": "Início", "sections": [], "seo": {"title": "SEO", "image_url": "javascript:alert(1)"}}]}
        self.assertEqual(normalize_page_schema(schema)["pages"][0]["seo"], {"title": "SEO"})
