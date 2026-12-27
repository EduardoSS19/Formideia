from pathlib import Path
from tempfile import TemporaryDirectory

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.urls import reverse

from portfolio.models import ArtistProfile
from studio_forms.models import FormTemplate
from tenancy.models import ArtistAccount, ArtistMembership


@override_settings(
    PLATFORM_ROOT_DOMAIN="platform.example.test",
    PLATFORM_PUBLIC_HOST_ENABLED=True,
    PLATFORM_NAME="Formideia",
    TENANT_PUBLIC_ROUTING=False,
    ALLOWED_HOSTS=[".platform.example.test", "www.lulibecker.com.br"],
    DEBUG=False,
    SECURE_SSL_REDIRECT=False,
)
class PlatformPublicHostTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.legacy = ArtistProfile.objects.order_by("pk").first()
        if cls.legacy is None:
            cls.legacy = ArtistProfile.objects.create(name="Luli Becker", bio="")
        cls.legacy.name = "Luli Becker"
        cls.legacy.show_in_partners = True
        cls.legacy.save(update_fields=["name", "show_in_partners"])
        cls.account = ArtistAccount.objects.create(name="Conta cliente", slug="cliente-platform")
        cls.site = ArtistProfile.objects.create(
            account=cls.account, name="Site cliente", bio="", show_in_partners=False
        )
        cls.owner = get_user_model().objects.create_user(
            username="tenant-owner", password="tenant-safe-password"
        )
        cls.outsider = get_user_model().objects.create_user(
            username="tenant-outsider", password="tenant-safe-password"
        )
        cls.staff = get_user_model().objects.create_superuser(
            username="platform-staff", email="staff@example.test", password="tenant-safe-password"
        )
        ArtistMembership.objects.create(
            account=cls.account, user=cls.owner, role=ArtistMembership.Role.OWNER
        )
        cls.form = FormTemplate.objects.create(
            portfolio=cls.site, title="Contato", is_published=True, fields=[]
        )

    def setUp(self):
        super().setUp()
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        dist = Path(directory.name)
        (dist / "index.html").write_text(
            "<html><head><title>Portfólio</title></head><body></body></html>",
            encoding="utf-8",
        )
        override = override_settings(FRONTEND_DIST=dist)
        override.enable()
        self.addCleanup(override.disable)

    def test_home_redirects_to_independent_public_studio(self):
        host = "platform.example.test"
        response = self.client.get("/", HTTP_HOST=host)
        self.assertRedirects(response, "/studio/", fetch_redirect_response=False)
        response = self.client.get("/studio/", HTTP_HOST=host)
        self.assertContains(response, "<title>Formideia</title>", html=True)
        self.assertNotContains(response, "Luli Becker")
        self.assertEqual(response["X-Frame-Options"], "SAMEORIGIN")

    def test_www_uses_same_boundary(self):
        response = self.client.get("/studio/", HTTP_HOST="www.platform.example.test")
        self.assertContains(response, "<title>Formideia</title>", html=True)
        self.assertEqual(self.client.get("/entrar/", HTTP_HOST="www.platform.example.test").status_code, 200)

    def test_platform_root_serves_private_studio_routes(self):
        host = "platform.example.test"
        for url in ("/entrar/", "/conta/recuperar/"):
            with self.subTest(url=url):
                response = self.client.get(url, HTTP_HOST=host)
                self.assertEqual(response.status_code, 200)
        response = self.client.get("/painel/", HTTP_HOST=host)
        self.assertRedirects(response, "/painel/?workspace=sites", fetch_redirect_response=False)
        self.assertEqual(
            self.client.get("/painel/?workspace=sites", HTTP_HOST=host).status_code, 200
        )
        for url in ("/admin/", "/gestao/", "/conta/"):
            with self.subTest(url=url):
                self.assertEqual(self.client.get(url, HTTP_HOST=host).status_code, 302)
        for url in ("/api/cms/sites/", "/api/studio/manage/templates/"):
            with self.subTest(url=url):
                response = self.client.get(url, HTTP_HOST=host)
                self.assertEqual(response.status_code, 401)
        self.assertEqual(
            self.client.get("/api/cms/sites/", HTTP_HOST=host).json(),
            {"error": "authentication_required"},
        )

    def test_platform_panel_works_for_member(self):
        host = "platform.example.test"
        self.client.force_login(self.owner)
        response = self.client.get("/api/cms/sites/", HTTP_HOST=host)
        self.assertEqual(response.status_code, 200)
        self.assertEqual([site["id"] for site in response.json()["sites"]], [self.site.pk])
        response = self.client.get("/painel/", HTTP_HOST=host)
        self.assertRedirects(response, "/painel/?workspace=sites", fetch_redirect_response=False)
        response = self.client.get("/painel/?workspace=sites", HTTP_HOST=host)
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "<title>Formideia</title>", html=True)
        self.assertEqual(response["X-Robots-Tag"], "noindex, nofollow")
        self.assertIn("no-store", response["Cache-Control"])

    def test_platform_root_keeps_legacy_cms_and_public_data_out_even_for_staff(self):
        host = "platform.example.test"
        for url in ("/api/portfolio/", "/api/contact/", "/obra-legada", "/sobre", "/projetos",
                    "/api/cms/overview/", "/api/cms/works/", "/api/cms/layout/"):
            with self.subTest(url=url):
                self.assertEqual(self.client.get(url, HTTP_HOST=host).status_code, 404)
        self.assertEqual(
            self.client.post("/api/contact/", "{}", content_type="application/json",
                             HTTP_HOST=host).status_code,
            404,
        )
        self.client.force_login(self.staff)
        for url in ("/api/cms/overview/", "/api/cms/works/", "/api/cms/layout/"):
            with self.subTest(staff_url=url):
                self.assertEqual(self.client.get(url, HTTP_HOST=host).status_code, 404)
        self.assertEqual(
            self.client.get("/api/cms/sites/", HTTP_HOST=host).json()["canUseLegacy"], False
        )
        self.assertEqual(
            self.client.get(
                reverse("tenant-overview", kwargs={"site_id": self.site.pk}),
                HTTP_HOST=host,
            ).status_code,
            404,
        )
        self.client.force_login(self.owner)
        self.assertEqual(
            self.client.get(
                reverse("tenant-overview", kwargs={"site_id": self.site.pk}),
                HTTP_HOST=host,
            ).status_code,
            200,
        )

    def test_public_form_is_available_on_platform_root(self):
        url = reverse("public-form", kwargs={"public_id": self.form.public_id})
        for host in ("platform.example.test", "www.platform.example.test"):
            with self.subTest(host=host):
                response = self.client.get(url, HTTP_HOST=host)
                self.assertEqual(response.status_code, 200)

    def test_platform_never_exposes_legacy_partner(self):
        response = self.client.get("/api/studio/partners/", HTTP_HOST="platform.example.test")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"results": []})
        with override_settings(LEGACY_PORTFOLIO_ID=self.legacy.pk):
            legacy = self.client.get("/api/studio/partners/", HTTP_HOST="www.lulibecker.com.br")
        self.assertEqual([item["name"] for item in legacy.json()["results"]], ["Luli Becker"])

    def test_catalog_and_health_are_public(self):
        for url in ("/api/studio/templates/", "/api/studio/partners/", "/api/health/"):
            with self.subTest(url=url):
                self.assertEqual(self.client.get(url, HTTP_HOST="platform.example.test").status_code, 200)
        self.assertEqual(self.client.get("/api/studio/partners/", HTTP_HOST="platform.example.test").json(), {"results": []})

    def test_demo_is_noindex_and_private_tokens_do_not_enter_shell(self):
        host = "platform.example.test"
        response = self.client.get("/?layout_preview=1&studio_demo=example", HTTP_HOST=host)
        self.assertContains(response, "<title>Formideia</title>", html=True)
        self.assertEqual(response["X-Robots-Tag"], "noindex, nofollow")
        for parameter in ("preview_token", "category_preview_token"):
            response = self.client.get(
                "/?layout_preview=1&studio_demo=example&" + parameter + "=123",
                HTTP_HOST=host,
            )
            self.assertRedirects(response, "/studio/", fetch_redirect_response=False)
        response = self.client.get(
            "/?layout_preview=1&studio_demo=example&tenant_preview=123", HTTP_HOST=host
        )
        self.assertEqual(response.status_code, 404)
        response = self.client.get("/?tenant_preview=" + str(self.site.pk), HTTP_HOST=host)
        self.assertEqual(response.status_code, 404)

    def test_member_can_open_private_preview_on_platform_root(self):
        host = "platform.example.test"
        url = "/?layout_preview=1&layout_preview_live=1&tenant_preview=" + str(self.site.pk)
        self.assertEqual(self.client.get(url, HTTP_HOST=host).status_code, 404)
        self.client.force_login(self.outsider)
        self.assertEqual(self.client.get(url, HTTP_HOST=host).status_code, 404)
        self.client.force_login(self.owner)
        response = self.client.get(url, HTTP_HOST=host)
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "<title>Formideia</title>", html=True)
        self.assertEqual(response["X-Robots-Tag"], "noindex, nofollow")
        self.assertIn("no-store", response["Cache-Control"])
        preview = reverse("tenant-preview", kwargs={"site_id": self.site.pk})
        self.assertEqual(self.client.get(preview, HTTP_HOST=host).status_code, 200)

    def test_reserved_and_unconfigured_subdomains_do_not_fall_back(self):
        for enabled in (False, True):
            with override_settings(TENANT_PUBLIC_ROUTING=enabled):
                for label in ("app", "staging", "gestao", "api", "unknown", "nested.app"):
                    with self.subTest(label=label, tenant_routing=enabled):
                        response = self.client.get("/", HTTP_HOST=label + ".platform.example.test")
                        self.assertEqual(response.status_code, 404)

    def test_legacy_domain_keeps_existing_urlconf_and_legacy_cms(self):
        with override_settings(LEGACY_PORTFOLIO_ID=self.legacy.pk):
            response = self.client.get("/api/portfolio/", HTTP_HOST="www.lulibecker.com.br")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["sobre"]["nome"], "Luli Becker")
        self.client.force_login(self.staff)
        self.assertEqual(
            self.client.get("/api/cms/overview/", HTTP_HOST="www.lulibecker.com.br").status_code,
            200,
        )

    @override_settings(PLATFORM_PUBLIC_HOST_ENABLED=False)
    def test_feature_disabled_preserves_current_routing(self):
        response = self.client.get("/api/portfolio/", HTTP_HOST="www.lulibecker.com.br")
        self.assertEqual(response.status_code, 200)
        for url in ("/studio/", "/entrar/", "/painel/"):
            with self.subTest(url=url):
                self.assertEqual(
                    self.client.get(url, HTTP_HOST="platform.example.test").status_code, 404
                )
        self.assertEqual(
            self.client.get("/api/health/", HTTP_HOST="platform.example.test").status_code, 200
        )

    @override_settings(TENANT_PUBLIC_ROUTING=True)
    def test_public_platform_works_with_tenant_routing_enabled(self):
        response = self.client.get("/studio/", HTTP_HOST="platform.example.test")
        self.assertContains(response, "<title>Formideia</title>", html=True)
        self.assertEqual(self.client.get("/entrar/", HTTP_HOST="platform.example.test").status_code, 200)
        response = self.client.get("/painel/", HTTP_HOST="platform.example.test")
        self.assertRedirects(response, "/painel/?workspace=sites", fetch_redirect_response=False)
        self.assertEqual(
            self.client.get("/api/cms/sites/", HTTP_HOST="platform.example.test").status_code, 401
        )
