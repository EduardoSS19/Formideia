import json
import logging
from html import escape
from smtplib import SMTPException

from config.client_ip import client_ip
from django.conf import settings
from django.core import signing
from django.core.exceptions import ValidationError
from django.core.signing import BadSignature, SignatureExpired
from django.core.mail import EmailMultiAlternatives
from django.core.cache import cache
from django.utils.crypto import salted_hmac
from django.template.loader import render_to_string
from django.core.exceptions import RequestDataTooBig
from django.core.validators import validate_email
from django.db.models import Prefetch, Q
from django.http import FileResponse, Http404, HttpResponse, JsonResponse
from django.http.request import split_domain_port
from django.shortcuts import redirect
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_POST

from config.platform_hosts import is_platform_root_host
from .models import ArtistProfile, BackgroundFrame, Category, Reference, SocialLink, Work
from .tenant_content import legacy_cms_allowed, public_profile, public_queryset
from tenancy.public_media import work_cover_urls, work_gallery_urls


from .layout_settings import normalize_layout_settings


logger = logging.getLogger(__name__)


def _otimizada(url, largura, extra=""):
    """Pede ao Cloudinary uma versão leve: formato moderno, qualidade automática e
    largura limitada. O arquivo original continua intacto no Cloudinary."""
    marcador = "/upload/"
    if "res.cloudinary.com" not in url or marcador not in url:
        return url
    antes, depois = url.split(marcador, 1)
    if depois.startswith(("f_", "q_", "w_", "c_")):
        return url
    efeitos = f",{extra}" if extra else ""
    return f"{antes}{marcador}f_auto,q_auto,w_{largura}{efeitos}/{depois}"


def _image_url(uploaded_image, fallback, largura=1400):
    if uploaded_image:
        return _otimizada(uploaded_image.url, largura)

    image_url = fallback
    if image_url.startswith("/") and not image_url.startswith(("/static/", "/media/")):
        return f"/static{image_url}"
    return image_url


def _work_data(work, public_cover="", public_gallery=()):
    cover = public_cover or (_image_url(work.image, work.image_url) if work.image or work.image_url else "")
    images = [cover] if cover else []
    images.extend(_otimizada(image.image.url, 1400) for image in work.gallery_images.all())
    images.extend(url for url in public_gallery if url not in images)

    media = []
    if cover:
        media.append((-1, 0, {
            "tipo": "imagem",
            "src": cover,
            "alt": work.image_alt,
        }))

    media.extend(
        (
            image.position,
            image.pk,
            {"tipo": "imagem", "src": _otimizada(image.image.url, 1400), "alt": image.alt_text},
        )
        for image in work.gallery_images.all()
    )
    media.extend(
        (position, 0, {"tipo": "imagem", "src": url, "alt": ""})
        for position, url in enumerate(public_gallery) if url != cover
    )
    media.extend(
        (
            video.position,
            video.pk,
            {
                "tipo": "youtube",
                "videoId": video.video_id,
                "titulo": video.video_title,
                "miniatura": video.thumbnail_url,
            },
        )
        for video in work.youtube_videos.all()
    )

    return {
        "titulo": work.title,
        "image_alt": work.image_alt,
        "imagem": images[0] if images else "",
        "imagens": images,
        "midias": [item[2] for item in sorted(media, key=lambda item: (item[0], item[1]))],
        "descricao": work.description,
        "detalhe": work.detail,
        "fichaTecnica": {
            "tecnica": work.technique,
            "material": work.material,
            "suporte": work.support,
            "ano": work.year,
            "dimensoes": {
                "altura": str(work.height) if work.height is not None else "",
                "largura": str(work.width) if work.width is not None else "",
                "profundidade": str(work.depth) if work.depth is not None else "",
                "unidade": work.dimension_unit or "cm",
            },
            "preco": str(work.price) if work.price is not None else "",
            "moeda": work.currency or "BRL",
            "disponibilidade": work.get_availability_display() if work.availability else "",
            "serie": work.series,
            "edicao": work.edition,
            "tiragem": work.print_run,
            "assinada": work.signed,
            "localCriacao": work.creation_location,
            "conservacao": work.condition,
            "exposicoes": work.exhibitions,
        },
    }


@require_GET
@ensure_csrf_cookie
def portfolio_data(request, *, private_design_preview=False):
    if getattr(request, "tenant_portfolio", None) is not None and ("preview_token" in request.GET or "category_preview_token" in request.GET):
        return JsonResponse({"erro": "Prévia privada indisponível neste domínio."}, status=403)
    preview_work = None
    category_preview = None
    preview_category = None
    category_preview_token = request.GET.get("category_preview_token")
    if category_preview_token:
        try:
            category_preview = signing.loads(
                category_preview_token,
                salt="portfolio.category-order-preview",
                max_age=600,
            )
            preview_category = public_queryset(request, Category).get(pk=category_preview.get("category"), is_active=True)
            current_ids = set(public_queryset(request, Work).filter(category=preview_category).values_list("pk", flat=True))
            preview_ids = category_preview.get("work_ids")
            if not isinstance(preview_ids, list) or set(preview_ids) != current_ids or len(preview_ids) != len(current_ids):
                raise ValueError("invalid category order")
        except (BadSignature, SignatureExpired, Category.DoesNotExist, ValueError, TypeError):
            return JsonResponse({"erro": "Esta prévia expirou ou não é mais válida. Gere outro link pelo painel."}, status=403)

    preview_token = request.GET.get("preview_token")
    if preview_token:
        if not legacy_cms_allowed(request.user):
            return JsonResponse({"erro": "Prévia disponível apenas para a equipe."}, status=403)
        try:
            preview_payload = signing.loads(
                preview_token,
                salt="portfolio.work-preview",
                max_age=600,
            )
        except (BadSignature, SignatureExpired):
            return JsonResponse({"erro": "Este link de prévia expirou. Gere outro pelo painel."}, status=403)
        if preview_payload.get("user") != request.user.pk:
            return JsonResponse({"erro": "Este link de prévia pertence a outro usuário."}, status=403)
        preview_work = public_queryset(request, Work).filter(pk=preview_payload.get("work")).first()
        if not preview_work:
            return JsonResponse({"erro": "A obra desta prévia não existe mais."}, status=404)

    works_queryset = public_queryset(request, Work).filter(is_active=True)
    categories_queryset = public_queryset(request, Category).filter(is_active=True, works__is_active=True).distinct()
    if preview_work:
        # A prévia do CMS é uma página isolada: não mistura a obra selecionada
        # com outras obras da categoria nem com o restante do portfólio.
        works_queryset = public_queryset(request, Work).filter(pk=preview_work.pk)
        categories_queryset = public_queryset(request, Category).filter(pk=preview_work.category_id)
    elif preview_category:
        # A prévia de ordenação deve mostrar somente a categoria reorganizada,
        # e não a página inteira do portfólio.
        categories_queryset = public_queryset(request, Category).filter(pk=preview_category.pk)

    categories = categories_queryset.prefetch_related(
        Prefetch(
            "works",
            queryset=works_queryset.prefetch_related("gallery_images", "youtube_videos"),
        )
    )
    references = public_queryset(request, Reference).filter(is_active=True).prefetch_related("links")
    profile = public_profile(request)
    public_works = [work for category in categories for work in category.works.all()]
    use_public_media = settings.TENANT_PUBLIC_MEDIA_HOST and not (preview_token or category_preview_token)
    covers = work_cover_urls(profile, public_works) if use_public_media else {}
    galleries = work_gallery_urls(profile, public_works) if use_public_media else {}
    if private_design_preview:
        from tenancy.design_preview_media import private_work_urls
        private_covers, private_galleries = private_work_urls(profile, public_works)
        covers.update(private_covers)
        galleries.update(private_galleries)
    frames = public_queryset(request, BackgroundFrame).filter(is_active=True)
    social_links = public_queryset(request, SocialLink).filter(is_active=True)

    payload = {
            "sobre": (
                {
                    "nome": profile.name,
                    "frase": profile.tagline,
                    "foto": _image_url(profile.photo, profile.photo_url, 1000),
                    "instagram": profile.instagram_url,
                    "email": profile.contact_email,
                    "formulario": profile.contact_form_url,
                    # Mantém as quebras simples e os parágrafos exatamente como
                    # foram escritos no painel. O frontend usa white-space: pre-line.
                    "bio": profile.bio.replace("\r\n", "\n").replace("\r", "\n"),
                }
                if profile
                else None
            ),
            "frames": [_otimizada(frame.image.url, 900, "e_saturation:-35") for frame in frames],
            "marca": _image_url(profile.brand_image, "", 300) if profile and profile.brand_image else "",
            "layout": normalize_layout_settings(profile.layout_settings if profile else {}, legacy_profile=bool(profile) and getattr(request, "tenant_portfolio", None) is None),
            "redes": [
                {"titulo": social.title, "url": social.url}
                for social in social_links
            ],
            "categorias": [
                {
                    "titulo": category.title,
                    "chave": category.key,
                    "animacao": category.animation,
                    "obras": [
                        _work_data(work, covers.get(work.pk, ""), galleries.get(work.pk, ())) for work in (
                            sorted(category.works.all(), key=lambda work: category_preview["work_ids"].index(work.pk))
                            if category_preview and category.pk == category_preview["category"]
                            else category.works.all()
                        )
                    ],
                }
                for category in categories
            ],
            "referencias": [
                {
                    "titulo": reference.title,
                    "periodo": reference.period,
                    "links": [
                        {"texto": link.text, "url": link.url}
                        for link in reference.links.all()
                    ],
                }
                for reference in references
            ],
        }
    if preview_work:
        payload["preview"] = {"id": preview_work.pk, "titulo": preview_work.title}
    elif category_preview:
        payload["preview"] = {"category": True, "titulo": f"Organização: {preview_category.title}"}
    response = JsonResponse(payload)
    if getattr(request, "tenant_portfolio", None) is not None or preview_work or preview_category:
        response["Cache-Control"] = "private, no-store"
    return response


def _contact_quota(key, limit, seconds):
    cache.add(key, 0, timeout=seconds)
    return cache.incr(key) <= limit


def _release_contact_lock(key):
    try:
        cache.delete(key)
    except Exception:
        logger.warning("Contact lock could not be released.")


@require_POST
def contact(request):
    try:
        if int(request.META.get("CONTENT_LENGTH") or 0) > 65536 or (request.content_type == "application/json" and len(request.body) > 65536):
            return JsonResponse({"erro": "Dados enviados muito extensos."}, status=413)
    except (ValueError, RequestDataTooBig):
        return JsonResponse({"erro": "Dados enviados muito extensos."}, status=413)
    if request.content_type not in {"application/json", "application/x-www-form-urlencoded", "multipart/form-data"}:
        return JsonResponse({"erro": "Formato inválido."}, status=415)
    if request.FILES:
        return JsonResponse({"erro": "Anexos não são aceitos."}, status=400)
    try:
        if request.content_type == "application/json":
            data = json.loads(request.body)
        else:
            data = request.POST
    except (json.JSONDecodeError, UnicodeDecodeError):
        return JsonResponse({"erro": "Não foi possível ler os dados enviados."}, status=400)

    if not isinstance(data, dict) and not hasattr(data, "get"):
        return JsonResponse({"erro": "Os dados enviados são inválidos."}, status=400)

    if str(data.get("website", "")).strip():
        return JsonResponse({"status": "ok"})

    if any(not isinstance(data.get(key, ""), str) for key in ("nome", "email", "assunto", "mensagem", "telefone")):
        return JsonResponse({"erro": "Os dados enviados são inválidos."}, status=400)
    nome = " ".join(data.get("nome", "").splitlines()).strip()
    email = str(data.get("email", "")).strip()
    assunto = " ".join(str(data.get("assunto", "")).splitlines()).strip()
    mensagem = data.get("mensagem", "").strip()
    telefone = " ".join(data.get("telefone", "").splitlines()).strip()
    if len(telefone) > 80 or any("\x00" in value for value in (nome, email, assunto, mensagem, telefone)):
        return JsonResponse({"erro": "Os dados enviados são inválidos."}, status=400)

    if not nome or len(nome) > 120:
        return JsonResponse({"erro": "Informe um nome com até 120 caracteres."}, status=400)
    if not email or len(email) > 254:
        return JsonResponse({"erro": "Informe um endereço de e-mail válido."}, status=400)
    try:
        validate_email(email)
    except ValidationError:
        return JsonResponse({"erro": "Informe um endereço de e-mail válido."}, status=400)
    if len(assunto) > 160:
        return JsonResponse({"erro": "O assunto deve ter até 160 caracteres."}, status=400)
    if not mensagem or len(mensagem) > 10000:
        return JsonResponse({"erro": "A mensagem deve ter entre 1 e 10.000 caracteres."}, status=400)

    profile = public_profile(request)
    if not profile or not profile.contact_email:
        logger.warning("Contato não enviado: e-mail de destino não configurado no perfil.")
        return JsonResponse({"erro": "O contato está temporariamente indisponível."}, status=503)

    if settings.EMAIL_BACKEND.endswith("smtp.EmailBackend") and (
        not settings.EMAIL_HOST or not settings.DEFAULT_FROM_EMAIL
    ):
        logger.error("Contato não enviado: configuração SMTP incompleta.")
        return JsonResponse({"erro": "O envio de e-mail está temporariamente indisponível."}, status=503)

    # Never trust client-provided forwarding headers or destination addresses.
    # Store only keyed hashes in the cache, scoped to the resolved site.
    scope = str(profile.pk)
    sender = salted_hmac("contact-sender", email.lower()).hexdigest()
    address = salted_hmac("contact-address", client_ip(request)).hexdigest()
    fingerprint = salted_hmac("contact-message", json.dumps([scope, email.lower(), assunto, mensagem], ensure_ascii=False)).hexdigest()
    duplicate_key = "contact:duplicate:" + fingerprint
    try:
        if cache.get(duplicate_key) == "sent":
            return JsonResponse({"status": "ok"})
        if not all((
            _contact_quota("contact:sender:" + scope + ":" + sender, 5, 600),
            _contact_quota("contact:address:" + scope + ":" + address, 30, 600),
            _contact_quota("contact:site:" + scope, 60, 3600),
        )) or not cache.add(duplicate_key, "sending", timeout=120):
            response = JsonResponse({"erro": "Muitas tentativas. Aguarde antes de enviar novamente."}, status=429)
            response["Retry-After"] = "600"
            return response
    except Exception:
        logger.warning("Contact anti-abuse cache unavailable.")
        return JsonResponse({"erro": "O contato está temporariamente indisponível."}, status=503)

    titulo = assunto or f"Mensagem de {nome}"
    corpo = (
        f"Nome: {nome}\n"
        f"E-mail: {email}\n"
        f"Assunto: {assunto or 'Não informado'}\n"
        f"Telefone: {telefone or 'Não informado'}\n\n"
        f"Mensagem:\n{mensagem}"
    )
    mensagem_email = EmailMultiAlternatives(
        subject=f"Contato pelo site: {titulo}",
        body=corpo,
        from_email=settings.DEFAULT_FROM_EMAIL,
        to=[profile.contact_email],
        reply_to=[email],
    )

    try:
        mensagem_email.attach_alternative(render_to_string("portfolio/contact_email.html", {
            "site_name": profile.name, "name": nome, "email": email, "phone": telefone,
            "subject": assunto or "Não informado", "message": mensagem,
        }), "text/html")
        enviada = mensagem_email.send(fail_silently=False)
    except (OSError, SMTPException, ValueError):
        _release_contact_lock(duplicate_key)
        logger.exception("Falha ao enviar mensagem recebida pelo formulário de contato.")
        return JsonResponse({"erro": "Não foi possível enviar a mensagem agora."}, status=503)

    if enviada != 1:
        _release_contact_lock(duplicate_key)
        logger.error("O backend de e-mail não confirmou o envio da mensagem de contato.")
        return JsonResponse({"erro": "Não foi possível enviar a mensagem agora."}, status=503)

    try:
        cache.set(duplicate_key, "sent", timeout=120)
    except Exception:
        logger.warning("Contact duplicate marker could not be saved.")
    return JsonResponse({"status": "ok"})


@require_GET
def healthcheck(request):
    return JsonResponse({"status": "ok"})


def _is_platform_root_request(request):
    host, _ = split_domain_port(request.get_host())
    return is_platform_root_host(host, settings.PLATFORM_ROOT_DOMAIN)


def _platform_private_shell(request):
    """Serve the SPA shell for the platform panel without legacy metadata."""
    if settings.DEBUG:
        query = request.META.get("QUERY_STRING", "")
        return redirect(f"http://127.0.0.1:5173{request.path}{'?' + query if query else ''}")
    index_file = settings.FRONTEND_DIST / "index.html"
    if not index_file.is_file():
        raise Http404("Frontend ainda não compilado.")
    html = index_file.read_text(encoding="utf-8")
    name = escape(settings.PLATFORM_NAME)
    html = html.replace("<title>Portfólio</title>", f"<title>{name}</title>", 1)
    html = html.replace("</head>", '<meta name="robots" content="noindex,nofollow" /></head>', 1)
    response = HttpResponse(html, content_type="text/html; charset=utf-8")
    response["Cache-Control"] = "private, no-store"
    response["X-Robots-Tag"] = "noindex, nofollow"
    response["Referrer-Policy"] = "no-referrer"
    return response


def _validate_private_preview(request):
    """Show a tenant preview only after checking membership on every request."""
    from .tenant_content import PortfolioContent
    from django.core.exceptions import PermissionDenied
    if getattr(request, "tenant_portfolio", None) is not None or not request.GET.get("layout_preview"):
        raise Http404("Prévia indisponível.")
    preview_site = request.GET.get("tenant_preview")
    try:
        if not preview_site.isascii() or not preview_site.isdecimal() or len(preview_site) > 18:
            raise ValueError
        PortfolioContent.for_member(request.user, int(preview_site))
    except (AttributeError, ValueError, PermissionDenied):
        raise Http404("Prévia indisponível.")


def _platform_frontend(request):
    path = request.path.rstrip("/") or "/"
    if path == "/":
        if request.GET.get("tenant_preview") is not None:
            _validate_private_preview(request)
            return _platform_private_shell(request)
        from config.platform_public_urls import platform_home
        return platform_home(request)
    if path == "/studio":
        from config.platform_public_urls import platform_shell
        return platform_shell(request)
    if path == "/painel":
        if request.GET.get("workspace") != "sites":
            return redirect("/painel/?workspace=sites")
        return _platform_private_shell(request)
    raise Http404("Recurso indisponível neste domínio.")


@require_GET
def frontend(request):
    if _is_platform_root_request(request):
        return _platform_frontend(request)
    # Never use legacy HTML metadata for a private preview, even on the
    # legacy host. The API independently checks membership on every request.
    if request.path.rstrip('/') == '/painel' and request.user.is_authenticated and not legacy_cms_allowed(request.user) and request.GET.get('workspace') != 'sites':
        return redirect('/painel/?workspace=sites')
    if request.path.rstrip("/") == "/painel" and request.GET.get("workspace") == "sites":
        from django.views.decorators.cache import add_never_cache_headers
        if settings.DEBUG:
            response = redirect(f"http://127.0.0.1:5173{request.path}?{request.META.get('QUERY_STRING', '')}")
        else:
            index_file = settings.FRONTEND_DIST / "index.html"
            if not index_file.is_file():
                raise Http404("Frontend ainda não compilado.")
            html = index_file.read_text(encoding="utf-8").replace("</head>", '<meta name="robots" content="noindex,nofollow" /></head>', 1)
            response = HttpResponse(html, content_type="text/html; charset=utf-8")
        add_never_cache_headers(response)
        response["X-Robots-Tag"] = "noindex, nofollow"
        response["Referrer-Policy"] = "no-referrer"
        return response
    if request.GET.get("tenant_preview") is not None:
        from django.views.decorators.cache import add_never_cache_headers
        _validate_private_preview(request)
        if settings.DEBUG:
            response = redirect(f"http://127.0.0.1:5173{request.path}?{request.META.get('QUERY_STRING', '')}")
        else:
            index_file = settings.FRONTEND_DIST / "index.html"
            if not index_file.is_file():
                raise Http404("Frontend ainda não compilado.")
            html = index_file.read_text(encoding="utf-8").replace("</head>", '<meta name="robots" content="noindex,nofollow" /></head>', 1)
            response = HttpResponse(html, content_type="text/html; charset=utf-8")
        add_never_cache_headers(response)
        response["X-Robots-Tag"] = "noindex, nofollow"
        response["Referrer-Policy"] = "no-referrer"
        return response
    if settings.DEBUG:
        return redirect(f"http://127.0.0.1:5173{request.path}{request.META.get('QUERY_STRING') and '?' + request.META['QUERY_STRING'] or ''}")

    index_file = settings.FRONTEND_DIST / "index.html"
    if not index_file.is_file():
        raise Http404("Frontend ainda não compilado.")
    html = index_file.read_text(encoding="utf-8")
    profile = public_profile(request)
    obra_destaque = (
        public_queryset(request, Work).filter(
            is_share_image=True,
            is_active=True,
            category__is_active=True,
        )
        .select_related("category")
        .first()
    )

    titulo = profile.name if profile and profile.name else "Luli Becker"
    descricao = "Portfólio digital"

    imagem = ""
    if obra_destaque:
        imagem = _image_url(obra_destaque.image, obra_destaque.image_url, 1200)
    if not imagem and profile:
        imagem = _image_url(profile.photo, profile.photo_url, 1200)
    # Only published pages may contribute social metadata. Leave the legacy
    # homepage defaults unchanged until the owner explicitly edits them.
    schema = profile.layout_settings.get("page_schema") if profile and isinstance(profile.layout_settings, dict) else None
    pages = schema.get("pages", []) if isinstance(schema, dict) else []
    slug = request.path.strip("/")
    page = next((item for index, item in enumerate(pages)
                 if item.get("published", True) and (item.get("slug") == slug or (not slug and index == 0))), None)
    seo = (page.get("seo") or {}) if page else {}
    if not slug and profile and isinstance(profile.layout_settings, dict):
        seo = {**(profile.layout_settings.get("home_seo") or {}), **seo}
    titulo = seo.get("title") or titulo
    descricao = seo.get("description") or descricao
    imagem = seo.get("image_url") or imagem
    if imagem:
        imagem = request.build_absolute_uri(imagem)

    tags = [
        f'<meta name="description" content="{escape(descricao, quote=True)}" />',
        '<meta property="og:type" content="website" />',
        f'<meta property="og:url" content="{escape(request.build_absolute_uri(request.path), quote=True)}" />',
        f'<meta property="og:title" content="{escape(titulo, quote=True)}" />',
        f'<meta property="og:description" content="{escape(descricao, quote=True)}" />',
        '<meta name="twitter:card" content="summary_large_image" />',
        f'<meta name="twitter:title" content="{escape(titulo, quote=True)}" />',
        f'<meta name="twitter:description" content="{escape(descricao, quote=True)}" />',
    ]
    if profile and profile.brand_image:
        try:
            favicon_url = request.build_absolute_uri(profile.brand_image.url)
        except (ValueError, OSError):
            favicon_url = ""
        if favicon_url:
            tags.append('<link rel="icon" href="' + escape(favicon_url, quote=True) + '" />')

    if imagem:
        tags.extend([
            f'<meta property="og:image" content="{escape(imagem, quote=True)}" />',
            f'<meta property="og:image:alt" content="{escape(titulo, quote=True)}" />',
            f'<meta name="twitter:image" content="{escape(imagem, quote=True)}" />',
        ])

    # Redes sociais leem o HTML inicial e não executam o React; por isso os
    # metadados são montados no Django antes de entregar o index do frontend.
    html = html.replace("</head>", "\n    " + "\n    ".join(tags) + "\n  </head>", 1)
    if '<title>Portfólio</title>' in html:
        html = html.replace('<title>Portfólio</title>', f'<title>{escape(titulo)}</title>', 1)
    response = HttpResponse(html, content_type="text/html; charset=utf-8")
    if getattr(request, "tenant_portfolio", None) is not None:
        response["Cache-Control"] = "private, no-store"
    return response
