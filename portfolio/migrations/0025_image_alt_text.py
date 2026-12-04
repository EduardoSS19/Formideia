from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("portfolio", "0024_layoutrevision")]
    operations = [
        migrations.AddField(model_name="work", name="image_alt", field=models.CharField("descrição alternativa da capa", max_length=250, blank=True, default=""), preserve_default=False),
        migrations.AddField(model_name="workimage", name="alt_text", field=models.CharField("descrição alternativa", max_length=250, blank=True, default=""), preserve_default=False),
    ]
