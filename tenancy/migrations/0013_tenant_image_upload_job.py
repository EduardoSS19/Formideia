import uuid
import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("tenancy", "0012_tenant_work_publication_job")]
    operations = [
        migrations.CreateModel(
            name="TenantImageUploadJob",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("source_bytes", models.PositiveBigIntegerField()),
                ("recipe", models.JSONField(default=dict)),
                ("status", models.CharField(choices=[("receiving", "Recebendo"), ("queued", "Na fila"), ("running", "Processando"), ("succeeded", "Concluída"), ("failed", "Falhou")], default="receiving", max_length=12)),
                ("error", models.CharField(blank=True, max_length=64)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("original", models.OneToOneField(on_delete=django.db.models.deletion.PROTECT, related_name="upload_job", to="tenancy.tenantasset")),
            ],
            options={"indexes": [models.Index(fields=("status", "created_at"), name="tenant_img_job_status_idx")]},
        ),
    ]
