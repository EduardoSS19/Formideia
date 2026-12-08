from django.db import models


class Proposal(models.Model):
    portfolio = models.ForeignKey("portfolio.ArtistProfile", on_delete=models.CASCADE, related_name="studio_proposals")
    title = models.CharField(max_length=160)
    recipient = models.CharField(max_length=160, blank=True)
    status = models.CharField(max_length=12, choices=[("draft", "Rascunho"), ("sent", "Enviada"), ("accepted", "Aceita"), ("declined", "Recusada")], default="draft")
    valid_until = models.DateField(null=True, blank=True)
    items = models.JSONField(default=list)
    discount_cents = models.PositiveBigIntegerField(default=0)
    notes = models.TextField(blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-updated_at", "-pk")
