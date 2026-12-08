from unittest.mock import patch
from urllib.parse import urlsplit,parse_qs
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase,Client,override_settings
from django.urls import reverse
from .models import GoogleIdentity
from tenancy.models import ArtistMembership


@override_settings(STUDIO_GOOGLE_CLIENT_ID="test-client",STUDIO_GOOGLE_CLIENT_SECRET="test-secret",STUDIO_GOOGLE_ORIGIN="https://testserver")
class GoogleTests(TestCase):
    def setUp(self):
        cache.clear()
        self.start=reverse("studio-google-start")
        self.callback=reverse("studio-google-callback")
        self.User=get_user_model()

    def begin(self,**data):
        response=self.client.post(self.start,data,secure=True)
        self.assertEqual(response.status_code,302)
        query=parse_qs(urlsplit(response.url).query)
        self.assertIn("code_challenge",query)
        return query

    def finish(self,query,email="new@example.test",subject="google-id",verified=True):
        with patch("studio_identity.views.exchange",return_value={"nonce":query["nonce"][0],"sub":subject,"email":email,"email_verified":verified}) as exchange:
            response=self.client.get(self.callback,{"state":query["state"][0],"code":"test-code"},secure=True)
        exchange.assert_called_once()
        return response

    def test_signup_and_subsequent_login_no_implicit_membership(self):
        query=self.begin(next="https://evil.example")
        result=self.finish(query)
        self.assertEqual(result.url,"/painel/?workspace=sites")
        identity=GoogleIdentity.objects.get(subject="google-id")
        self.assertFalse(identity.user.has_usable_password())
        self.assertFalse(identity.user.is_staff)
        self.assertFalse(ArtistMembership.objects.filter(user=identity.user).exists())
        self.assertEqual(self.client.session["_auth_user_id"],str(identity.user.pk))
        self.client.logout()
        self.finish(self.begin())
        self.assertEqual(GoogleIdentity.objects.count(),1)
        self.assertEqual(self.client.session["_auth_user_id"],str(identity.user.pk))

    def test_existing_user_requires_explicit_link(self):
        user=self.User.objects.create_user("existing",email="new@example.test",password="secret-password")
        self.finish(self.begin())
        self.assertFalse(GoogleIdentity.objects.exists())
        self.assertNotIn("_auth_user_id",self.client.session)
        self.client.force_login(user)
        self.finish(self.begin(mode="connect",password="secret-password"))
        self.assertEqual(GoogleIdentity.objects.get().user_id,user.pk)

    def test_invalid_state_and_unverified_email(self):
        query=self.begin()
        with patch("studio_identity.views.exchange") as exchange:
            self.client.get(self.callback,{"state":"wrong","code":"test-code"},secure=True)
            self.client.get(self.callback,{"state":query["state"][0],"code":"test-code"},secure=True)
        exchange.assert_not_called()
        self.finish(self.begin(),verified=False)
        self.assertFalse(GoogleIdentity.objects.exists())

    def test_csrf_and_disabled(self):
        csrf=Client(enforce_csrf_checks=True)
        self.assertEqual(csrf.post(self.start,secure=True).status_code,403)
        with override_settings(STUDIO_GOOGLE_CLIENT_ID=""):
            self.assertNotContains(self.client.get(reverse("studio-login"),secure=True),"Continuar com Google")
            self.assertEqual(self.client.post(self.start,secure=True).url,reverse("studio-login"))
