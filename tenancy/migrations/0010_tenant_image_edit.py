import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("tenancy", "0009_tenant_work_gallery")]
    operations = [
        migrations.CreateModel(
            name="TenantImageEdit",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("recipe", models.JSONField()),
                ("original", models.OneToOneField(on_delete=django.db.models.deletion.PROTECT, related_name="image_edit", to="tenancy.tenantasset")),
                ("source", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="image_derivatives", to="tenancy.tenantasset")),
            ],
        ),
    ]
