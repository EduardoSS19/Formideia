"""Attach legacy editorial content without changing published site behavior."""
from django.db import migrations, models
import django.db.models.deletion


OWNERS = (
    ("SocialLink", "social_links"),
    ("BackgroundFrame", "background_frames"),
    ("Category", "categories"),
    ("Reference", "references"),
)


def assign_legacy_content(apps, schema_editor):
    db = schema_editor.connection.alias
    profile = apps.get_model("portfolio", "ArtistProfile").objects.using(db).order_by("pk").first()
    if profile is None:
        # Empty installations have no legacy owner. Unassigned records are never
        # visible through tenant-scoped queries and must be reconciled explicitly.
        return
    for name, _ in OWNERS:
        apps.get_model("portfolio", name).objects.using(db).filter(portfolio__isnull=True).update(portfolio_id=profile.pk)


class Migration(migrations.Migration):
    dependencies = [("portfolio", "0022_artistprofile_show_in_partners")]

    operations = [
        migrations.AddField(
            model_name=name.lower(),
            name="portfolio",
            field=models.ForeignKey(
                to="portfolio.artistprofile",
                on_delete=django.db.models.deletion.PROTECT,
                related_name=related, null=True, blank=True, editable=False,
                verbose_name="portfólio responsável",
            ),
        )
        for name, related in OWNERS
    ] + [migrations.RunPython(assign_legacy_content, migrations.RunPython.noop)]
