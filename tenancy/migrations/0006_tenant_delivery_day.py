from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("tenancy", "0005_tenant_asset_inventory"),
        ("portfolio", "0024_category_scoped_key"),
    ]
    operations = [
        migrations.CreateModel(
            name="TenantDeliveryDay",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("day", models.DateField()),
                ("channel", models.CharField(choices=[("public", "Público"), ("cms", "CMS"), ("preview", "Prévia")], max_length=10)),
                ("quality", models.CharField(choices=[("measured", "Medido"), ("estimated", "Estimado")], max_length=10)),
                ("bytes_delivered", models.PositiveBigIntegerField()),
                ("requests", models.PositiveBigIntegerField()),
                ("cache_hits", models.PositiveBigIntegerField(blank=True, null=True)),
                ("imported_at", models.DateTimeField(auto_now_add=True)),
                ("portfolio", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to="portfolio.artistprofile")),
                ("account", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to="tenancy.artistaccount")),
            ],
            options={
                "constraints": [
                    models.UniqueConstraint(fields=("portfolio", "day", "channel"), name="uniq_tenant_delivery_day"),
                    models.CheckConstraint(condition=models.Q(cache_hits__isnull=True) | models.Q(cache_hits__lte=models.F("requests")), name="tenant_hits_lte_requests"),
                ],
                "indexes": [models.Index(fields=["day", "account"], name="tenant_delivery_day_acct_idx")],
            },
        ),
    ]
