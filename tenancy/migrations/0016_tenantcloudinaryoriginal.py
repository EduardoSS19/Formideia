from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("tenancy", "0015_tenant_cloudinary_connection"),
        ("portfolio", "0026_portfolio_collection"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]
    operations = [
        migrations.CreateModel(
            name="TenantCloudinaryOriginal",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("reference", models.CharField(max_length=160, unique=True, editable=False)),
                ("sha256", models.CharField(max_length=64, editable=False)),
                ("size", models.PositiveBigIntegerField()),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("created_by", models.ForeignKey(null=True, on_delete=django.db.models.deletion.SET_NULL, to=settings.AUTH_USER_MODEL)),
                ("portfolio", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to="portfolio.artistprofile")),
                ("work", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="cloudinary_originals", to="portfolio.work")),
            ],
            options={"ordering": ("-created_at", "-pk"), "indexes": [models.Index(fields=["portfolio", "work"], name="cloud_orig_site_work_idx")]},
        ),
    ]
