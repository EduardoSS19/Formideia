from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    initial = True
    dependencies = [
        ("portfolio", "0026_portfolio_collection"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]
    operations = [
        migrations.CreateModel(
            name="WorkspacePreference",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("profile", models.CharField(max_length=16)),
                ("enabled", models.JSONField(default=list)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("user", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to=settings.AUTH_USER_MODEL)),
                ("portfolio", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to="portfolio.artistprofile")),
            ],
        ),
        migrations.AddConstraint(model_name="workspacepreference", constraint=models.UniqueConstraint(fields=("user", "portfolio"), name="uniq_workspace_user_site_preference")),
    ]
