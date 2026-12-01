import django.db.models
import django.utils.timezone
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("tenancy", "0001_initial"),
    ]

    operations = [
        migrations.AlterField(
            model_name="artistdomain",
            name="subdomain",
            field=models.SlugField(
                blank=True, max_length=63, null=True, unique=True, verbose_name="subdomínio"
            ),
        ),
        migrations.AddField(
            model_name="artistdomain",
            name="custom_domain",
            field=models.CharField(
                blank=True, max_length=253, null=True, unique=True, verbose_name="domínio próprio"
            ),
        ),
        migrations.AddField(
            model_name="artistdomain",
            name="verification_token_hash",
            field=models.CharField(
                blank=True, max_length=64, verbose_name="hash do token de verificação DNS"
            ),
        ),
        migrations.AddField(
            model_name="artistdomain",
            name="status",
            field=models.CharField(
                choices=[
                    ("pending", "Aguardando configuração"),
                    ("verifying", "Verificando DNS"),
                    ("active", "Ativo"),
                    ("error", "Problema de configuração"),
                    ("disabled", "Desativado"),
                ],
                default="pending",
                max_length=12,
                verbose_name="estado",
            ),
        ),
        migrations.AddField(
            model_name="artistdomain",
            name="updated_at",
            field=models.DateTimeField(auto_now=True, default=django.utils.timezone.now, verbose_name="atualizado em"),
            preserve_default=False,
        ),
        migrations.AddConstraint(
            model_name="artistdomain",
            constraint=models.CheckConstraint(
                condition=(
                    models.Q(subdomain__isnull=False, custom_domain__isnull=True)
                    | models.Q(subdomain__isnull=True, custom_domain__isnull=False)
                ),
                name="artist_domain_exactly_one_hostname",
            ),
        ),
    ]
