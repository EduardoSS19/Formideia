"""Public marketing URLconf: deliberately excludes all legacy and CMS APIs."""
from django.conf import settings
from django.http import Http404, HttpResponse
from django.shortcuts import redirect
from django.urls import path
from django.utils.html import escape
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_safe

from portfolio.views import healthcheck
from studio_catalog.views import published_templates


@require_safe
@never_cache
def platform_home(request):
    # The existing React demo renderer needs the root path. Only the
    # synthetic demo parameters may enter it from the public platform.
    if request.GET:
        allowed = {"layout_preview", "studio_demo", "layout_preview_compact"}
        if (set(request.GET) <= allowed and request.GET.get("layout_preview") == "1"
                and request.GET.get("studio_demo")):
            return platform_shell(request, demo=True)
    return redirect("/studio/")


@require_safe
@never_cache
def platform_shell(request, demo=False):
    if settings.DEBUG:
        return redirect("http://127.0.0.1:5173" + request.get_full_path())
    index_file = settings.FRONTEND_DIST / "index.html"
    if not index_file.is_file():
        raise Http404("Frontend ainda não compilado.")
    html = index_file.read_text(encoding="utf-8")
    name = escape(settings.PLATFORM_NAME)
    html = html.replace("<title>Portfólio</title>", f"<title>{name}</title>", 1)
    html = html.replace("</head>", f'<meta property="og:title" content="{name}" /></head>', 1)
    if demo:
        html = html.replace("</head>", '<meta name="robots" content="noindex,nofollow" /></head>', 1)
    response = HttpResponse(html, content_type="text/html; charset=utf-8")
    if demo:
        response["X-Robots-Tag"] = "noindex, nofollow"
    return response


@require_safe
def platform_partners(request):
    # Until a verified canonical domain is used for each partner, do not
    # reuse the legacy endpoint (it builds links from the incoming host).
    from django.http import JsonResponse
    response = JsonResponse({"results": []})
    response["Cache-Control"] = "no-store"
    return response


urlpatterns = [
    path("", platform_home, name="platform-home"),
    path("studio/", platform_shell, name="platform-public-studio"),
    path("api/health/", healthcheck, name="platform-health"),
    path("api/studio/templates/", published_templates, name="platform-templates"),
    path("api/studio/partners/", platform_partners, name="platform-partners"),
]
