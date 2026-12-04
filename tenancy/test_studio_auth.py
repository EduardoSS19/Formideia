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
