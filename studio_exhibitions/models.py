from django.db import models


class Exhibition(models.Model):
    portfolio = models.ForeignKey("portfolio.ArtistProfile", on_delete=models.CASCADE, related_name="studio_exhibitions")
    collection = models.ForeignKey("portfolio.PortfolioCollection", on_delete=models.SET_NULL, null=True, blank=True)
    title = models.CharField(max_length=160)
    introduction = models.TextField(blank=True)
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    cancelled = models.BooleanField(default=False)

    class Meta:
        ordering = ("starts_at", "pk")
