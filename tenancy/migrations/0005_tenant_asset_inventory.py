from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("tenancy", "0004_primary_domain_constraint"),
        ("portfolio", "0024_category_scoped_key"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            model_name="artistaccount",
            name="storage_limit_bytes",
            field=models.PositiveBigIntegerField(blank=True, null=True, help_text="Limite de armazenamento privado da conta em bytes; vazio significa sem limite configurado."),
        ),
        migrations.CreateModel(
            name="TenantAsset",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("storage_key", models.CharField(max_length=200, unique=True)),
                ("size_bytes", models.PositiveBigIntegerField()),
                ("state", models.CharField(choices=[("pending", "Reservado"), ("stored", "Armazenado"), ("failed", "Requer conciliação")], default="pending", max_length=10)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("portfolio", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="tenant_assets", to="portfolio.artistprofile")),
                ("uploaded_by", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="tenant_uploads", to=settings.AUTH_USER_MODEL)),
            ],
            options={"indexes": [models.Index(fields=["portfolio", "state"], name="tenant_asset_site_state_idx")]},
        ),
    ]
