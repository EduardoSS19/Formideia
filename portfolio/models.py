from django.db import models
from django.core.validators import FileExtensionValidator, RegexValidator


class ArtistProfile(models.Model):
    id = models.BigAutoField(primary_key=True, serialize=False)
    account = models.ForeignKey(
        "tenancy.ArtistAccount",
        on_delete=models.PROTECT,
        related_name="portfolios",
        null=True,
        blank=True,
        verbose_name="conta responsável",
    )
    name = models.CharField("nome", max_length=120)
    tagline = models.CharField("frase de apresentação", max_length=255, blank=True)
    photo = models.ImageField(
        "foto enviada",
        upload_to="sobre/%Y/%m/",
        blank=True,
        validators=[FileExtensionValidator(["jpg", "jpeg", "png", "webp"])],
    )
    photo_url = models.CharField("URL alternativa da foto", max_length=500, blank=True)
    brand_image = models.ImageField("imagem da marca", upload_to="identidade/%Y/%m/", blank=True, validators=[FileExtensionValidator(["jpg", "jpeg", "png", "webp"])])
    brand_background_color = models.CharField("cor de fundo da marca", max_length=7, default="#151612", validators=[RegexValidator(r"^#[0-9A-Fa-f]{6}$", "Informe uma cor hexadecimal no formato #RRGGBB.")])
    layout_settings = models.JSONField("configurações de layout", default=dict, blank=True)
    bio = models.TextField("biografia (separe os parágrafos com linha em branco)")
    instagram_url = models.URLField("Instagram", max_length=500, blank=True)
    contact_email = models.EmailField("e-mail de contato", blank=True)
    contact_form_url = models.URLField("endpoint do formulário", max_length=500, blank=True)
    show_in_partners = models.BooleanField("exibir na página de parceiros", default=True, help_text="Permite que seu portfólio apareça na página pública de parceiros da plataforma. Você pode desativar quando quiser.")

    class Meta:
        verbose_name = "perfil do portfólio"
        verbose_name_plural = "perfil do portfólio"

    def __str__(self):
        return self.name


class LayoutRevision(models.Model):
    """A superseded published layout, scoped to one portfolio."""
    portfolio = models.ForeignKey(ArtistProfile, on_delete=models.CASCADE, related_name="layout_revisions")
    settings = models.JSONField()
    recorded_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("-recorded_at", "-pk")


class SocialLink(models.Model):
    portfolio = models.ForeignKey(
        ArtistProfile, on_delete=models.PROTECT, related_name="social_links",
        null=True, blank=True, editable=False, verbose_name="portfólio responsável",
    )
    title = models.CharField("rede social", max_length=40)
    url = models.URLField("URL", max_length=500)
    position = models.PositiveIntegerField("ordem", default=0)
    is_active = models.BooleanField("publicado", default=True)

    class Meta:
        ordering = ("position", "id")
        verbose_name = "link de rede social"
        verbose_name_plural = "links de redes sociais"

    def __str__(self):
        return self.title


class BackgroundFrame(models.Model):
    portfolio = models.ForeignKey(
        ArtistProfile, on_delete=models.PROTECT, related_name="background_frames",
        null=True, blank=True, editable=False, verbose_name="portfólio responsável",
    )
    image = models.ImageField(
        "imagem enviada",
        upload_to="fundos/%Y/%m/",
        validators=[FileExtensionValidator(["jpg", "jpeg", "png", "webp"])],
    )
    position = models.PositiveIntegerField("ordem", default=0)
    is_active = models.BooleanField("publicado", default=True)

    class Meta:
        ordering = ("position", "id")
        verbose_name = "imagem de fundo"
        verbose_name_plural = "imagens de fundo"

    def __str__(self):
        return f"Imagem de fundo {self.position + 1}"


class Category(models.Model):
    portfolio = models.ForeignKey(
        ArtistProfile, on_delete=models.PROTECT, related_name="categories",
        null=True, blank=True, editable=False, verbose_name="portfólio responsável",
    )
    ANIMATION_CHOICES = (
        ("obra", "Entrada editorial"),
        ("ceramica", "Modelagem no torno"),
        ("gravura", "Impressão na prensa"),
        ("desenho", "Traço revelado"),
        ("glitch", "Glitch"),
        ("fotografia", "Abertura de íris"),
        ("videoarte", "Varredura de tela"),
        ("suave", "Dissolver"),
        ("deslizar", "Subir suavemente"),
        ("zoom", "Aproximar"),
        ("recorte", "Abrir em cortina"),
        ("flutuar", "Flutuar"),
        ("perspectiva", "Perspectiva"),
        ("foco", "Foco gradual"),
        ("cascata", "Cascata"),
        ("pulso", "Pulso"),
        ("pincelada", "Pincelada"),
        ("nenhuma", "Sem animação"),
    )
    title = models.CharField("título", max_length=100)
    key = models.SlugField("chave", max_length=50)
    animation = models.CharField("animação", max_length=20, choices=ANIMATION_CHOICES, default="obra")
    position = models.PositiveIntegerField("ordem", default=0)
    is_active = models.BooleanField("publicada", default=True)

    class Meta:
        ordering = ("position", "id")
        verbose_name = "categoria"
        verbose_name_plural = "categorias"
        constraints = [
            models.UniqueConstraint(fields=("portfolio", "key"), name="unique_category_key_per_site"),
            models.UniqueConstraint(fields=("key",), condition=models.Q(portfolio__isnull=True), name="unique_unassigned_category_key"),
        ]

    def __str__(self):
        return self.title


class Work(models.Model):
    category = models.ForeignKey(
        Category,
        on_delete=models.CASCADE,
        related_name="works",
        verbose_name="categoria",
    )
    title = models.CharField("título", max_length=150)
    image = models.ImageField(
        "imagem enviada",
        upload_to="obras/%Y/%m/",
        blank=True,
        validators=[FileExtensionValidator(["jpg", "jpeg", "png", "webp"])],
    )
    image_url = models.CharField("URL alternativa da imagem", max_length=500, blank=True)
    image_alt = models.CharField("descrição alternativa da capa", max_length=250, blank=True)
    description = models.TextField("descrição", blank=True)
    detail = models.TextField("observações adicionais", blank=True)
    technique = models.CharField("técnica", max_length=160, blank=True)
    material = models.CharField("material", max_length=160, blank=True)
    support = models.CharField("suporte", max_length=160, blank=True)
    year = models.PositiveSmallIntegerField("ano de criação", null=True, blank=True)
    height = models.DecimalField("altura", max_digits=8, decimal_places=2, null=True, blank=True)
    width = models.DecimalField("largura", max_digits=8, decimal_places=2, null=True, blank=True)
    depth = models.DecimalField("profundidade", max_digits=8, decimal_places=2, null=True, blank=True)
    dimension_unit = models.CharField("unidade das dimensões", max_length=12, blank=True, default="cm")
    price = models.DecimalField("preço", max_digits=12, decimal_places=2, null=True, blank=True)
    currency = models.CharField("moeda", max_length=3, blank=True, default="BRL")
    availability = models.CharField(
        "disponibilidade", max_length=24, blank=True,
        choices=(("available", "Disponível"), ("sold", "Vendido"), ("reserved", "Reservado"), ("not_for_sale", "Não está à venda")),
    )
    series = models.CharField("série ou coleção", max_length=160, blank=True)
    edition = models.CharField("edição", max_length=80, blank=True)
    print_run = models.CharField("tiragem", max_length=80, blank=True)
    signed = models.BooleanField("assinada", null=True, blank=True)
    creation_location = models.CharField("local de criação", max_length=160, blank=True)
    condition = models.CharField("estado de conservação", max_length=160, blank=True)
    exhibitions = models.TextField("exposições e contexto", blank=True)
    position = models.PositiveIntegerField("ordem", default=0)
    is_active = models.BooleanField("publicada", default=True)
    is_share_image = models.BooleanField(
        "usar como imagem de compartilhamento",
        default=False,
        help_text="Esta obra será a imagem exibida quando o site for compartilhado no WhatsApp e nas redes sociais. Apenas uma obra pode ficar selecionada.",
    )

    class Meta:
        ordering = ("position", "id")
        verbose_name = "obra"
        verbose_name_plural = "obras"

    def __str__(self):
        return self.title


class WorkImage(models.Model):
    alt_text = models.CharField("descrição alternativa", max_length=250, blank=True)
    work = models.ForeignKey(
        Work,
        on_delete=models.CASCADE,
        related_name="gallery_images",
        verbose_name="obra",
    )
    image = models.ImageField(
        "imagem",
        upload_to="obras/%Y/%m/",
        validators=[FileExtensionValidator(["jpg", "jpeg", "png", "webp"])],
    )
    position = models.PositiveIntegerField("ordem", default=0)

    class Meta:
        ordering = ("position", "id")
        verbose_name = "imagem adicional da obra"
        verbose_name_plural = "imagens adicionais das obras"

    def __str__(self):
        return f"{self.work} — imagem {self.position + 1}"


class WorkVideo(models.Model):
    work = models.ForeignKey(
        Work,
        on_delete=models.CASCADE,
        related_name="youtube_videos",
        verbose_name="obra",
    )
    youtube_url = models.URLField(
        "link do YouTube",
        max_length=500,
        help_text="Cole o link do vídeo. O título e a miniatura serão buscados pela YouTube Data API.",
    )
    video_id = models.CharField("ID do vídeo", max_length=11, editable=False)
    video_title = models.CharField("título no YouTube", max_length=255, editable=False)
    thumbnail_url = models.URLField("miniatura do YouTube", max_length=500, editable=False)
    position = models.PositiveIntegerField("ordem", default=0)

    class Meta:
        ordering = ("position", "id")
        verbose_name = "vídeo do YouTube"
        verbose_name_plural = "vídeos do YouTube"

    def __str__(self):
        return f"{self.work} — vídeo {self.position + 1}"


class Reference(models.Model):
    portfolio = models.ForeignKey(
        ArtistProfile, on_delete=models.PROTECT, related_name="references",
        null=True, blank=True, editable=False, verbose_name="portfólio responsável",
    )
    title = models.CharField("título", max_length=255)
    period = models.CharField("período", max_length=100, blank=True)
    position = models.PositiveIntegerField("ordem", default=0)
    is_active = models.BooleanField("publicada", default=True)

    class Meta:
        ordering = ("position", "id")
        verbose_name = "referência"
        verbose_name_plural = "referências"

    def __str__(self):
        return self.title


class ReferenceLink(models.Model):
    reference = models.ForeignKey(
        Reference,
        on_delete=models.CASCADE,
        related_name="links",
        verbose_name="referência",
    )
    text = models.CharField("texto", max_length=255)
    url = models.URLField("URL", max_length=500)
    position = models.PositiveIntegerField("ordem", default=0)

    class Meta:
        ordering = ("position", "id")
        verbose_name = "link"
        verbose_name_plural = "links"

    def __str__(self):
        return self.text

class PortfolioCollection(models.Model):
    """Private, ordered selection of existing works; never a public share."""
    portfolio = models.ForeignKey(ArtistProfile, on_delete=models.CASCADE, related_name="curated_collections")
    title = models.CharField(max_length=120)
    introduction = models.TextField(blank=True, default="")
    work_ids = models.JSONField(default=list, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-updated_at", "-pk")
