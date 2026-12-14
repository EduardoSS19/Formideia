from datetime import timedelta
from smtplib import SMTPDataError
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core import mail
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from portfolio.models import ArtistProfile
from tenancy.models import ArtistAccount, ArtistMembership
from .models import Proposal, ProposalDelivery


class ProposalTests(TestCase):
    def test_totals_and_permissions(self):
        user = get_user_model().objects.create_user(username="proposal-owner")
        viewer = get_user_model().objects.create_user(username="proposal-viewer")
        a = ArtistAccount.objects.create(name="A", slug="proposal-a")
        b = ArtistAccount.objects.create(name="B", slug="proposal-b")
        sa = ArtistProfile.objects.create(account=a, name="A")
        sb = ArtistProfile.objects.create(account=b, name="B")
        ArtistMembership.objects.create(account=a, user=user, role="owner")
        ArtistMembership.objects.create(account=b, user=user, role="owner")
        ArtistMembership.objects.create(account=a, user=viewer, role="viewer")
        url = reverse("tenant-proposals", kwargs={"site_id": sa.pk})
        other = reverse("tenant-proposals", kwargs={"site_id": sb.pk})
        data = {"title":"Proposta", "recipient":"Cliente", "status":"draft", "validUntil":None, "items":[{"description":"Serviço", "quantity":3, "unitCents":1999}], "discountCents":100, "notes":""}
        self.assertEqual(self.client.post(url, data, content_type="application/json").status_code, 401)
        self.client.force_login(user)
        response = self.client.post(url, data, content_type="application/json")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["subtotalCents"], 5997)
        self.assertEqual(response.json()["totalCents"], 5897)
        pk = response.json()["id"]
        detail = reverse("tenant-proposal-detail", kwargs={"site_id": sa.pk, "proposal_id": pk})
        wrong = reverse("tenant-proposal-detail", kwargs={"site_id": sb.pk, "proposal_id": pk})
        self.assertEqual(self.client.delete(wrong).status_code, 404)
        self.assertEqual(self.client.get(other).json()["results"], [])
        for invalid in (dict(data, discountCents=6000), dict(data, totalCents=1), dict(data, items=[{"description":"x","quantity":True,"unitCents":1}])):
            self.assertEqual(self.client.post(url, invalid, content_type="application/json").status_code, 400)
        self.assertEqual(self.client.put(detail, dict(data, status="sent"), content_type="application/json").json()["status"], "sent")
        self.client.force_login(viewer)
        self.assertEqual(self.client.delete(detail).status_code, 403)
        self.assertEqual(self.client.get(other).status_code, 404)
        self.client.force_login(user)
        self.assertEqual(self.client.delete(detail).status_code, 200)

class ProposalDeliveryTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(username="proposal-sender")
        self.viewer = get_user_model().objects.create_user(username="proposal-reader")
        self.account = ArtistAccount.objects.create(name="Envio", slug="proposal-send")
        self.other = ArtistAccount.objects.create(name="Outra", slug="proposal-send-other")
        self.site = ArtistProfile.objects.create(account=self.account, name="Atelie Envio")
        self.foreign_site = ArtistProfile.objects.create(account=self.other, name="Atelie Outro")
        ArtistMembership.objects.create(account=self.account, user=self.user, role="owner")
        ArtistMembership.objects.create(account=self.account, user=self.viewer, role="viewer")
        ArtistMembership.objects.create(account=self.other, user=self.user, role="owner")
        self.proposal = Proposal.objects.create(
            portfolio=self.site,
            title="Identidade visual",
            recipient="Marina",
            status="draft",
            valid_until=None,
            items=[{"description": "Logotipo e manual", "quantity": 2, "unitCents": 50000}],
            discount_cents=5000,
            notes="Inclui duas rodadas de ajuste.",
        )
        self.url = reverse("tenant-proposal-send", kwargs={"site_id": self.site.pk, "proposal_id": self.proposal.pk})
        self.payload = {"recipient": "cliente@example.test", "idempotencyKey": "send-key-0001"}

    @override_settings(STUDIO_PROPOSALS_EMAIL_ENABLED=False)
    def test_email_disabled_is_safe_and_records_nothing(self):
        self.client.force_login(self.user)
        response = self.client.post(self.url, self.payload, content_type="application/json")
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["error"], "email_disabled")
        self.assertFalse(ProposalDelivery.objects.exists())
        self.assertEqual(len(mail.outbox), 0)
        listing = self.client.get(reverse("tenant-proposals", kwargs={"site_id": self.site.pk}))
        self.assertFalse(listing.json()["emailEnabled"])

    def test_send_validates_payload_permissions_and_scope(self):
        self.client.force_login(self.user)
        for invalid in (
            dict(self.payload, recipient="nao-e-email"),
            dict(self.payload, idempotencyKey="short"),
            dict(self.payload, idempotencyKey="chave com espaço"),
            dict(self.payload, extra=True),
            {"recipient": "cliente@example.test"},
        ):
            self.assertEqual(self.client.post(self.url, invalid, content_type="application/json").status_code, 400)
        self.assertEqual(self.client.post(self.url, self.payload).status_code, 400)
        self.client.force_login(self.viewer)
        self.assertEqual(self.client.post(self.url, self.payload, content_type="application/json").status_code, 403)
        self.client.force_login(self.user)
        cross = reverse("tenant-proposal-send", kwargs={"site_id": self.foreign_site.pk, "proposal_id": self.proposal.pk})
        self.assertEqual(self.client.post(cross, self.payload, content_type="application/json").status_code, 404)
        self.assertFalse(ProposalDelivery.objects.exists())

    @override_settings(STUDIO_PROPOSALS_EMAIL_ENABLED=True, EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
    def test_send_records_history_updates_status_and_never_duplicates(self):
        self.client.force_login(self.user)
        response = self.client.post(self.url, self.payload, content_type="application/json")
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["delivery"]["status"], "sent")
        self.assertEqual(body["delivery"]["recipient"], "cliente@example.test")
        self.assertEqual(body["proposal"]["status"], "sent")
        self.assertEqual(len(body["proposal"]["deliveries"]), 1)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ["cliente@example.test"])
        self.assertIn("Identidade visual", mail.outbox[0].subject)
        self.assertIn("R$ 1.000,00", mail.outbox[0].body)
        self.assertIn("Desconto: R$ 50,00", mail.outbox[0].body)
        self.assertEqual(ProposalDelivery.objects.get().status, "sent")

        again = self.client.post(self.url, self.payload, content_type="application/json")
        self.assertEqual(again.status_code, 200)
        self.assertTrue(again.json()["duplicate"])
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(ProposalDelivery.objects.count(), 1)

        second = self.client.post(self.url, dict(self.payload, recipient="outro@example.test", idempotencyKey="send-key-0002"), content_type="application/json")
        self.assertEqual(second.status_code, 200)
        self.assertEqual(len(mail.outbox), 2)
        self.assertEqual(ProposalDelivery.objects.count(), 2)
        listing = self.client.get(reverse("tenant-proposals", kwargs={"site_id": self.site.pk})).json()
        self.assertTrue(listing["emailEnabled"])
        self.assertEqual(len(listing["results"][0]["deliveries"]), 2)

    @override_settings(STUDIO_PROPOSALS_EMAIL_ENABLED=True, EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
    def test_failure_is_recorded_and_retry_reuses_the_same_history_entry(self):
        self.client.force_login(self.user)
        with patch("studio_proposals.views.EmailMultiAlternatives.send", side_effect=SMTPDataError(451, b"provider details")):
            failed = self.client.post(self.url, self.payload, content_type="application/json")
        self.assertEqual(failed.status_code, 502)
        self.assertEqual(failed.json()["delivery"]["status"], "failed")
        self.assertIn("não aceitou", failed.json()["delivery"]["error"])
        self.assertNotIn("provider details", failed.content.decode())
        self.assertEqual(len(mail.outbox), 0)
        self.assertEqual(ProposalDelivery.objects.count(), 1)
        self.assertEqual(Proposal.objects.get(pk=self.proposal.pk).status, "draft")

        retried = self.client.post(self.url, self.payload, content_type="application/json")
        self.assertEqual(retried.status_code, 200)
        self.assertEqual(retried.json()["delivery"]["status"], "sent")
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(ProposalDelivery.objects.count(), 1)
        self.assertEqual(Proposal.objects.get(pk=self.proposal.pk).status, "sent")

        duplicate = self.client.post(self.url, self.payload, content_type="application/json")
        self.assertTrue(duplicate.json()["duplicate"])
        self.assertEqual(len(mail.outbox), 1)

    @override_settings(STUDIO_PROPOSALS_EMAIL_ENABLED=True)
    def test_unknown_outcome_blocks_retry_even_with_another_key(self):
        self.client.force_login(self.user)
        with patch("studio_proposals.views.EmailMultiAlternatives.send", side_effect=OSError("provider details")) as send:
            response = self.client.post(self.url, self.payload, content_type="application/json")
            self.assertEqual(response.status_code, 502)
            self.assertEqual(response.json()["delivery"]["status"], "uncertain")
            self.assertNotIn("provider details", response.content.decode())
            for payload in (self.payload, dict(self.payload, idempotencyKey="send-key-other", recipient="CLIENTE@example.test")):
                response = self.client.post(self.url, payload, content_type="application/json")
                self.assertEqual(response.status_code, 409)
                self.assertEqual(response.json()["error"], "delivery_uncertain")
            send.assert_called_once()
        self.assertEqual(ProposalDelivery.objects.count(), 1)

    @override_settings(STUDIO_PROPOSALS_EMAIL_ENABLED=True)
    def test_in_progress_and_abandoned_deliveries_cannot_start_another_send(self):
        self.client.force_login(self.user)
        delivery = ProposalDelivery.objects.create(
            proposal=self.proposal, recipient=self.payload["recipient"], idempotency_key=self.payload["idempotencyKey"],
        )
        payload = dict(self.payload, idempotencyKey="send-key-other")
        with patch("studio_proposals.views.EmailMultiAlternatives.send") as send:
            pending = self.client.post(self.url, payload, content_type="application/json")
            self.assertEqual(pending.json()["error"], "delivery_in_progress")
            ProposalDelivery.objects.filter(pk=delivery.pk).update(updated_at=timezone.now() - timedelta(minutes=3))
            abandoned = self.client.post(self.url, payload, content_type="application/json")
            self.assertEqual(abandoned.status_code, 409)
            self.assertEqual(abandoned.json()["error"], "delivery_uncertain")
            changed = self.client.post(self.url, dict(self.payload, recipient="outro@example.test"), content_type="application/json")
            self.assertEqual(changed.json()["error"], "delivery_recipient_changed")
            send.assert_not_called()

    @override_settings(STUDIO_PROPOSALS_EMAIL_ENABLED=True, EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
    def test_send_keeps_a_manual_accepted_status(self):
        Proposal.objects.filter(pk=self.proposal.pk).update(status="accepted")
        self.client.force_login(self.user)
        response = self.client.post(self.url, self.payload, content_type="application/json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["proposal"]["status"], "accepted")

    def test_list_filters_by_status_and_search_within_the_site(self):
        Proposal.objects.create(portfolio=self.site, title="Ensaio editorial", recipient="Clara", status="accepted", items=[{"description": "Ensaio", "quantity": 1, "unitCents": 1000}])
        Proposal.objects.create(portfolio=self.site, title="Consultoria", recipient="Marina", status="declined", items=[{"description": "Consultoria", "quantity": 1, "unitCents": 1000}])
        Proposal.objects.create(portfolio=self.foreign_site, title="Ensaio de outro site", recipient="Clara", status="accepted", items=[{"description": "Ensaio", "quantity": 1, "unitCents": 1000}])
        self.client.force_login(self.user)
        url = reverse("tenant-proposals", kwargs={"site_id": self.site.pk})
        accepted = self.client.get(url, {"status": "accepted"}).json()
        self.assertEqual([item["title"] for item in accepted["results"]], ["Ensaio editorial"])
        searched = self.client.get(url, {"q": "marina"}).json()
        self.assertEqual({item["title"] for item in searched["results"]}, {"Identidade visual", "Consultoria"})
        declined = self.client.get(url, {"status": "declined", "q": "consultoria"}).json()
        self.assertEqual([item["title"] for item in declined["results"]], ["Consultoria"])
        self.assertEqual(self.client.get(url, {"status": "unknown"}).status_code, 400)
