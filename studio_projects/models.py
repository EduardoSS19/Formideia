from django.db import models


class Project(models.Model):
    portfolio = models.ForeignKey("portfolio.ArtistProfile", on_delete=models.CASCADE, related_name="studio_projects")
    client = models.ForeignKey("studio_clients.Client", on_delete=models.SET_NULL, null=True, blank=True)
    collection = models.ForeignKey("portfolio.PortfolioCollection", on_delete=models.SET_NULL, null=True, blank=True)
    title = models.CharField(max_length=160)
    status = models.CharField(max_length=12, choices=[("planning", "Planejamento"), ("active", "Em andamento"), ("review", "Em revisão"), ("complete", "Concluído"), ("cancelled", "Cancelado")], default="planning")
    due_date = models.DateField(null=True, blank=True)
    notes = models.TextField(blank=True)
    tasks = models.JSONField(default=list)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-updated_at", "-pk")
