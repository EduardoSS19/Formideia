from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("studio_proposals", "0002_proposaldelivery")]
    operations = [
        migrations.AlterField(
            model_name="proposaldelivery",
            name="status",
            field=models.CharField(
                choices=[("sending", "Enviando"), ("sent", "Enviada"), ("failed", "Falhou"), ("uncertain", "Sem confirmação")],
                default="sending",
                max_length=10,
            ),
        ),
    ]
