from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    initial = True
    dependencies = [("portfolio", "0026_portfolio_collection"), ("studio_clients", "0001_initial")]
    operations = [
        migrations.CreateModel(name="Project", fields=[
            ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
            ("title", models.CharField(max_length=160)),
            ("status", models.CharField(choices=[("planning", "Planejamento"), ("active", "Em andamento"), ("review", "Em revisão"), ("complete", "Concluído"), ("cancelled", "Cancelado")], default="planning", max_length=12)),
            ("due_date", models.DateField(blank=True, null=True)),
            ("notes", models.TextField(blank=True)),
            ("tasks", models.JSONField(default=list)),
            ("updated_at", models.DateTimeField(auto_now=True)),
            ("portfolio", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="studio_projects", to="portfolio.artistprofile")),
            ("client", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, to="studio_clients.client")),
            ("collection", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, to="portfolio.portfoliocollection")),
        ], options={"ordering": ("-updated_at", "-pk")}),
    ]
