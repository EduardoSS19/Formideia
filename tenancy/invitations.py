"""Single-use emailed invitations. Possession of the token proves email access.

Existing users must authenticate; new users choose their own credentials.
No staff privileges are granted and no existing membership is overwritten.
"""
import re
import secrets
from datetime import timedelta
from hashlib import sha256
from urllib.parse import urlsplit

from django import forms
from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.forms import UserCreationForm
from django.core.mail import send_mail
from django.core.management.base import CommandError
from django.db import IntegrityError, connection, transaction
from django.shortcuts import redirect, render
from django.urls import reverse
from django.utils import timezone
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.http import require_http_methods, require_GET
from django.views.decorators.clickjacking import xframe_options_deny

from config.platform_hosts import is_platform_root_host

from .models import ArtistAccount, ArtistInvitation, ArtistMembership

SESSION_KEY = "studio_invite_digest"
TOKEN = re.compile(r"[A-Za-z0-9_-]{43}")


def invite_origin():
    origin = settings.STUDIO_PASSWORD_RESET_ORIGIN.rstrip("/")
    parsed = urlsplit(origin)
    if (parsed.scheme not in (("http", "https") if settings.DEBUG else ("https",))
            or not parsed.hostname or parsed.username or parsed.password
            or parsed.path or parsed.query or parsed.fragment):
        raise CommandError("Configure uma origem segura para os convites.")
    if (is_platform_root_host(parsed.hostname, settings.PLATFORM_ROOT_DOMAIN)
            and not getattr(settings, "PLATFORM_PUBLIC_HOST_ENABLED", False)):
        raise CommandError(
            "O domínio da plataforma está desativado. Ative PLATFORM_PUBLIC_HOST_ENABLED "
            "ou use a origem atual do Studio em STUDIO_PASSWORD_RESET_ORIGIN."
        )
    return origin


def issue_invitation(account, email, role, operator):
    origin = invite_origin()
    email = email.strip().lower()
    if role not in ArtistInvitation.Role.values:
        raise CommandError("Permissão inválida.")
    with transaction.atomic():
        account = ArtistAccount.objects.select_for_update().get(pk=account.pk, is_active=True)
        if ArtistMembership.objects.filter(account=account, user__email__iexact=email).exists():
            raise CommandError("Já existe um vínculo para esse e-mail. Revise a conta existente.")
        if role == "owner" and ArtistMembership.objects.filter(account=account, role="owner", is_active=True).exists():
            raise CommandError("A conta já possui proprietário ativo.")
        # Reissuing a pending invitation invalidates the previous link.
        pending = ArtistInvitation.objects.filter(account=account, email__iexact=email, accepted_at__isnull=True)
        pending.delete()
        token = secrets.token_urlsafe(32)
        invitation = ArtistInvitation.objects.create(account=account, email=email, role=role,
            token_hash=sha256(token.encode()).hexdigest(), invited_by=operator,
            expires_at=timezone.now()+timedelta(days=3))
    url = origin + reverse("studio-invite-token", kwargs={"token":token})
    try:
        sent = send_mail("Seu convite para o Studio", 
            f"Você foi convidado para acessar {account.name} no Studio.\n\n"
            f"Abra o link para aceitar o convite e acessar seu espaço de trabalho:\n{url}\n\n"
            "Este link é pessoal, expira em 72 horas e só pode ser utilizado uma vez. "
            "Se não esperava este convite, ignore a mensagem.",
            settings.DEFAULT_FROM_EMAIL, [email], fail_silently=False)
    except Exception as exc:
        # Never expose credentials, tokens or provider errors in UI.
        raise CommandError("Convite registrado, mas o envio não foi confirmado. Reenvie para gerar um novo link.") from exc
    if sent != 1:
        raise CommandError("Convite registrado, mas o envio não foi confirmado. Reenvie para gerar um novo link.")
    return invitation


@require_GET
@never_cache
@xframe_options_deny
def invitation_token(request, token):
    if TOKEN.fullmatch(token):
        request.session[SESSION_KEY] = sha256(token.encode()).hexdigest()
    else:
        request.session.pop(SESSION_KEY, None)
    response = redirect("studio-invite-accept")
    response["Referrer-Policy"] = "no-referrer"
    return response


class InvitationSignupForm(UserCreationForm):
    class Meta(UserCreationForm.Meta):
        model = get_user_model()
        fields = ("username",)


def pending_invite(digest):
    if not isinstance(digest, str) or not re.fullmatch(r"[0-9a-f]{64}", digest):
        return None
    return ArtistInvitation.objects.select_related("account").filter(
        token_hash=digest, accepted_at__isnull=True, expires_at__gt=timezone.now(),
        account__is_active=True).first()


@require_http_methods(["GET", "POST"])
@never_cache
@csrf_protect
@xframe_options_deny
def invitation_accept(request):
    digest = request.session.get(SESSION_KEY)
    invitation = pending_invite(digest)
    context = {"invitation": invitation}
    if invitation:
        User = get_user_model()
        matching = User.objects.filter(email__iexact=invitation.email)
        context["existing"] = matching.exists()
        context["wrong_account"] = request.user.is_authenticated and (
            not request.user.is_active or request.user.email.lower() != invitation.email.lower()
            or request.user.is_superuser or matching.count() != 1)
        context["form"] = InvitationSignupForm(request.POST or None)
        if request.method == "POST" and not context["wrong_account"]:
            try:
                with transaction.atomic():
                    # Serialize concurrent signup attempts for the same email across accounts.
                    # PostgreSQL is the production database; SQLite serializes writes.
                    if connection.vendor == 'postgresql':
                        email_lock = int.from_bytes(sha256(invitation.email.lower().encode()).digest()[:8], 'big', signed=True)
                        with connection.cursor() as cursor:
                            cursor.execute('SELECT pg_advisory_xact_lock(%s)', [email_lock])
                    # Lock account before invitation, matching the issuer's lock order.
                    account = ArtistAccount.objects.select_for_update().get(pk=invitation.account_id, is_active=True)
                    current = ArtistInvitation.objects.select_for_update().filter(pk=invitation.pk,
                        token_hash=digest, accepted_at__isnull=True, expires_at__gt=timezone.now()).first()
                    if not current:
                        raise CommandError("Este convite não está mais disponível.")
                    users = list(User.objects.select_for_update().filter(email__iexact=current.email)[:2])
                    if len(users) > 1:
                        raise CommandError("Não foi possível identificar uma conta única. Procure a equipe.")
                    if request.user.is_authenticated:
                        if len(users)!=1 or users[0].pk!=request.user.pk or not users[0].is_active or users[0].is_superuser:
                            raise CommandError("Entre com a conta convidada.")
                        user = users[0]
                    elif users:
                        raise CommandError("Entre com seu usuário existente para aceitar.")
                    else:
                        if not context["form"].is_valid():
                            raise CommandError("Confira os dados de cadastro.")
                        user = context["form"].save(commit=False)
                        user.email = current.email
                        user.is_staff = user.is_superuser = False
                        user.save()
                    if ArtistMembership.objects.filter(account=account,user=user).exists():
                        raise CommandError("Já existe um vínculo. Procure a equipe para alterá-lo.")
                    if current.role=="owner" and ArtistMembership.objects.filter(account=account,role="owner",is_active=True).exists():
                        raise CommandError("Esta conta já possui proprietário.")
                    ArtistMembership.objects.create(account=account,user=user,role=current.role)
                    current.accepted_at=timezone.now()
                    current.save(update_fields=["accepted_at"])
                request.session.pop(SESSION_KEY,None)
                return redirect("/painel/?workspace=sites" if request.user.is_authenticated else
                    "/entrar/?next=/painel/%3Fworkspace%3Dsites")
            except (CommandError, ArtistAccount.DoesNotExist) as exc:
                context["error"] = str(exc) if isinstance(exc,CommandError) else "Conta indisponível."
            except IntegrityError:
                context["error"] = "Não foi possível concluir o cadastro. Revise o usuário e tente novamente."
    response = render(request,"studio_auth/invitation.html",context)
    # The token has already been exchanged for session state. Allow only
    # same-origin referrers so HTTPS form submissions pass Django CSRF checks.
    response["Referrer-Policy"] = "same-origin"
    return response
