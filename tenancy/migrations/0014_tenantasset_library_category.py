from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("tenancy", "0013_tenant_image_upload_job")]
    operations = [migrations.AddField(model_name="tenantasset", name="library_category", field=models.CharField(blank=True, default="", max_length=100))]
