from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [("portfolio", "0023_content_portfolio_ownership")]

    operations = [
        migrations.CreateModel(
            name="LayoutRevision",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("settings", models.JSONField()),
                ("recorded_at", models.DateTimeField(auto_now_add=True)),
                ("portfolio", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="layout_revisions", to="portfolio.artistprofile")),
            ],
            options={"ordering": ("-recorded_at", "-pk")},
        ),
    ]
