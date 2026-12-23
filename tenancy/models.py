from uuid import uuid4
import re

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.utils import timezone


class ArtistAccount(models.Model):
    """Conta comercial que pode administrar um ou mais portfólios."""

    name = models.CharField("nome da conta", max_length=160)
    slug = models.SlugField("identificador", max_length=80, unique=True)
    is_active = models.BooleanField("ativa", default=True)
    storage_limit_bytes = models.PositiveBigIntegerField(null=True, blank=True, help_text="Limite de armazenamento privado da conta em bytes; vazio significa sem limite configurado.")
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
    """Endereço de publicação: subdomínio da plataforma ou domínio do artista."""

    class Status(models.TextChoices):
        PENDING = "pending", "Aguardando configuração"
        VERIFYING = "verifying", "Verificando DNS"
        ACTIVE = "active", "Ativo"
        ERROR = "error", "Problema de configuração"
        DISABLED = "disabled", "Desativado"

    portfolio = models.ForeignKey(
        "portfolio.ArtistProfile", on_delete=models.CASCADE, related_name="domains"
    )
    # Um registro representa exatamente um tipo de endereço. Domínio próprio
    # permanece sob titularidade do artista; a plataforma apenas o associa.
    subdomain = models.SlugField("subdomínio", max_length=63, unique=True, null=True, blank=True)
    custom_domain = models.CharField(
        "domínio próprio", max_length=253, unique=True, null=True, blank=True
    )
    is_primary = models.BooleanField("principal", default=True)
    is_verified = models.BooleanField("propriedade verificada", default=False)
    verification_token_hash = models.CharField(
        "hash do token de verificação DNS", max_length=64, blank=True
    )
    status = models.CharField(
        "estado", max_length=12, choices=Status.choices, default=Status.PENDING
    )
    created_at = models.DateTimeField("criado em", auto_now_add=True)
    updated_at = models.DateTimeField("atualizado em", auto_now=True)

    class Meta:
        ordering = ("-is_primary", "subdomain", "custom_domain")
        constraints = [
            models.UniqueConstraint(
                fields=("portfolio",),
                condition=models.Q(is_primary=True),
                name="uniq_primary_domain_per_portfolio",
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(subdomain__isnull=False, custom_domain__isnull=True)
                    | models.Q(subdomain__isnull=True, custom_domain__isnull=False)
                ),
                name="artist_domain_exactly_one_hostname",
            ),
        ]
        verbose_name = "domínio de artista"
        verbose_name_plural = "domínios de artistas"

    @property
    def hostname(self):
        if self.custom_domain:
            return self.custom_domain
        if self.subdomain:
            root_domain = getattr(settings, "PLATFORM_ROOT_DOMAIN", "")
            return f"{self.subdomain}.{root_domain}" if root_domain else self.subdomain
        return None

    def clean(self):
        if bool(self.subdomain) == bool(self.custom_domain):
            raise ValidationError("Informe exatamente um subdomínio ou domínio próprio.")
        if self.custom_domain:
            try:
                hostname = self.custom_domain.strip().rstrip(".").encode("idna").decode("ascii").lower()
            except UnicodeError as exc:
                raise ValidationError({"custom_domain": "Domínio inválido."}) from exc
            if not re.fullmatch(
                r"(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}",
                hostname,
            ):
                raise ValidationError({"custom_domain": "Informe apenas o domínio, sem protocolo, caminho ou porta."})
            self.custom_domain = hostname

    def save(self, *args, **kwargs):
        self.clean()
        return super().save(*args, **kwargs)

    def __str__(self):
        return self.hostname or f"Domínio #{self.pk}"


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


class TenantAsset(models.Model):
    """Inventory of objects written through the private tenant storage boundary."""

    class State(models.TextChoices):
        PENDING = "pending", "Reservado"
        STORED = "stored", "Armazenado"
        FAILED = "failed", "Requer conciliação"

    portfolio = models.ForeignKey("portfolio.ArtistProfile", on_delete=models.PROTECT, related_name="tenant_assets")
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="tenant_uploads")
    storage_key = models.CharField(max_length=200, unique=True)
    library_category = models.CharField(max_length=100, blank=True, default="")
    size_bytes = models.PositiveBigIntegerField()
    state = models.CharField(max_length=10, choices=State.choices, default=State.PENDING)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [models.Index(fields=("portfolio", "state"), name="tenant_asset_site_state_idx")]



class TenantImageEdit(models.Model):
    """A derived bundle with preserved source bytes and a reproducible recipe."""

    original = models.OneToOneField(TenantAsset, on_delete=models.PROTECT, related_name="image_edit")
    source = models.ForeignKey(TenantAsset, on_delete=models.PROTECT, related_name="image_derivatives")
    recipe = models.JSONField()


class TenantWorkCover(models.Model):
    """Private editorial selection. Public delivery requires a separate publication."""

    work = models.OneToOneField("portfolio.Work", on_delete=models.CASCADE, related_name="tenant_cover")
    original = models.ForeignKey(TenantAsset, on_delete=models.PROTECT, related_name="work_covers")


class TenantWorkGalleryImage(models.Model):
    """Ordered private editorial gallery; never used in public serialization."""

    work = models.ForeignKey("portfolio.Work", on_delete=models.CASCADE, related_name="tenant_gallery")
    original = models.ForeignKey(TenantAsset, on_delete=models.PROTECT, related_name="work_gallery_images")
    position = models.PositiveIntegerField()

    class Meta:
        ordering = ("position", "pk")
        constraints = [
            models.UniqueConstraint(fields=("work", "original"), name="uniq_tenant_work_gallery_asset"),
            models.UniqueConstraint(fields=("work", "position"), name="uniq_tenant_work_gallery_position"),
        ]


class TenantPublishedWorkCover(models.Model):
    """Explicit public cover selection, independent of the CMS draft."""

    work = models.OneToOneField("portfolio.Work", on_delete=models.CASCADE, related_name="tenant_published_cover")
    original = models.ForeignKey(TenantAsset, on_delete=models.PROTECT, related_name="published_work_covers")


class TenantPublishedWorkGalleryImage(models.Model):
    """Published snapshot; independent of later private editorial changes."""

    work = models.ForeignKey("portfolio.Work", on_delete=models.CASCADE, related_name="tenant_published_gallery")
    original = models.ForeignKey(TenantAsset, on_delete=models.PROTECT, related_name="published_work_gallery_images")
    position = models.PositiveIntegerField()

    class Meta:
        ordering = ("position", "pk")
        constraints = [
            models.UniqueConstraint(fields=("work", "original"), name="uniq_tenant_pub_gallery_asset"),
            models.UniqueConstraint(fields=("work", "position"), name="uniq_tenant_pub_gallery_position"),
        ]


class TenantWorkPublicationJob(models.Model):
    """Latest durable publication request for a work."""

    work = models.OneToOneField("portfolio.Work", on_delete=models.CASCADE, related_name="publication_job")
    requested_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True)
    snapshot = models.JSONField(default=dict)
    status = models.CharField(max_length=12, default="queued", choices=[
        ("queued", "Na fila"), ("running", "Processando"), ("succeeded", "Concluída"),
        ("failed", "Falhou"), ("cancelled", "Cancelada"),
    ])
    total = models.PositiveIntegerField(default=0)
    completed = models.PositiveIntegerField(default=0)
    error = models.CharField(max_length=64, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [models.Index(fields=("status", "updated_at"), name="tenant_pub_job_status_idx")]


class TenantDeliveryDay(models.Model):
    """Finalized UTC day from a trusted collector; never inferred from GA4."""
    class Channel(models.TextChoices):
        PUBLIC = "public", "Público"
        CMS = "cms", "CMS"
        PREVIEW = "preview", "Prévia"

    class Quality(models.TextChoices):
        MEASURED = "measured", "Medido"
        ESTIMATED = "estimated", "Estimado"

    portfolio = models.ForeignKey("portfolio.ArtistProfile", on_delete=models.PROTECT)
    account = models.ForeignKey(ArtistAccount, on_delete=models.PROTECT)
    day = models.DateField()
    channel = models.CharField(max_length=10, choices=Channel.choices)
    quality = models.CharField(max_length=10, choices=Quality.choices)
    bytes_delivered = models.PositiveBigIntegerField()
    requests = models.PositiveBigIntegerField()
    cache_hits = models.PositiveBigIntegerField(null=True, blank=True)
    imported_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=("portfolio", "day", "channel"), name="uniq_tenant_delivery_day"),
            models.CheckConstraint(condition=models.Q(cache_hits__isnull=True) | models.Q(cache_hits__lte=models.F("requests")), name="tenant_hits_lte_requests"),
        ]
        indexes = [models.Index(fields=("day", "account"), name="tenant_delivery_day_acct_idx")]


class TenantImageUploadJob(models.Model):
    """Durable private upload intent; its original row reserves the bundle quota."""
    id = models.UUIDField(primary_key=True, default=uuid4, editable=False)
    original = models.OneToOneField(TenantAsset, on_delete=models.PROTECT, related_name="upload_job")
    source_bytes = models.PositiveBigIntegerField()
    recipe = models.JSONField(default=dict)
    status = models.CharField(max_length=12, default="receiving", choices=[
        ("receiving", "Recebendo"), ("queued", "Na fila"), ("running", "Processando"),
        ("succeeded", "Concluída"), ("failed", "Falhou"),
    ])
    error = models.CharField(max_length=64, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [models.Index(fields=("status", "created_at"), name="tenant_img_job_status_idx")]


class TenantCloudinaryConnection(models.Model):
    """One product environment per commercial account, not per member/site."""
    account = models.OneToOneField(ArtistAccount, on_delete=models.CASCADE, related_name="cloudinary_connection")
    cloud_name = models.CharField(max_length=40, unique=True)
    encrypted_credentials = models.BinaryField(editable=False)
    usage_snapshot = models.JSONField(default=dict, blank=True)
    checked_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Cloudinary account #{self.account_id}"


class TenantCloudinaryOriginal(models.Model):
    """Private original vault; never used as a public Work or WorkImage field."""
    portfolio = models.ForeignKey("portfolio.ArtistProfile", on_delete=models.CASCADE)
    work = models.ForeignKey("portfolio.Work", on_delete=models.CASCADE, related_name="cloudinary_originals")
    reference = models.CharField(max_length=160, unique=True, editable=False)
    sha256 = models.CharField(max_length=64, editable=False)
    size = models.PositiveBigIntegerField()
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("-created_at", "-pk")
        indexes = [models.Index(fields=("portfolio", "work"), name="cloud_orig_site_work_idx")]
