from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("portfolio", "0025_image_alt_text")]

    operations = [
        migrations.AlterField(
            model_name="category",
            name="key",
            field=models.SlugField(max_length=50, verbose_name="chave"),
        ),
        migrations.AddConstraint(
            model_name="category",
            constraint=models.UniqueConstraint(fields=("portfolio", "key"), name="unique_category_key_per_site"),
        ),
        migrations.AddConstraint(
            model_name="category",
            constraint=models.UniqueConstraint(fields=("key",), condition=models.Q(portfolio__isnull=True), name="unique_unassigned_category_key"),
        ),
    ]
