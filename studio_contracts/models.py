from django.db import models


class ContractDraft(models.Model):
    portfolio = models.ForeignKey("portfolio.ArtistProfile", on_delete=models.CASCADE, related_name="contract_drafts")
    title = models.CharField(max_length=160)
    body = models.TextField()
    is_template = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-updated_at", "-pk")
