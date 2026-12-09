"""Superuser-only credential verification and metrics; no account provisioning."""
from django import forms
from django.conf import settings
from django.contrib import messages
from django.contrib.admin.models import LogEntry, CHANGE
from django.contrib.auth.decorators import login_required
from django.contrib.contenttypes.models import ContentType
from django.core.cache import cache
from django.db import transaction, IntegrityError
from django.http import HttpResponseForbidden
from django.shortcuts import redirect, get_object_or_404
from django.utils import timezone
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.debug import sensitive_post_parameters, sensitive_variables
from django.views.decorators.http import require_POST

from .models import ArtistAccount, TenantCloudinaryConnection
from .cloudinary_accounts import CloudinaryConnectionError, seal, unseal, query_usage, credentials_ready


class ConnectionForm(forms.Form):
    cloud_name=forms.RegexField(regex=r"^[a-z0-9_-]{1,40}$",max_length=40)
    api_key=forms.RegexField(regex=r"^[A-Za-z0-9_-]{1,128}$",max_length=128,widget=forms.PasswordInput)
    api_secret=forms.RegexField(regex=r"^[A-Za-z0-9_-]{1,256}$",max_length=256,widget=forms.PasswordInput)


@sensitive_post_parameters("api_key","api_secret")
@require_POST
@never_cache
@csrf_protect
@login_required(login_url="studio-login")
@sensitive_variables("form","data","existing","encrypted","credentials","connection","locked")
def platform_cloudinary_account(request,account_id):
    if not request.user.is_active or not request.user.is_superuser:
        return HttpResponseForbidden("Acesso restrito à gestão da plataforma.")
    account=get_object_or_404(ArtistAccount,pk=account_id,is_active=True)
    dest=f"/gestao/#cloudinary-account-{account.pk}"
    operation=request.POST.get("operation")
    if operation not in ("save","refresh") or not credentials_ready():
        messages.error(request,"Configure a chave de criptografia ou revise a operação.")
        return redirect(dest)
    existing=TenantCloudinaryConnection.objects.filter(account=account).first()
    if not cache.add(f"tenant-cloudinary-account-refresh:{account.pk}",True,60):
        messages.warning(request,"Aguarde um minuto entre consultas.")
        return redirect(dest)
    try:
        if operation=="save":
            form=ConnectionForm(request.POST)
            if not form.is_valid():
                raise CloudinaryConnectionError
            data=form.cleaned_data
            cloud=data["cloud_name"]
            shared=(settings.CLOUDINARY_STORAGE or {}).get("CLOUD_NAME")
            if cloud==shared or (existing and existing.cloud_name!=cloud) or TenantCloudinaryConnection.objects.filter(cloud_name=cloud).exclude(account=account).exists():
                messages.error(request,"Ambiente compartilhado, já vinculado ou diferente do ambiente atual. Não é permitida migração por este formulário.")
                return redirect(dest)
            encrypted=seal(account.pk,cloud,data["api_key"],data["api_secret"])
            credentials=(data["api_key"],data["api_secret"])
        else:
            if existing is None:
                raise CloudinaryConnectionError
            cloud=existing.cloud_name
            encrypted=existing.encrypted_credentials
            credentials=unseal(existing)
        snapshot=query_usage(cloud,credentials)
        with transaction.atomic():
            ArtistAccount.objects.select_for_update().get(pk=account.pk,is_active=True)
            locked=TenantCloudinaryConnection.objects.select_for_update().filter(account=account).first()
            if (locked is None)!=(existing is None) or (locked and (locked.cloud_name!=cloud or locked.updated_at!=existing.updated_at)):
                raise CloudinaryConnectionError
            connection,_=TenantCloudinaryConnection.objects.update_or_create(account=account,defaults={
                "cloud_name":cloud,"encrypted_credentials":encrypted,"usage_snapshot":snapshot,"checked_at":timezone.now()})
            LogEntry.objects.create(user=request.user,content_type=ContentType.objects.get_for_model(ArtistAccount),
                object_id=str(account.pk),object_repr=str(account)[:200],action_flag=CHANGE,
                change_message="Conexão Cloudinary individual validada." if operation=="save" else "Consumo Cloudinary individual consultado.")
    except (CloudinaryConnectionError,IntegrityError,ArtistAccount.DoesNotExist):
        messages.error(request,"Não foi possível validar as credenciais ou consultar o ambiente. Nenhuma configuração anterior foi alterada.")
    else:
        messages.success(request,"Conexão validada e consumo atualizado." if operation=="save" else "Consumo atualizado.")
    return redirect(dest)
