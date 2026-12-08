from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    initial = True
    dependencies = [("portfolio", "0025_image_alt_text"), ("portfolio", "0024_category_scoped_key")]
    operations = [
        migrations.CreateModel(name="Client", fields=[
            ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
            ("name", models.CharField(max_length=160)),
            ("email", models.EmailField(blank=True, max_length=254)),
            ("phone", models.CharField(blank=True, max_length=60)),
            ("status", models.CharField(choices=[("lead", "Contato"), ("active", "Em atendimento"), ("closed", "Concluído")], default="lead", max_length=12)),
            ("notes", models.TextField(blank=True)),
            ("updated_at", models.DateTimeField(auto_now=True)),
            ("portfolio", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="studio_clients", to="portfolio.artistprofile")),
        ], options={"ordering": ("-updated_at", "-pk")}),
    ]
