from django.db import models


class FormTemplate(models.Model):
    portfolio = models.ForeignKey("portfolio.ArtistProfile", on_delete=models.CASCADE, related_name="form_templates")
    title = models.CharField(max_length=160)
    introduction = models.TextField(blank=True)
    fields = models.JSONField(default=list)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-updated_at", "-pk")
