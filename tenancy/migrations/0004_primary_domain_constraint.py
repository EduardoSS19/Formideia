from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("tenancy", "0003_domain_portfolio"),
    ]

    operations = [
        migrations.AddConstraint(
            model_name="artistdomain",
            constraint=models.UniqueConstraint(
                condition=models.Q(is_primary=True),
                fields=("portfolio",),
                name="uniq_primary_domain_per_portfolio",
            ),
        ),
    ]
