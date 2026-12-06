import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("tenancy", "0011_tenant_published_work_gallery"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]
    operations = [
        migrations.CreateModel(
            name="TenantWorkPublicationJob",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("snapshot", models.JSONField(default=dict)),
                ("status", models.CharField(max_length=12, default="queued", choices=[("queued", "Na fila"), ("running", "Processando"), ("succeeded", "Concluída"), ("failed", "Falhou"), ("cancelled", "Cancelada")])),
                ("total", models.PositiveIntegerField(default=0)),
                ("completed", models.PositiveIntegerField(default=0)),
                ("error", models.CharField(max_length=64, blank=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("requested_by", models.ForeignKey(on_delete=django.db.models.deletion.SET_NULL, null=True, to=settings.AUTH_USER_MODEL)),
                ("work", models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, related_name="publication_job", to="portfolio.work")),
            ],
            options={"indexes": [models.Index(fields=("status", "updated_at"), name="tenant_pub_job_status_idx")]},
        ),
    ]
