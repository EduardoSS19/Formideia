"""Platform management: deliberately separate from artist membership."""
from django.contrib.auth.decorators import login_required
from django.http import HttpResponseForbidden
from django.shortcuts import render, redirect
from django.contrib import messages
from django.core.management import call_command, CommandError
from django.contrib.auth import get_user_model
from django.contrib.admin.models import LogEntry, CHANGE, ADDITION
from django.contrib.contenttypes.models import ContentType
from django.db import transaction
from django import forms
from io import StringIO
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET, require_POST
from django.db.models import Count
from django.core.paginator import Paginator
from django.utils import timezone
from .usage import usage_inventory
from .delivery_metering import delivery_summary
from .cloudinary_usage import get_snapshot, refresh_snapshot, snapshot_key
from django.core.cache import cache

from portfolio.models import ArtistProfile
from studio_catalog.models import StudioTemplate
from tenancy.models import ArtistAccount, ArtistDomain, ArtistMembership, ArtistInvitation
from .invitations import issue_invitation
from .cloudinary_accounts import credentials_ready
from tenancy.models import TenantCloudinaryConnection


@require_GET
@never_cache
@login_required(login_url="studio-login")
def platform_manager(request):
    # Do not infer platform-wide access from an artist membership or is_staff.
    # Delegated platform roles can be added after explicit permission design.
    if not request.user.is_active or not request.user.is_superuser:
        return HttpResponseForbidden("Acesso restrito à gestão da plataforma.")
    accounts = ArtistAccount.objects.annotate(
        site_count=Count("portfolios", distinct=True),
        member_count=Count("memberships", distinct=True),
    ).order_by("name", "pk")
    domains = ArtistDomain.objects.select_related("portfolio").order_by("portfolio__name", "pk")
    site_rows, account_usage, totals = usage_inventory()
    delivery_sites, delivery_accounts = delivery_summary()
    cloud = get_snapshot()
    for row in site_rows:
        measured = (cloud or {}).get('sites', {}).get(row['site'].pk)
        row['cloud_usage'] = measured
        row['delivery'] = delivery_sites.get(row['site'].pk, {})
        row['measured_storage_bytes'] = row['storage_bytes'] + (measured['bytes'] if measured else 0)
    # Counts are live database inventory, never estimates from the provider bill.
    query = request.GET.get("q", "").strip()[:120]
    order = request.GET.get("sort", "storage")
    if order not in {"storage", "works", "name"}:
        order = "storage"
    rows = [row for row in site_rows if not query or query.casefold() in
            (row["site"].name + " " + (row["account"].name if row["account"] else "")).casefold()]
    if order == "storage":
        rows.sort(key=lambda row: (-row["measured_storage_bytes"], row["site"].name.casefold(), row["site"].pk))
    elif order == "works":
        rows.sort(key=lambda row: (-row["works"], row["site"].name.casefold(), row["site"].pk))
    else:
        rows.sort(key=lambda row: (row["site"].name.casefold(), row["site"].pk))
    page = Paginator(rows, 25).get_page(request.GET.get("usage_page"))
    account_rows = list(accounts[:100])
    connections = {row.account_id: row for row in TenantCloudinaryConnection.objects.filter(account_id__in=[a.pk for a in account_rows]).defer("encrypted_credentials")}
    for account in account_rows:
        account.cloud_connection = connections.get(account.pk)
        account.cloud_percent = None
        if account.cloud_connection:
            credits = account.cloud_connection.usage_snapshot.get("credits", {})
            used, limit = credits.get("used"), credits.get("limit")
            if used is not None and limit:
                account.cloud_percent = round(100 * used / limit, 1)
        usage = account_usage.get(account.pk, {})
        account.usage = usage
        account.delivery = delivery_accounts.get(account.pk, {})
        account.cloud_usage = (cloud or {}).get('accounts', {}).get(account.pk)
        account.used_bytes = usage.get("stored_bytes", 0) + usage.get("reserved_bytes", 0)
        account.quota_percent = (round(account.used_bytes * 100 / account.storage_limit_bytes)
                                 if account.storage_limit_bytes else None)
    return render(request, "studio_auth/manager.html", {
        "account_count": accounts.count(),
        "active_count": accounts.filter(is_active=True).count(),
        "portfolio_count": ArtistProfile.objects.count(),
        "domain_count": domains.count(),
        "active_domain_count": domains.filter(status=ArtistDomain.Status.ACTIVE, is_verified=True).count(),
        "member_count": ArtistMembership.objects.filter(is_active=True).count(),
        "template_count": StudioTemplate.objects.count(),
        "accounts": account_rows,
        "usage_page": page,
        "usage_totals": totals,
        "usage_query": query,
        "usage_sort": order,
        "usage_at": timezone.now(),
        "cloud": cloud,
        "cloud_credentials_ready": credentials_ready(),
        "domains": domains[:100],
        "invitations": ArtistInvitation.objects.select_related("account").order_by("-created_at")[:100],
    })


class ClientManagementForm(forms.Form):
    operation = forms.ChoiceField(choices=[("provision", "Criar site"), ("link", "Vincular proprietário")])
    email = forms.EmailField(max_length=254)
    name = forms.CharField(max_length=120, required=False)
    slug = forms.SlugField(max_length=63, required=False)
    account_id = forms.IntegerField(min_value=1, required=False)

    def clean(self):
        data = super().clean()
        if data.get("operation") == "provision":
            if not data.get("name") or not data.get("slug"):
                raise forms.ValidationError("Informe o nome e identificador do novo site.")
        elif data.get("operation") == "link" and not data.get("account_id"):
            raise forms.ValidationError("Escolha a conta existente.")
        return data


@require_POST
@never_cache
@csrf_protect
@login_required(login_url="studio-login")
def platform_client_action(request):
    if not request.user.is_active or not request.user.is_superuser:
        return HttpResponseForbidden("Acesso restrito à gestão da plataforma.")
    form = ClientManagementForm(request.POST)
    if not form.is_valid():
        messages.error(request, "Revise os campos: " + " ".join(str(error) for errors in form.errors.values() for error in errors))
        return redirect("/gestao/#clientes")
    data = form.cleaned_data
    try:
        with transaction.atomic():
            # Never grant Django staff/superuser flags through the client UI.
            users = list(get_user_model().objects.select_for_update().filter(email__iexact=data["email"], is_active=True)[:2])
            if len(users) != 1:
                raise CommandError("O e-mail deve identificar exatamente um usuário ativo já cadastrado.")
            user = users[0]
            if user.is_superuser:
                raise CommandError("Use uma conta individual de cliente, não uma conta de administração global.")
            if data["operation"] == "provision":
                call_command("provision_site", name=data["name"], slug=data["slug"], owner_email=data["email"], stdout=StringIO())
                account = ArtistAccount.objects.get(slug=data["slug"].lower())
                action = ADDITION
            else:
                account = ArtistAccount.objects.filter(pk=data["account_id"], is_active=True).first()
                if not account:
                    raise CommandError("Conta ativa não encontrada.")
                call_command("assign_artist_owner", account_slug=account.slug, owner_email=data["email"], stdout=StringIO())
                action = CHANGE
            LogEntry.objects.create(user=request.user, content_type=ContentType.objects.get_for_model(ArtistAccount),
                object_id=str(account.pk), object_repr=str(account)[:200], action_flag=action,
                change_message=f"Vínculo de proprietário para usuário #{user.pk} pelo painel de gestão.")
    except CommandError as exc:
        messages.error(request, str(exc))
    else:
        messages.success(request, "Proprietário vinculado com sucesso. O cliente pode entrar em Meus sites.")
    return redirect("/gestao/#clientes")


class InviteManagementForm(forms.Form):
    operation = forms.ChoiceField(choices=[("invite", "Convidar"), ("new", "Criar e convidar"), ("revoke", "Revogar")])
    account_id = forms.IntegerField(min_value=1, required=False)
    invitation_id = forms.IntegerField(min_value=1, required=False)
    email = forms.EmailField(max_length=254, required=False)
    role = forms.ChoiceField(choices=ArtistInvitation.Role.choices, required=False)
    name = forms.CharField(max_length=120, required=False)
    slug = forms.SlugField(max_length=63, required=False)

    def clean(self):
        data = super().clean()
        op = data.get("operation")
        if op == "revoke":
            if not data.get("invitation_id"):
                raise forms.ValidationError("Informe o convite.")
        elif not data.get("email"):
            raise forms.ValidationError("Informe o e-mail.")
        elif op == "new":
            if not data.get("name") or not data.get("slug"):
                raise forms.ValidationError("Informe o nome e identificador.")
        elif not data.get("account_id") or not data.get("role"):
            raise forms.ValidationError("Escolha conta e permissão.")
        return data


@require_POST
@never_cache
@csrf_protect
@login_required(login_url="studio-login")
def platform_invitation_action(request):
    if not request.user.is_active or not request.user.is_superuser:
        return HttpResponseForbidden("Acesso restrito à gestão da plataforma.")
    form = InviteManagementForm(request.POST)
    if not form.is_valid():
        messages.error(request, "Revise os campos do convite.")
        return redirect("/gestao/#convites")
    data = form.cleaned_data
    try:
        if data["operation"] == "revoke":
            candidate = ArtistInvitation.objects.filter(pk=data["invitation_id"]).first()
            if not candidate:
                raise CommandError("Convite não encontrado.")
            with transaction.atomic():
                ArtistAccount.objects.select_for_update().get(pk=candidate.account_id)
                changed = ArtistInvitation.objects.filter(pk=candidate.pk, accepted_at__isnull=True).update(expires_at=timezone.now())
                if not changed:
                    raise CommandError("Convite já aceito ou indisponível.")
            messages.success(request, "Convite revogado.")
            return redirect("/gestao/#convites")
        if data["operation"] == "new":
            from .management.commands.provision_site import validate_site_identity
            from .invitations import invite_origin
            from django.db import IntegrityError
            invite_origin()
            name, slug = validate_site_identity(data["name"], data["slug"])
            try:
                with transaction.atomic():
                    account = ArtistAccount.objects.create(name=name, slug=slug)
                    profile = ArtistProfile.objects.create(account=account, name=name, bio="", show_in_partners=False)
                    ArtistDomain.objects.create(portfolio=profile, subdomain=slug, status=ArtistDomain.Status.PENDING)
                    LogEntry.objects.create(user=request.user, content_type=ContentType.objects.get_for_model(ArtistAccount),
                        object_id=str(account.pk), object_repr=str(account)[:200], action_flag=ADDITION,
                        change_message="Conta criada para convite de proprietário.")
            except IntegrityError as exc:
                raise CommandError("Conta ou endereço já existe. Use o convite de conta existente.") from exc
            role = "owner"
        else:
            account = ArtistAccount.objects.filter(pk=data["account_id"], is_active=True).first()
            if not account:
                raise CommandError("Conta ativa não encontrada.")
            role = data["role"]
        invitation = issue_invitation(account, data["email"], role, request.user)
        LogEntry.objects.create(user=request.user, content_type=ContentType.objects.get_for_model(ArtistInvitation),
            object_id=str(invitation.pk), object_repr="Convite de conta", action_flag=ADDITION,
            change_message=f"Convite emitido para conta #{account.pk}; papel {role}.")
        messages.success(request, "Convite entregue ao serviço de e-mail. Válido por 72 horas.")
    except CommandError as exc:
        messages.error(request, str(exc))
    except ArtistAccount.DoesNotExist:
        messages.error(request, "Conta indisponível.")
    return redirect("/gestao/#convites")


@require_POST
@never_cache
@csrf_protect
@login_required(login_url="studio-login")
def platform_cloudinary_refresh(request):
    if not request.user.is_active or not request.user.is_superuser:
        return HttpResponseForbidden("Acesso restrito à gestão da plataforma.")
    lock = snapshot_key() + ":refresh"
    # Keep an API cooldown even after failure; repeated clicks must not
    # exhaust the provider's rate limits.
    if not cache.add(lock, True, 60):
        messages.warning(request, "Uma atualização recente está em andamento ou foi solicitada. Tente novamente em um minuto.")
        return redirect("/gestao/#cloudinary")
    try:
        refresh_snapshot()
    except Exception:
        messages.error(request, "Não foi possível atualizar o Cloudinary. Confira as credenciais, limites e conectividade. O último inventário válido foi preservado.")
    else:
        messages.success(request, "Inventário do Cloudinary atualizado. Nenhum arquivo foi alterado.")
    return redirect("/gestao/#cloudinary")


@require_GET
@never_cache
@login_required(login_url="studio-login")
def platform_site_analytics(request, site_id):
    if not request.user.is_active or not request.user.is_superuser:
        return HttpResponseForbidden("Acesso restrito à gestão da plataforma.")
    from django.shortcuts import get_object_or_404
    from .site_analytics import site_analytics_data
    site = get_object_or_404(ArtistProfile, pk=site_id)
    report = site_analytics_data(site)
    cloud = get_snapshot()
    measured = (cloud or {}).get("sites", {}).get(site.pk)
    return render(request, "studio_auth/site_analytics.html", {
        "site":site, "report":report, "cloud_usage":measured,
        "cloud_at":(cloud or {}).get("at"),
    })
