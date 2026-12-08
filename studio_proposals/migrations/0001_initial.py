from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    initial = True
    dependencies = [("portfolio", "0026_portfolio_collection")]
    operations = [
        migrations.CreateModel(name="Proposal", fields=[
            ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
            ("title", models.CharField(max_length=160)),
            ("recipient", models.CharField(blank=True, max_length=160)),
            ("status", models.CharField(choices=[("draft", "Rascunho"), ("sent", "Enviada"), ("accepted", "Aceita"), ("declined", "Recusada")], default="draft", max_length=12)),
            ("valid_until", models.DateField(blank=True, null=True)),
            ("items", models.JSONField(default=list)),
            ("discount_cents", models.PositiveBigIntegerField(default=0)),
            ("notes", models.TextField(blank=True)),
            ("updated_at", models.DateTimeField(auto_now=True)),
            ("portfolio", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="studio_proposals", to="portfolio.artistprofile")),
        ], options={"ordering": ("-updated_at", "-pk")}),
    ]
