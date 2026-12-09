from django.db import models


class Product(models.Model):
    portfolio = models.ForeignKey("portfolio.ArtistProfile", on_delete=models.CASCADE, related_name="commercial_products")
    work = models.ForeignKey("portfolio.Work", on_delete=models.SET_NULL, null=True, blank=True, related_name="commercial_products")
    title = models.CharField(max_length=160)
    description = models.TextField(blank=True)
    kind = models.CharField(max_length=12, choices=[("physical","Físico"),("digital","Digital"),("service","Serviço")])
    price_cents = models.PositiveBigIntegerField(default=0)
    stock = models.PositiveIntegerField(null=True, blank=True)
    active = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-updated_at", "-pk")
