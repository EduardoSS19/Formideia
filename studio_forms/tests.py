from django.contrib.auth import get_user_model
from django.core import mail
from django.core.cache import cache
from django.test import Client, TestCase, override_settings
from django.urls import reverse

from portfolio.models import ArtistProfile
from tenancy.models import ArtistAccount, ArtistDomain, ArtistMembership
from .models import FormSubmission, FormTemplate

LOCAL_CACHE = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}


def make_site(slug):
    account = ArtistAccount.objects.create(name=slug, slug=slug)
    return account, ArtistProfile.objects.create(account=account, name=slug)


class FormTemplateTests(TestCase):
    def test_schema_crud_and_isolation(self):
        user = get_user_model().objects.create_user(username="form-owner", email="owner@example.test")
        viewer = get_user_model().objects.create_user(username="form-viewer")
        a, sa = make_site("forms-a")
        b, sb = make_site("forms-b")
        ArtistMembership.objects.create(account=a, user=user, role="owner")
        ArtistMembership.objects.create(account=b, user=user, role="owner")
        ArtistMembership.objects.create(account=a, user=viewer, role="viewer")
        url = reverse("tenant-forms", kwargs={"site_id": sa.pk})
        other = reverse("tenant-forms", kwargs={"site_id": sb.pk})
        field = dict(key="f_name", label="Nome", kind="text", required=True, options=[])
        choice = dict(key="f_type", label="Tipo", kind="select", required=False, options=["A", "B"])
        data = dict(title="Briefing", introduction="", fields=[field, choice])
        self.assertEqual(self.client.get(url).status_code, 401)
        self.client.force_login(user)
        response = self.client.post(url, data, content_type="application/json")
        self.assertEqual(response.status_code, 201)
        pk = response.json()["id"]
        self.assertFalse(response.json()["isPublished"])
        self.assertTrue(response.json()["publicId"])
        detail = reverse("tenant-form-detail", kwargs={"site_id": sa.pk, "form_id": pk})
        wrong = reverse("tenant-form-detail", kwargs={"site_id": sb.pk, "form_id": pk})
        self.assertEqual(self.client.delete(wrong).status_code, 404)
        for fields in ([field, field], [dict(field, kind="html")], [dict(choice, options=["A", "A"])], [dict(field, required=1)]):
            self.assertEqual(self.client.post(url, dict(data, fields=fields), content_type="application/json").status_code, 400)
        self.assertEqual(self.client.put(detail, dict(data, fields=[choice, field]), content_type="application/json").json()["fields"], [choice, field])
        self.assertEqual(self.client.get(other).json()["results"], [])
        self.client.force_login(viewer)
        self.assertEqual(self.client.delete(detail).status_code, 403)
        self.client.force_login(user)
        self.assertEqual(self.client.delete(detail).status_code, 200)

    def test_recipients_must_belong_to_verified_destinations(self):
        user = get_user_model().objects.create_user(username="form-recipient", email="owner@verified.test")
        a, sa = make_site("forms-recipient-a")
        b, sb = make_site("forms-recipient-b")
        ArtistMembership.objects.create(account=a, user=user, role="owner")
        ArtistDomain.objects.create(portfolio=sb, custom_domain="other-tenant.test", is_verified=True, status=ArtistDomain.Status.ACTIVE)
        ArtistDomain.objects.create(portfolio=sa, custom_domain="artist-domain.test", is_verified=True, status=ArtistDomain.Status.ACTIVE)
        self.client.force_login(user)
        url = reverse("tenant-forms", kwargs={"site_id": sa.pk})
        payload = dict(
            title="Pedido",
            introduction="",
            fields=[dict(key="f_name", label="Nome", kind="text", required=True, options=[])],
        )
        for recipients in (["someone@other-tenant.test"], ["not-an-email"], ["a@artist-domain.test", "b@artist-domain.test", "c@artist-domain.test", "d@artist-domain.test"]):
            self.assertEqual(self.client.post(url, dict(payload, recipients=recipients), content_type="application/json").status_code, 400)
        created = self.client.post(url, dict(payload, recipients=["Owner@Verified.Test", "studio@artist-domain.test"]), content_type="application/json")
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.json()["recipients"], ["owner@verified.test", "studio@artist-domain.test"])
        self.assertFalse(FormTemplate.objects.get(pk=created.json()["id"]).is_published)

    def test_submissions_inbox_is_scoped_to_the_form_site(self):
        user = get_user_model().objects.create_user(username="form-inbox")
        a, sa = make_site("forms-inbox-a")
        b, sb = make_site("forms-inbox-b")
        ArtistMembership.objects.create(account=a, user=user, role="owner")
        form_a = FormTemplate.objects.create(portfolio=sa, title="A", fields=[dict(key="f_name", label="Nome", kind="text", required=False, options=[])])
        form_b = FormTemplate.objects.create(portfolio=sb, title="B", fields=[dict(key="f_name", label="Nome", kind="text", required=False, options=[])])
        FormSubmission.objects.create(form=form_a, payload=[dict(key="f_name", label="Nome", kind="text", value="Ana")])
        FormSubmission.objects.create(form=form_b, payload=[dict(key="f_name", label="Nome", kind="text", value="Bia")])
        self.client.force_login(user)
        url = reverse("tenant-form-submissions", kwargs={"site_id": sa.pk, "form_id": form_a.pk})
        response = self.client.get(url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["total"], 1)
        self.assertEqual(response.json()["results"][0]["fields"][0]["value"], "Ana")
        wrong = reverse("tenant-form-submissions", kwargs={"site_id": sb.pk, "form_id": form_a.pk})
        self.assertEqual(self.client.get(wrong).status_code, 404)


@override_settings(CACHES=LOCAL_CACHE, STUDIO_FORMS_EMAIL_ENABLED=False)
class PublicFormTests(TestCase):
    def setUp(self):
        cache.clear()
        self.user = get_user_model().objects.create_user(username="public-owner", email="owner@verified.test")
        self.account = ArtistAccount.objects.create(name="Public", slug="public-forms")
        self.profile = ArtistProfile.objects.create(account=self.account, name="Ateliê Público")
        ArtistMembership.objects.create(account=self.account, user=self.user, role="owner")
        self.form = FormTemplate.objects.create(
            portfolio=self.profile,
            title="Briefing público",
            introduction="Conte sobre o projeto.",
            is_published=True,
            fields=[
                dict(key="f_name", label="Seu nome", kind="text", required=True, options=[]),
                dict(key="f_email", label="Seu e-mail", kind="email", required=True, options=[]),
                dict(key="f_kind", label="Tipo", kind="select", required=False, options=["Marca", "Site"]),
                dict(key="f_ok", label="Aceito o contato", kind="checkbox", required=True, options=[]),
            ],
        )
        self.url = reverse("public-form", kwargs={"public_id": self.form.public_id})
        self.valid = {"f_name": "Ana", "f_email": "ana@example.test", "f_kind": "Marca", "f_ok": "on"}

    def test_only_published_forms_are_public(self):
        self.assertEqual(self.client.get(self.url).status_code, 200)
        self.form.is_published = False
        self.form.save(update_fields=["is_published"])
        self.assertEqual(self.client.get(self.url).status_code, 404)

    def test_requires_csrf_and_redirects_after_saving(self):
        guarded = Client(enforce_csrf_checks=True)
        self.assertEqual(guarded.post(self.url, self.valid).status_code, 403)
        self.assertEqual(guarded.get(self.url).status_code, 200)
        token = guarded.cookies["csrftoken"].value
        response = guarded.post(self.url, dict(self.valid, csrfmiddlewaretoken=token))
        self.assertEqual(response.status_code, 302)
        self.assertEqual(response["Location"], f"{self.url}?enviado=1")
        submission = FormSubmission.objects.get(form=self.form)
        self.assertEqual([entry["value"] for entry in submission.payload], ["Ana", "ana@example.test", "Marca", True])
        self.assertEqual([entry["label"] for entry in submission.payload], ["Seu nome", "Seu e-mail", "Tipo", "Aceito o contato"])
        done = guarded.get(response["Location"])
        self.assertContains(done, "Resposta enviada")

    def test_rejects_invalid_answers_without_storing(self):
        response = self.client.post(self.url, {"f_name": "", "f_email": "invalido", "f_kind": "Outra", "f_ok": ""})
        self.assertEqual(response.status_code, 400)
        self.assertContains(response, "Preencha este campo", status_code=400)
        self.assertContains(response, "Informe um endereço de e-mail válido", status_code=400)
        self.assertContains(response, "Selecione uma das opções disponíveis", status_code=400)
        self.assertContains(response, "Marque esta confirmação", status_code=400)
        self.assertFalse(FormSubmission.objects.filter(form=self.form).exists())

    def test_honeypot_pretends_success_and_stores_nothing(self):
        response = self.client.post(self.url, dict(self.valid, website="https://spam.example"))
        self.assertEqual(response.status_code, 302)
        self.assertFalse(FormSubmission.objects.filter(form=self.form).exists())

    @override_settings(STUDIO_FORMS_SUBMISSION_LIMIT=1)
    def test_rate_limit_blocks_repeated_submissions(self):
        first = self.client.post(self.url, self.valid)
        second = self.client.post(self.url, dict(self.valid, f_name="Bia"))
        self.assertEqual(first.status_code, 302)
        self.assertEqual(second.status_code, 429)
        self.assertContains(second, "Muitas respostas", status_code=429)

    @override_settings(STUDIO_FORMS_EMAIL_ENABLED=True, EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
    def test_notifies_only_verified_recipients_when_enabled(self):
        self.form.recipients = ["owner@verified.test"]
        self.form.save(update_fields=["recipients"])
        self.client.post(self.url, self.valid)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ["owner@verified.test"])
        self.assertEqual(mail.outbox[0].reply_to, ["ana@example.test"])

    @override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
    def test_does_not_send_email_by_default(self):
        self.form.recipients = ["owner@verified.test"]
        self.form.save(update_fields=["recipients"])
        self.client.post(self.url, self.valid)
        self.assertEqual(mail.outbox, [])
