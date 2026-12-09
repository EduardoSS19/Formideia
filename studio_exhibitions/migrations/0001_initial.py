from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    initial = True
    dependencies = [("portfolio", "0026_portfolio_collection")]
    operations = [
        migrations.CreateModel(name="Exhibition", fields=[
            ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
            ("title", models.CharField(max_length=160)),
            ("introduction", models.TextField(blank=True)),
            ("starts_at", models.DateTimeField()),
            ("ends_at", models.DateTimeField()),
            ("cancelled", models.BooleanField(default=False)),
            ("collection", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, to="portfolio.portfoliocollection")),
            ("portfolio", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="studio_exhibitions", to="portfolio.artistprofile")),
        ], options={"ordering": ("starts_at", "pk")}),
    ]
