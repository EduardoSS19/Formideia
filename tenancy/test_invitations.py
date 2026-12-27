from django.contrib.auth import get_user_model
from django.core import mail
from django.core.management.base import CommandError
from django.test import Client, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from portfolio.models import ArtistProfile
from tenancy.models import ArtistAccount, ArtistInvitation, ArtistMembership


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend", DEFAULT_FROM_EMAIL="studio@example.test", STUDIO_PASSWORD_RESET_ORIGIN="https://studio.example.test")
class InvitationTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()
        cls.admin = User.objects.create_superuser("invite-admin","admin@example.test","test-password")
        cls.existing = User.objects.create_user("invite-existing","existing@example.test","test-password")
        cls.other = User.objects.create_user("invite-other","other@example.test","test-password")
        cls.account = ArtistAccount.objects.create(name="Conta",slug="invite-test")
        ArtistProfile.objects.create(account=cls.account,name="Site",bio="")
        cls.action = reverse("platform-invitation-action")
        cls.accept = reverse("studio-invite-accept")

    def issue(self,email,role="editor"):
        self.client.force_login(self.admin)
        response = self.client.post(self.action,{"operation":"invite","account_id":self.account.pk,"email":email,"role":role})
        self.assertEqual(response.status_code,302)
        return next(line for line in mail.outbox[-1].body.splitlines() if line.startswith("https://")).removeprefix("https://studio.example.test")

    def test_new_user_accepts_once_without_global_privileges(self):
        url = self.issue("new@example.test","owner")
        invitation = ArtistInvitation.objects.get(email="new@example.test")
        self.assertNotIn(invitation.token_hash,url)
        self.client.logout()
        self.assertRedirects(self.client.get(url),self.accept)
        self.assertFalse(ArtistMembership.objects.filter(account=self.account).exists())
        response = self.client.post(self.accept,{"username":"new-client","password1":"A-strong-client-Password-123!","password2":"A-strong-client-Password-123!"})
        self.assertEqual(response.status_code,302,response.content)
        user = get_user_model().objects.get(username="new-client")
        self.assertEqual(user.email,"new@example.test")
        self.assertFalse(user.is_staff)
        self.assertFalse(user.is_superuser)
        self.assertEqual(ArtistMembership.objects.get(account=self.account,user=user).role,"owner")
        self.client.get(url)
        self.assertContains(self.client.get(self.accept),"Convite indisponível")
        self.assertEqual(ArtistMembership.objects.filter(account=self.account).count(),1)

    def test_https_invitation_acceptance_with_csrf_enforced(self):
        url = self.issue("https-invite@example.test", "owner")
        client = Client(enforce_csrf_checks=True)
        token_response = client.get(url, secure=True)
        self.assertEqual(token_response.status_code, 302)
        self.assertEqual(token_response["Referrer-Policy"], "no-referrer")
        self.assertEqual(token_response["Location"], self.accept)
        page = client.get(self.accept, secure=True)
        self.assertEqual(page.status_code, 200)
        self.assertEqual(page["Referrer-Policy"], "same-origin")
        self.assertContains(page, '<meta name="referrer" content="same-origin">')
        fields = {
            "username": "https-invite-user",
            "password1": "Strong-invitation-Password-456!",
            "password2": "Strong-invitation-Password-456!",
        }
        # A token is necessary but not sufficient: unsafe cross-origin POSTs
        # and HTTPS POSTs without Origin/Referer must still be refused.
        self.assertEqual(client.post(self.accept, fields, secure=True).status_code, 403)
        fields["csrfmiddlewaretoken"] = client.cookies["csrftoken"].value
        self.assertEqual(client.post(self.accept, fields, secure=True,
            HTTP_ORIGIN="https://untrusted.example").status_code, 403)
        self.assertEqual(client.post(self.accept, fields, secure=True).status_code, 403)
        self.assertFalse(ArtistMembership.objects.filter(account=self.account).exists())
        response = client.post(self.accept, fields, secure=True,
            HTTP_REFERER="https://testserver" + self.accept)
        self.assertEqual(response.status_code, 302, response.content)
        self.assertTrue(ArtistMembership.objects.filter(account=self.account,
            user__email="https-invite@example.test", role="owner").exists())

    def test_existing_user_requires_matching_authenticated_account(self):
        url = self.issue(self.existing.email)
        self.client.force_login(self.other)
        self.client.get(url)
        self.client.post(self.accept)
        self.assertFalse(ArtistMembership.objects.filter(account=self.account).exists())
        self.client.logout()
        self.client.get(url)
        self.client.post(self.accept,{"username":"imposter","password1":"A-strong-client-Password-123!","password2":"A-strong-client-Password-123!"})
        self.assertFalse(get_user_model().objects.filter(username="imposter").exists())
        self.client.force_login(self.existing)
        self.client.get(url)
        self.assertEqual(self.client.post(self.accept).status_code,302)
        self.assertEqual(ArtistMembership.objects.get(account=self.account,user=self.existing).role,"editor")

    def test_resend_revokes_old_link_and_operator_can_revoke(self):
        old = self.issue("resend@example.test")
        new = self.issue("resend@example.test")
        self.assertNotEqual(old,new)
        self.client.logout()
        self.client.get(old)
        self.assertContains(self.client.get(self.accept),"Convite indisponível")
        self.client.force_login(self.admin)
        invitation = ArtistInvitation.objects.get(email="resend@example.test")
        self.client.post(self.action,{"operation":"revoke","invitation_id":invitation.pk})
        self.client.logout()
        self.client.get(new)
        self.assertContains(self.client.get(self.accept),"Convite indisponível")

    def test_provision_and_invite_without_existing_user(self):
        self.client.force_login(self.admin)
        response=self.client.post(self.action,{"operation":"new","name":"Novo cliente","slug":"new-invite","email":"brand-new@example.test"})
        self.assertEqual(response.status_code,302)
        account=ArtistAccount.objects.get(slug="new-invite")
        self.assertEqual(account.portfolios.count(),1)
        self.assertEqual(account.invitations.get().role,"owner")
        self.assertFalse(account.memberships.exists())
        self.assertEqual(account.portfolios.get().domains.get().status,"pending")
        self.assertEqual(len(mail.outbox),1)
        self.client.force_login(self.other)
        self.assertEqual(self.client.post(self.action,{"operation":"new","name":"Unauthorized","slug":"forbidden","email":"bad@example.test"}).status_code,403)
        self.assertFalse(ArtistAccount.objects.filter(slug="forbidden").exists())

    def test_invite_origin_accepts_enabled_platform_root_and_rejects_disabled(self):
        from tenancy.invitations import invite_origin
        for origin in ("https://formideia.com.br", "https://www.formideia.com.br"):
            with self.subTest(origin=origin):
                with override_settings(
                    PLATFORM_ROOT_DOMAIN="formideia.com.br",
                    PLATFORM_PUBLIC_HOST_ENABLED=True,
                    STUDIO_PASSWORD_RESET_ORIGIN=origin,
                ):
                    self.assertEqual(invite_origin(), origin)
                with override_settings(
                    PLATFORM_ROOT_DOMAIN="formideia.com.br",
                    PLATFORM_PUBLIC_HOST_ENABLED=False,
                    STUDIO_PASSWORD_RESET_ORIGIN=origin,
                ):
                    with self.assertRaises(CommandError) as raised:
                        invite_origin()
                    self.assertIn("PLATFORM_PUBLIC_HOST_ENABLED", str(raised.exception))
        with override_settings(
            PLATFORM_ROOT_DOMAIN="formideia.com.br",
            PLATFORM_PUBLIC_HOST_ENABLED=True,
            STUDIO_PASSWORD_RESET_ORIGIN="https://www.lulibecker.com.br",
        ):
            self.assertEqual(invite_origin(), "https://www.lulibecker.com.br")

    def test_invitation_uses_enabled_platform_root_and_skips_disabled(self):
        from django.core import mail
        mail.outbox.clear()
        self.client.force_login(self.admin)
        with override_settings(
            PLATFORM_ROOT_DOMAIN="formideia.com.br",
            PLATFORM_PUBLIC_HOST_ENABLED=False,
            STUDIO_PASSWORD_RESET_ORIGIN="https://formideia.com.br",
        ):
            response = self.client.post(
                self.action,
                {"operation": "invite", "account_id": self.account.pk,
                 "email": "disabled-link@example.test", "role": "editor"},
            )
        self.assertEqual(response.status_code, 302)
        self.assertEqual(len(mail.outbox), 0)
        self.assertFalse(ArtistInvitation.objects.filter(email="disabled-link@example.test").exists())
        with override_settings(
            PLATFORM_ROOT_DOMAIN="formideia.com.br",
            PLATFORM_PUBLIC_HOST_ENABLED=True,
            STUDIO_PASSWORD_RESET_ORIGIN="https://formideia.com.br",
        ):
            response = self.client.post(
                self.action,
                {"operation": "invite", "account_id": self.account.pk,
                 "email": "platform-link@example.test", "role": "editor"},
            )
        self.assertEqual(response.status_code, 302)
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn("https://formideia.com.br/conta/convite/", mail.outbox[0].body)
        self.assertTrue(ArtistInvitation.objects.filter(email="platform-link@example.test").exists())
