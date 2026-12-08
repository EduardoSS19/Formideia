from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("tenancy", "0014_tenantasset_library_category")]
    operations = [migrations.AddField(model_name="tenantworkpublicationjob", name="pending_edit", field=models.JSONField(blank=True, default=None, null=True))]
