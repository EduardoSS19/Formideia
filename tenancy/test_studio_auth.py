from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.urls import reverse

from tenancy.models import ArtistAccount


class StudioAuthenticationTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()
        cls.artist = User.objects.create_user(username="studio-login-artist", password="studio-safe-test-pw", is_staff=True)
        cls.manager = User.objects.create_superuser(username="studio-login-manager", password="studio-safe-test-pw", email="manager@example.com")
        ArtistAccount.objects.create(name="Conta de gestão de teste", slug="manager-test-account")

    def test_branded_login_and_safe_redirect(self):
        client = Client(enforce_csrf_checks=True)
        response = client.get(reverse("studio-login"), {"next": "/gestao/"})
        self.assertContains(response, "Bem-vindo de volta")
        self.assertContains(response, "csrfmiddlewaretoken")
        self.assertEqual(client.post(reverse("studio-login"), {"username": self.manager.username, "password": "studio-safe-test-pw"}).status_code, 403)
        response = client.post(reverse("studio-login"), {
            "username": self.manager.username, "password": "studio-safe-test-pw",
            "csrfmiddlewaretoken": client.cookies["csrftoken"].value, "next": "https://evil.example/",
        })
        self.assertRedirects(response, "/painel/", fetch_redirect_response=False)

    def test_manager_requires_platform_superuser_not_artist_staff(self):
        response = self.client.get(reverse("platform-manager"))
        self.assertEqual(response.status_code, 302)
        self.assertIn("/entrar/", response.url)
        self.client.force_login(self.artist)
        self.assertEqual(self.client.get(reverse("platform-manager")).status_code, 403)
        self.client.force_login(self.manager)
        response = self.client.get(reverse("platform-manager"))
        self.assertContains(response, "Conta de gestão de teste")
        self.assertContains(response, "Visão geral")
        self.assertIn("no-store", response.headers["Cache-Control"])

    def test_logout_requires_post(self):
        self.client.force_login(self.manager)
        self.assertEqual(self.client.get(reverse("studio-logout")).status_code, 405)
        self.assertRedirects(self.client.post(reverse("studio-logout")), "/studio/", fetch_redirect_response=False)
        self.assertEqual(self.client.get(reverse("platform-manager")).status_code, 302)


    def test_account_and_password_change(self):
        self.assertEqual(self.client.get(reverse("studio-account")).status_code, 302)
        self.client.force_login(self.manager)
        self.assertContains(self.client.get(reverse("studio-account")), self.manager.email)
        response = self.client.post(reverse("studio-password-change"), {
            "old_password": "studio-safe-test-pw",
            "new_password1": "New-safe-password-927!",
            "new_password2": "New-safe-password-927!",
        })
        self.assertRedirects(response, reverse("studio-password-changed"))
        self.manager.refresh_from_db()
        self.assertTrue(self.manager.check_password("New-safe-password-927!"))
        self.assertEqual(self.client.get(reverse("studio-account")).status_code, 200)

    def test_recovery_uses_configured_origin_and_single_use_token(self):
        import re
        from django.core import mail
        from django.core.cache import cache
        from django.test import override_settings
        from urllib.parse import urlsplit
        cache.clear()
        with override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
                               DEFAULT_FROM_EMAIL="studio@example.com",
                               STUDIO_PASSWORD_RESET_ORIGIN="https://www.lulibecker.com.br"):
            response = self.client.post(reverse("studio-reset"), {"email": self.manager.email})
            self.assertRedirects(response, reverse("studio-reset-done"))
            self.assertEqual(len(mail.outbox), 1)
            self.assertIn("https://www.lulibecker.com.br/conta/redefinir/", mail.outbox[0].body)
            url = re.search(r"https://\S+", mail.outbox[0].body).group(0)
            path = urlsplit(url).path
            response = self.client.get(path)
            self.assertEqual(response.status_code, 302)
            self.assertContains(self.client.get(response.url), "Crie uma nova senha")
            result = self.client.post(response.url, {"new_password1": "New-reset-password-716!", "new_password2": "New-reset-password-716!"})
            self.assertRedirects(result, reverse("studio-reset-complete"))
            self.manager.refresh_from_db()
            self.assertTrue(self.manager.check_password("New-reset-password-716!"))
            self.assertContains(self.client.get(path), "Link indisponível")
            self.assertRedirects(self.client.post(reverse("studio-reset"), {"email": self.manager.email}), reverse("studio-reset-done"))
            self.assertRedirects(self.client.post(reverse("studio-reset"), {"email": "unknown@example.com"}), reverse("studio-reset-done"))
            self.assertEqual(len(mail.outbox), 1)
        cache.clear()

    def test_recovery_uses_enabled_platform_root_and_skips_disabled(self):
        from django.core import mail
        from django.core.cache import cache
        from django.test import override_settings
        cache.clear()
        mail.outbox.clear()
        with override_settings(
            EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
            DEFAULT_FROM_EMAIL="studio@example.com",
            PLATFORM_ROOT_DOMAIN="formideia.com.br",
            PLATFORM_PUBLIC_HOST_ENABLED=False,
            STUDIO_PASSWORD_RESET_ORIGIN="https://formideia.com.br",
        ):
            for email in (self.manager.email, "unknown@example.com"):
                response = self.client.post(reverse("studio-reset"), {"email": email})
                self.assertRedirects(response, reverse("studio-reset-done"))
            self.assertEqual(len(mail.outbox), 0)
        cache.clear()
        with override_settings(
            EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
            DEFAULT_FROM_EMAIL="studio@example.com",
            PLATFORM_ROOT_DOMAIN="formideia.com.br",
            PLATFORM_PUBLIC_HOST_ENABLED=True,
            STUDIO_PASSWORD_RESET_ORIGIN="https://formideia.com.br",
        ):
            for email in (self.manager.email, "unknown@example.com"):
                response = self.client.post(reverse("studio-reset"), {"email": email})
                self.assertRedirects(response, reverse("studio-reset-done"))
            self.assertEqual(len(mail.outbox), 1)
            self.assertIn("https://formideia.com.br/conta/redefinir/", mail.outbox[0].body)
        cache.clear()
