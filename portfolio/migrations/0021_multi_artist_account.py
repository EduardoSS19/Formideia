from django.core.management.color import no_style
from django.db import migrations, models
import django.db.models.deletion
from django.utils.text import slugify


def create_initial_artist_accounts(apps, schema_editor):
    ArtistProfile = apps.get_model("portfolio", "ArtistProfile")
    ArtistAccount = apps.get_model("tenancy", "ArtistAccount")
    database = schema_editor.connection.alias

    for profile in ArtistProfile.objects.using(database).all().iterator():
        base_slug = slugify(profile.name)[:65] or f"artista-{profile.pk}"
        slug = base_slug
        suffix = 2
        while ArtistAccount.objects.using(database).filter(slug=slug).exists():
            slug = f"{base_slug[:60]}-{suffix}"
            suffix += 1
        account = ArtistAccount.objects.using(database).create(
            name=profile.name or f"Artista {profile.pk}",
            slug=slug,
        )
        profile.account_id = account.pk
        profile.save(using=database, update_fields=["account"])

    # A troca do PK legado (id fixo) por BigAutoField precisa sincronizar a
    # sequência do banco com o maior ID já existente. Sem isso, PostgreSQL
    # pode tentar reutilizar o ID 1 no próximo portfólio criado.
    for statement in schema_editor.connection.ops.sequence_reset_sql(
        no_style(), [ArtistProfile]
    ):
        schema_editor.execute(statement)


def reverse_initial_artist_accounts(apps, schema_editor):
    ArtistProfile = apps.get_model("portfolio", "ArtistProfile")
    ArtistAccount = apps.get_model("tenancy", "ArtistAccount")
    database = schema_editor.connection.alias
    account_ids = list(ArtistProfile.objects.using(database).exclude(account_id=None).values_list("account_id", flat=True))
    ArtistProfile.objects.using(database).update(account=None)
    ArtistAccount.objects.using(database).filter(pk__in=account_ids).delete()


class Migration(migrations.Migration):
    dependencies = [
        ("portfolio", "0020_expand_category_animation_choices"),
        ("tenancy", "0001_initial"),
    ]

    operations = [
        migrations.AlterField(
            model_name="artistprofile",
            name="id",
            field=models.BigAutoField(primary_key=True, serialize=False, verbose_name="ID"),
        ),
        migrations.AddField(
            model_name="artistprofile",
            name="account",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.PROTECT,
                related_name="portfolios",
                to="tenancy.artistaccount",
                verbose_name="conta responsável",
            ),
        ),
        migrations.RunPython(create_initial_artist_accounts, reverse_initial_artist_accounts),
    ]
