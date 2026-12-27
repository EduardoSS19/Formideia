from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.contrib.auth.decorators import login_required
from django.contrib.auth.views import LoginView, LogoutView, PasswordResetDoneView, PasswordResetConfirmView, PasswordResetCompleteView, PasswordChangeView, PasswordChangeDoneView
from django.urls import reverse_lazy
from django.views.decorators.clickjacking import xframe_options_deny
from tenancy.account import account, StudioPasswordResetView
from studio_identity.views import google_start, google_callback
from tenancy.manager import platform_manager, platform_client_action, platform_invitation_action, platform_cloudinary_refresh, platform_site_analytics
from tenancy.cloudinary_account_manager import platform_cloudinary_account
from tenancy.invitations import invitation_token, invitation_accept
from django.urls import include, path, re_path

from portfolio.views import frontend, healthcheck
from studio_forms.views import public_form
from tenancy.workspace_preview import workspace_entry


urlpatterns = [
    path("admin/", admin.site.urls),
    path("entrar/", LoginView.as_view(template_name="studio_auth/login.html", next_page="/painel/"), name="studio-login"),
    path("sair/", LogoutView.as_view(next_page="/studio/"), name="studio-logout"),
    path("gestao/", platform_manager, name="platform-manager"),
    path("gestao/cloudinary/atualizar/", platform_cloudinary_refresh, name="platform-cloudinary-refresh"),
    path("gestao/cloudinary/clientes/<int:account_id>/", platform_cloudinary_account, name="platform-cloudinary-account"),
    path("gestao/sites/<int:site_id>/estatisticas/", platform_site_analytics, name="platform-site-analytics"),
    path("gestao/clientes/acao/", platform_client_action, name="platform-client-action"),
    path("gestao/convites/acao/", platform_invitation_action, name="platform-invitation-action"),
    path("conta/convite/aceitar/", invitation_accept, name="studio-invite-accept"),
    path("conta/convite/<str:token>/", invitation_token, name="studio-invite-token"),
    path("conta/", account, name="studio-account"),
    path("conta/google/iniciar/", google_start, name="studio-google-start"),
    path("conta/google/callback/", google_callback, name="studio-google-callback"),
    path("conta/recuperar/", xframe_options_deny(StudioPasswordResetView.as_view()), name="studio-reset"),
    path("conta/recuperar/enviado/", xframe_options_deny(PasswordResetDoneView.as_view(template_name="studio_auth/password.html", extra_context={"mode": "sent"})), name="studio-reset-done"),
    path("conta/redefinir/<uidb64>/<token>/", xframe_options_deny(PasswordResetConfirmView.as_view(template_name="studio_auth/password.html", extra_context={"mode": "confirm"}, success_url=reverse_lazy("studio-reset-complete"))), name="studio-reset-confirm"),
    path("conta/redefinida/", xframe_options_deny(PasswordResetCompleteView.as_view(template_name="studio_auth/password.html", extra_context={"mode": "changed"})), name="studio-reset-complete"),
    path("conta/senha/", xframe_options_deny(login_required(PasswordChangeView.as_view(template_name="studio_auth/password.html", extra_context={"mode": "change"}, success_url=reverse_lazy("studio-password-changed")), login_url="studio-login")), name="studio-password-change"),
    path("conta/senha/alterada/", xframe_options_deny(login_required(PasswordChangeDoneView.as_view(template_name="studio_auth/password.html", extra_context={"mode": "change_done"}), login_url="studio-login")), name="studio-password-changed"),
    path("api/health/", healthcheck, name="healthcheck"),
    path("api/", include("portfolio.urls")),
    path("api/studio/", include("studio_catalog.urls")),
    path("painel", frontend, name="cms-frontend"),
    path("painel/", frontend, name="cms-frontend-slash"),
    path("f/<uuid:public_id>/", public_form, name="public-form"),
    path("", workspace_entry, name="frontend"),
    # The React portfolio renderer owns artist-created pages such as /sobre and /projetos.
    # Keep API, admin, CMS, and static/media namespaces out of this catch-all.
    re_path(r"^(?!api/|admin/|entrar/?$|sair/?$|gestao(?:/|$)|conta(?:/|$)|painel/?$|static/|media/|assets/|favicon\.ico$|robots\.txt$|sitemap\.xml$).+$", frontend, name="portfolio-page"),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)