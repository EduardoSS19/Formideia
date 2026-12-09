from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    initial = True
    dependencies = [("portfolio", "0026_portfolio_collection")]
    operations = [
        migrations.CreateModel(name="ContractDraft", fields=[
            ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
            ("title", models.CharField(max_length=160)),
            ("body", models.TextField()),
            ("is_template", models.BooleanField(default=True)),
            ("updated_at", models.DateTimeField(auto_now=True)),
            ("portfolio", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="contract_drafts", to="portfolio.artistprofile")),
        ], options={"ordering": ("-updated_at", "-pk")}),
    ]
