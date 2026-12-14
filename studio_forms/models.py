from uuid import uuid4

from django.db import models


class FormTemplate(models.Model):
    portfolio = models.ForeignKey("portfolio.ArtistProfile", on_delete=models.CASCADE, related_name="form_templates")
    title = models.CharField(max_length=160)
    introduction = models.TextField(blank=True)
    fields = models.JSONField(default=list)
    public_id = models.UUIDField(default=uuid4, unique=True, editable=False)
    is_published = models.BooleanField(default=False)
    recipients = models.JSONField(default=list, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-updated_at", "-pk")


class FormSubmission(models.Model):
    form = models.ForeignKey(FormTemplate, on_delete=models.CASCADE, related_name="submissions")
    payload = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("-created_at", "-pk")
        indexes = [models.Index(fields=("form", "-created_at"), name="studio_form_submission_idx")]
