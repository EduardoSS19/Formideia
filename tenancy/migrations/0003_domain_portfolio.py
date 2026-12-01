from django.db import migrations, models
import django.db.models.deletion


def attach_domains_to_single_portfolio(apps, schema_editor):
    ArtistDomain = apps.get_model("tenancy", "ArtistDomain")
    database = schema_editor.connection.alias
    for domain in ArtistDomain.objects.using(database).select_related("account").all().iterator():
        portfolio_ids = list(
            domain.account.portfolios.using(database).values_list("pk", flat=True)[:2]
        )
        if len(portfolio_ids) != 1:
            raise RuntimeError(
                "Não foi possível migrar o domínio %s automaticamente: "
                "a conta precisa ter exatamente um portfólio. "
                "Associe o domínio a um portfólio específico antes de continuar."
                % domain.pk
            )
        domain.portfolio_id = portfolio_ids[0]
        domain.save(using=database, update_fields=["portfolio"])


class Migration(migrations.Migration):
    dependencies = [
        ("portfolio", "0021_multi_artist_account"),
        ("tenancy", "0002_custom_artist_domains"),
    ]

    operations = [
        migrations.AddField(
            model_name="artistdomain",
            name="portfolio",
            field=models.ForeignKey(
                null=True,
                on_delete=django.db.models.deletion.CASCADE,
                related_name="domains",
                to="portfolio.artistprofile",
            ),
        ),
        migrations.RunPython(attach_domains_to_single_portfolio, migrations.RunPython.noop),
        migrations.RemoveField(model_name="artistdomain", name="account"),
        migrations.AlterField(
            model_name="artistdomain",
            name="portfolio",
            field=models.ForeignKey(
                on_delete=django.db.models.deletion.CASCADE,
                related_name="domains",
                to="portfolio.artistprofile",
            ),
        ),
    ]
