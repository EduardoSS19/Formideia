from django.db import models


class Appointment(models.Model):
    portfolio = models.ForeignKey("portfolio.ArtistProfile", on_delete=models.CASCADE, related_name="studio_appointments")
    title = models.CharField(max_length=160)
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    notes = models.TextField(blank=True)
    cancelled = models.BooleanField(default=False)

    class Meta:
        ordering = ("starts_at", "pk")
        indexes = [models.Index(fields=["portfolio", "starts_at"], name="studio_agenda_site_start_idx")]
