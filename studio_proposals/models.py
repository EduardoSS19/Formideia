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


class ProposalDelivery(models.Model):
    proposal = models.ForeignKey(Proposal, on_delete=models.CASCADE, related_name="deliveries")
    recipient = models.EmailField(max_length=254)
    status = models.CharField(
        max_length=10,
        choices=[("sending", "Enviando"), ("sent", "Enviada"), ("failed", "Falhou"), ("uncertain", "Sem confirmação")],
        default="sending",
    )
    error = models.CharField(max_length=300, blank=True)
    idempotency_key = models.CharField(max_length=64)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-created_at", "-pk")
        constraints = [
            models.UniqueConstraint(fields=("proposal", "idempotency_key"), name="studio_proposal_delivery_key"),
        ]
        indexes = [
            models.Index(fields=("proposal", "-created_at"), name="studio_proposal_delivery_idx"),
        ]
