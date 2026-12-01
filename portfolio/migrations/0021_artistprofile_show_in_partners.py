from django.db import migrations, models

class Migration(migrations.Migration):
    dependencies = [("portfolio", "0020_expand_category_animation_choices")]
    operations = [migrations.AddField(model_name="artistprofile", name="show_in_partners", field=models.BooleanField(default=True, help_text="Permite que seu portfólio apareça na página pública de parceiros da plataforma. Você pode desativar quando quiser.", verbose_name="exibir na página de parceiros"))]
