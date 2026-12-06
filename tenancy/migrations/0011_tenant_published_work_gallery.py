import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("tenancy", "0010_tenant_image_edit")]
    operations = [
        migrations.CreateModel(
            name="TenantPublishedWorkGalleryImage",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("position", models.PositiveIntegerField()),
                ("original", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="published_work_gallery_images", to="tenancy.tenantasset")),
                ("work", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="tenant_published_gallery", to="portfolio.work")),
            ],
            options={
                "ordering": ("position", "pk"),
                "constraints": [
                    models.UniqueConstraint(fields=("work", "original"), name="uniq_tenant_pub_gallery_asset"),
                    models.UniqueConstraint(fields=("work", "position"), name="uniq_tenant_pub_gallery_position"),
                ],
            },
        ),
    ]
