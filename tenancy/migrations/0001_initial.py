import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    initial = True

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="ArtistAccount",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("name", models.CharField(max_length=160, verbose_name="nome da conta")),
                ("slug", models.SlugField(max_length=80, unique=True, verbose_name="identificador")),
                ("is_active", models.BooleanField(default=True, verbose_name="ativa")),
                ("created_at", models.DateTimeField(auto_now_add=True, verbose_name="criada em")),
                ("updated_at", models.DateTimeField(auto_now=True, verbose_name="atualizada em")),
            ],
            options={
                "verbose_name": "conta de artista",
                "verbose_name_plural": "contas de artistas",
                "ordering": ("name", "id"),
            },
        ),
        migrations.CreateModel(
            name="ArtistDomain",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("subdomain", models.SlugField(max_length=63, unique=True, verbose_name="subdomínio")),
                ("is_primary", models.BooleanField(default=True, verbose_name="principal")),
                ("is_verified", models.BooleanField(default=False, verbose_name="verificado")),
                ("created_at", models.DateTimeField(auto_now_add=True, verbose_name="criado em")),
                ("account", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="domains", to="tenancy.artistaccount")),
            ],
            options={
                "verbose_name": "subdomínio de artista",
                "verbose_name_plural": "subdomínios de artistas",
                "ordering": ("-is_primary", "subdomain"),
            },
        ),
        migrations.CreateModel(
            name="ArtistMembership",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("role", models.CharField(choices=[("owner", "Proprietário"), ("admin", "Administrador"), ("editor", "Editor"), ("viewer", "Leitor")], default="editor", max_length=12, verbose_name="permissão")),
                ("is_active", models.BooleanField(default=True, verbose_name="ativa")),
                ("created_at", models.DateTimeField(auto_now_add=True, verbose_name="adicionada em")),
                ("account", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="memberships", to="tenancy.artistaccount")),
                ("user", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="artist_memberships", to=settings.AUTH_USER_MODEL)),
            ],
            options={
                "verbose_name": "integrante da conta",
                "verbose_name_plural": "integrantes das contas",
            },
        ),
        migrations.CreateModel(
            name="ArtistInvitation",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("email", models.EmailField(max_length=254, verbose_name="e-mail convidado")),
                ("role", models.CharField(choices=[("owner", "Proprietário"), ("admin", "Administrador"), ("editor", "Editor"), ("viewer", "Leitor")], default="editor", max_length=12, verbose_name="permissão")),
                ("token_hash", models.CharField(editable=False, max_length=64, unique=True, verbose_name="hash do convite")),
                ("expires_at", models.DateTimeField(verbose_name="expira em")),
                ("accepted_at", models.DateTimeField(blank=True, null=True, verbose_name="aceito em")),
                ("created_at", models.DateTimeField(auto_now_add=True, verbose_name="criado em")),
                ("account", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="invitations", to="tenancy.artistaccount")),
                ("invited_by", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="sent_artist_invitations", to=settings.AUTH_USER_MODEL)),
            ],
            options={
                "verbose_name": "convite de artista",
                "verbose_name_plural": "convites de artistas",
            },
        ),
        migrations.AddConstraint(
            model_name="artistmembership",
            constraint=models.UniqueConstraint(fields=("account", "user"), name="uniq_artist_account_user"),
        ),
        migrations.AddIndex(
            model_name="artistmembership",
            index=models.Index(fields=["user", "is_active"], name="artist_member_user_active_idx"),
        ),
        migrations.AddConstraint(
            model_name="artistinvitation",
            constraint=models.UniqueConstraint(condition=models.Q(("accepted_at__isnull", True)), fields=("account", "email"), name="uniq_pending_artist_invite_email"),
        ),
        migrations.AddIndex(
            model_name="artistinvitation",
            index=models.Index(fields=["account", "expires_at"], name="artist_invite_expiry_idx"),
        ),
    ]
