import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("portfolio", "0024_category_scoped_key"),
        ("tenancy", "0007_tenant_work_cover"),
    ]

    operations = [
        migrations.CreateModel(
            name="TenantPublishedWorkCover",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("original", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="published_work_covers", to="tenancy.tenantasset")),
                ("work", models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, related_name="tenant_published_cover", to="portfolio.work")),
            ],
        ),
    ]
