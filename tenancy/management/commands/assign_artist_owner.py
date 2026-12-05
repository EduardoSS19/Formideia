from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from tenancy.models import ArtistAccount, ArtistMembership


class Command(BaseCommand):
    help = "Associa um usuário existente como proprietário de uma conta de artista."

    def add_arguments(self, parser):
        parser.add_argument("--account-slug", required=True)
        parser.add_argument("--owner-email", required=True)

    @transaction.atomic
    def handle(self, *args, **options):
        try:
            account = ArtistAccount.objects.select_for_update().get(slug=options["account_slug"], is_active=True)
        except ArtistAccount.DoesNotExist as exc:
            raise CommandError("Conta ativa não encontrada.") from exc

        User = get_user_model()
        try:
            user = User.objects.select_for_update().get(email__iexact=options["owner_email"].strip(), is_active=True)
        except User.DoesNotExist as exc:
            raise CommandError("Não existe usuário com esse e-mail. Crie ou convide o usuário antes.") from exc
        except User.MultipleObjectsReturned as exc:
            raise CommandError("Há mais de um usuário com esse e-mail; corrija a duplicidade antes.") from exc

        other_owners = ArtistMembership.objects.filter(
            account=account, role=ArtistMembership.Role.OWNER, is_active=True
        ).exclude(user=user)
        if other_owners.exists():
            raise CommandError(
                "A conta já possui outro proprietário ativo. Faça a transferência de propriedade explicitamente."
            )

        membership, created = ArtistMembership.objects.update_or_create(
            account=account,
            user=user,
            defaults={"role": ArtistMembership.Role.OWNER, "is_active": True},
        )
        action = "associado" if created else "atualizado"
        self.stdout.write(self.style.SUCCESS(
            f"Usuário {user.pk} {action} como proprietário da conta {account.slug}."
        ))
