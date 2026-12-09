from django.db import models


class Client(models.Model):
    portfolio = models.ForeignKey("portfolio.ArtistProfile", on_delete=models.CASCADE, related_name="studio_clients")
    name = models.CharField(max_length=160)
    email = models.EmailField(blank=True)
    phone = models.CharField(max_length=60, blank=True)
    status = models.CharField(max_length=12, choices=[("lead", "Contato"), ("active", "Em atendimento"), ("closed", "Concluído")], default="lead")
    notes = models.TextField(blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-updated_at", "-pk")
