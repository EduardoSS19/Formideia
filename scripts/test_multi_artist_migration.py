"""Valida a migração multiartista em um banco PostgreSQL vazio.

Executado pelo job postgres-migration. O banco precisa estar vazio: o script
aplica o schema legado, insere dados representativos e só então avança para
as migrações multiartista, sem fazer rollback de DDL no PostgreSQL.
"""

import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

import django

django.setup()

from django.db import connection, IntegrityError, transaction
from django.db.migrations.executor import MigrationExecutor


MIGRATE_FROM = [
    ("portfolio", "0020_expand_category_animation_choices"),
    ("tenancy", "0001_initial"),
]
MIGRATE_TO = [
    ("portfolio", "0024_category_scoped_key"),
    ("tenancy", "0006_tenant_delivery_day"),
]


def main():
    executor = MigrationExecutor(connection)
    executor.migrate(MIGRATE_FROM)
    old_apps = executor.loader.project_state(MIGRATE_FROM).apps

    ProfileBefore = old_apps.get_model("portfolio", "ArtistProfile")
    CategoryBefore = old_apps.get_model("portfolio", "Category")
    WorkBefore = old_apps.get_model("portfolio", "Work")

    # A migração 0005 já cria o perfil legado singleton (pk=1).
    profile = ProfileBefore.objects.get(pk=1)
    profile.name = "Luli Becker"
    profile.tagline = "Arte e tecnologia"
    profile.bio = "Biografia original da artista"
    profile.layout_settings = {"model": "luli", "theme": "dark"}
    profile.instagram_url = "https://instagram.com/luli"
    profile.contact_email = "luli@example.com"
    profile.save()
    category = CategoryBefore.objects.create(
        title="Pintura",
        key="pintura",
        animation="obra",
        position=3,
    )
    work = WorkBefore.objects.create(
        category=category,
        title="Obra preservada",
        description="Descrição original",
        image="obras/2025/01/obra.jpg",
        position=7,
    )

    profile_id, category_id, work_id = profile.pk, category.pk, work.pk

    executor = MigrationExecutor(connection)
    executor.migrate(MIGRATE_TO)
    new_apps = executor.loader.project_state(MIGRATE_TO).apps

    ProfileAfter = new_apps.get_model("portfolio", "ArtistProfile")
    CategoryAfter = new_apps.get_model("portfolio", "Category")
    WorkAfter = new_apps.get_model("portfolio", "Work")
    AccountAfter = new_apps.get_model("tenancy", "ArtistAccount")
    AssetAfter = new_apps.get_model("tenancy", "TenantAsset")

    migrated_profile = ProfileAfter.objects.get(pk=profile_id)
    migrated_category = CategoryAfter.objects.get(pk=category_id)
    migrated_work = WorkAfter.objects.get(pk=work_id)
    account = AccountAfter.objects.get(pk=migrated_profile.account_id)

    assert migrated_profile.name == "Luli Becker"
    assert migrated_profile.tagline == "Arte e tecnologia"
    assert migrated_profile.bio == "Biografia original da artista"
    assert migrated_profile.layout_settings == {"model": "luli", "theme": "dark"}
    assert migrated_profile.instagram_url == "https://instagram.com/luli"
    assert migrated_profile.contact_email == "luli@example.com"
    assert account.name == "Luli Becker"
    assert account.slug == "luli-becker"
    assert account.storage_limit_bytes is None
    assert not AssetAfter.objects.exists()
    assert not new_apps.get_model("tenancy", "TenantDeliveryDay").objects.exists()

    assert migrated_category.title == "Pintura"
    assert migrated_category.key == "pintura"
    assert migrated_category.position == 3
    assert migrated_work.title == "Obra preservada"
    assert migrated_work.description == "Descrição original"
    assert migrated_work.image == "obras/2025/01/obra.jpg"
    assert migrated_work.position == 7
    assert migrated_work.category_id == migrated_category.pk

    # Confirma que o BigAutoField gera novos IDs depois de preservar o ID legado.
    next_profile = ProfileAfter.objects.create(
        name="Artista futura",
        bio="Perfil criado após a migração",
    )
    assert next_profile.pk > migrated_profile.pk
    assert migrated_category.portfolio_id == migrated_profile.pk
    other_category = CategoryAfter.objects.create(portfolio=next_profile, title="Pintura", key="pintura")
    assert other_category.pk != migrated_category.pk
    try:
        with transaction.atomic():
            CategoryAfter.objects.create(portfolio=next_profile, title="Duplicada", key="pintura")
    except IntegrityError:
        pass
    else:
        raise AssertionError("Duplicate category key accepted within one site")

    print(
        "Migração PostgreSQL aprovada: perfil, categoria, obra, relações e "
        "sequência de IDs preservados."
    )


if __name__ == "__main__":
    main()
