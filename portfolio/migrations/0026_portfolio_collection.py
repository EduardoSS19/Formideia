from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [("portfolio", "0025_image_alt_text"), ("portfolio", "0024_category_scoped_key")]
    operations = [
        migrations.CreateModel(
            name="PortfolioCollection",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("title", models.CharField(max_length=120)),
                ("introduction", models.TextField(blank=True, default="")),
                ("work_ids", models.JSONField(blank=True, default=list)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("portfolio", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="curated_collections", to="portfolio.artistprofile")),
            ],
            options={"ordering": ("-updated_at", "-pk")},
        ),
    ]
