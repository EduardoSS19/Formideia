from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [("tenancy","0014_tenantasset_library_category")]
    operations = [
        migrations.CreateModel(
            name="TenantCloudinaryConnection",
            fields=[
                ("id",models.BigAutoField(auto_created=True,primary_key=True,serialize=False,verbose_name="ID")),
                ("cloud_name",models.CharField(max_length=40,unique=True)),
                ("encrypted_credentials",models.BinaryField(editable=False)),
                ("usage_snapshot",models.JSONField(default=dict,blank=True)),
                ("checked_at",models.DateTimeField(null=True,blank=True)),
                ("updated_at",models.DateTimeField(auto_now=True)),
                ("account",models.OneToOneField(on_delete=django.db.models.deletion.CASCADE,related_name="cloudinary_connection",to="tenancy.artistaccount")),
            ],
        )
    ]
