import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone


class ArtistAccount(models.Model):
    """Conta comercial que pode administrar um ou mais portfólios."""

    name = models.CharField("nome da conta", max_length=160)
    slug = models.SlugField("identificador", max_length=80, unique=True)
    is_active = models.BooleanField("ativa", default=True)
    created_at = models.DateTimeField("criada em", auto_now_add=True)
    updated_at = models.DateTimeField("atualizada em", auto_now=True)

    class Meta:
        ordering = ("name", "id")
        verbose_name = "conta de artista"
        verbose_name_plural = "contas de artistas"

    def __str__(self):
        return self.name


class ArtistMembership(models.Model):
    class Role(models.TextChoices):
        OWNER = "owner", "Proprietário"
        ADMIN = "admin", "Administrador"
        EDITOR = "editor", "Editor"
        VIEWER = "viewer", "Leitor"

    account = models.ForeignKey(
        ArtistAccount, on_delete=models.CASCADE, related_name="memberships"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="artist_memberships"
    )
    role = models.CharField("permissão", max_length=12, choices=Role.choices, default=Role.EDITOR)
    is_active = models.BooleanField("ativa", default=True)
    created_at = models.DateTimeField("adicionada em", auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=("account", "user"), name="uniq_artist_account_user"),
        ]
        indexes = [models.Index(fields=("user", "is_active"), name="artist_member_user_active_idx")]
        verbose_name = "integrante da conta"
        verbose_name_plural = "integrantes das contas"

    def __str__(self):
        return f"{self.user} — {self.account} ({self.get_role_display()})"


class ArtistDomain(models.Model):
    """Subdomínio reservado para uma conta; domínio próprio fica para fase posterior."""

    account = models.ForeignKey(
        ArtistAccount, on_delete=models.CASCADE, related_name="domains"
    )
    subdomain = models.SlugField("subdomínio", max_length=63, unique=True)
    is_primary = models.BooleanField("principal", default=True)
    is_verified = models.BooleanField("verificado", default=False)
    created_at = models.DateTimeField("criado em", auto_now_add=True)

    class Meta:
        ordering = ("-is_primary", "subdomain")
        verbose_name = "subdomínio de artista"
        verbose_name_plural = "subdomínios de artistas"

    def __str__(self):
        return self.subdomain


class ArtistInvitation(models.Model):
    """Convite de uso único; somente o hash do token é persistido."""

    class Role(models.TextChoices):
        OWNER = "owner", "Proprietário"
        ADMIN = "admin", "Administrador"
        EDITOR = "editor", "Editor"
        VIEWER = "viewer", "Leitor"

    account = models.ForeignKey(
        ArtistAccount, on_delete=models.CASCADE, related_name="invitations"
    )
    email = models.EmailField("e-mail convidado")
    role = models.CharField("permissão", max_length=12, choices=Role.choices, default=Role.EDITOR)
    token_hash = models.CharField("hash do convite", max_length=64, unique=True, editable=False)
    invited_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="sent_artist_invitations",
    )
    expires_at = models.DateTimeField("expira em")
    accepted_at = models.DateTimeField("aceito em", null=True, blank=True)
    created_at = models.DateTimeField("criado em", auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("account", "email"),
                condition=models.Q(accepted_at__isnull=True),
                name="uniq_pending_artist_invite_email",
            ),
        ]
        indexes = [models.Index(fields=("account", "expires_at"), name="artist_invite_expiry_idx")]
        verbose_name = "convite de artista"
        verbose_name_plural = "convites de artistas"

    @property
    def is_pending(self):
        return self.accepted_at is None and self.expires_at > timezone.now()

    def __str__(self):
        return f"{self.email} — {self.account}"
