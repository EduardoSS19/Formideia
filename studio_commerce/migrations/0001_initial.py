from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    initial = True
    dependencies = [("portfolio", "0026_portfolio_collection")]
    operations = [
        migrations.CreateModel(name="Product", fields=[
            ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
            ("title", models.CharField(max_length=160)),
            ("description", models.TextField(blank=True)),
            ("kind", models.CharField(choices=[("physical","Físico"),("digital","Digital"),("service","Serviço")], max_length=12)),
            ("price_cents", models.PositiveBigIntegerField(default=0)),
            ("stock", models.PositiveIntegerField(blank=True, null=True)),
            ("active", models.BooleanField(default=True)),
            ("updated_at", models.DateTimeField(auto_now=True)),
            ("portfolio", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="commercial_products", to="portfolio.artistprofile")),
            ("work", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="commercial_products", to="portfolio.work")),
        ], options={"ordering": ("-updated_at", "-pk")}),
    ]
