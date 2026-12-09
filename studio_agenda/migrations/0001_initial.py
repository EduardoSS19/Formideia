from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    initial = True
    dependencies = [("portfolio", "0026_portfolio_collection")]
    operations = [
        migrations.CreateModel(
            name="Appointment",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("title", models.CharField(max_length=160)),
                ("starts_at", models.DateTimeField()),
                ("ends_at", models.DateTimeField()),
                ("notes", models.TextField(blank=True)),
                ("cancelled", models.BooleanField(default=False)),
                ("portfolio", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="studio_appointments", to="portfolio.artistprofile")),
            ],
            options={"ordering": ("starts_at", "pk"), "indexes": [models.Index(fields=["portfolio", "starts_at"], name="studio_agenda_site_start_idx")]},
        )
    ]
