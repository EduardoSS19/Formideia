from pathlib import Path
from tempfile import TemporaryDirectory

from django.test import TestCase, override_settings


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

    def test_platform_never_serves_legacy_or_private_routes(self):
        for url in ("/painel/", "/admin/", "/gestao/", "/conta/", "/entrar/",
                    "/api/portfolio/", "/api/contact/", "/api/cms/sites/",
                    "/api/studio/manage/templates/", "/obra-legada"):
            with self.subTest(url=url):
                self.assertEqual(self.client.get(url, HTTP_HOST="platform.example.test").status_code, 404)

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
        for parameter in ("tenant_preview", "preview_token", "category_preview_token"):
            response = self.client.get(
                "/?layout_preview=1&studio_demo=example&" + parameter + "=123",
                HTTP_HOST=host,
            )
            self.assertRedirects(response, "/studio/", fetch_redirect_response=False)

    def test_reserved_and_unconfigured_subdomains_do_not_fall_back(self):
        for enabled in (False, True):
            with override_settings(TENANT_PUBLIC_ROUTING=enabled):
                for label in ("app", "staging", "gestao", "api", "unknown", "nested.app"):
                    with self.subTest(label=label, tenant_routing=enabled):
                        response = self.client.get("/", HTTP_HOST=label + ".platform.example.test")
                        self.assertEqual(response.status_code, 404)

    def test_legacy_domain_keeps_existing_urlconf(self):
        response = self.client.get("/api/portfolio/", HTTP_HOST="www.lulibecker.com.br")
        self.assertEqual(response.status_code, 200)

    @override_settings(PLATFORM_PUBLIC_HOST_ENABLED=False)
    def test_feature_disabled_preserves_current_routing(self):
        response = self.client.get("/api/portfolio/", HTTP_HOST="www.lulibecker.com.br")
        self.assertEqual(response.status_code, 200)

    @override_settings(TENANT_PUBLIC_ROUTING=True)
    def test_public_platform_works_with_tenant_routing_enabled(self):
        response = self.client.get("/studio/", HTTP_HOST="platform.example.test")
        self.assertContains(response, "<title>Formideia</title>", html=True)
