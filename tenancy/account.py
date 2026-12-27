"""Account self-service using Django's authentication and token machinery."""
from hashlib import sha256
from urllib.parse import urlsplit

from config.client_ip import client_ip
from config.platform_hosts import is_platform_root_host
from django.conf import settings
from django.contrib.auth import views as auth_views
from django.contrib.auth.decorators import login_required
from django.core.cache import cache
from django.shortcuts import render
from django.urls import reverse_lazy
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET
from django.views.decorators.clickjacking import xframe_options_deny


@require_GET
@never_cache
@xframe_options_deny
@login_required(login_url="studio-login")
def account(request):
    from studio_identity.models import GoogleIdentity
    return render(request, "studio_auth/account.html", {"google_linked": GoogleIdentity.objects.filter(user=request.user).exists()})


class StudioPasswordResetView(auth_views.PasswordResetView):
    template_name = "studio_auth/password.html"
    email_template_name = "studio_auth/reset_email.txt"
    subject_template_name = "studio_auth/reset_subject.txt"
    success_url = reverse_lazy("studio-reset-done")
    extra_context = {"mode": "request"}

    def form_valid(self, form):
        # Return the same result for known, unknown and throttled addresses.
        # Cache limits are per instance with Django's default local cache;
        # replace with a shared cache before multi-replica deployment.
        email = form.cleaned_data["email"].strip().casefold()
        address = client_ip(self.request)
        email_key = "studio-reset-email:" + sha256(email.encode()).hexdigest()
        ip_key = "studio-reset-ip:" + sha256(address.encode()).hexdigest()
        if not cache.add(email_key, 1, 120):
            return self._done()
        if cache.add(ip_key, 1, 600):
            count = 1
        else:
            try:
                count = cache.incr(ip_key)
            except ValueError:
                count = 1
                cache.set(ip_key, count, 600)
        if count > 10:
            return self._done()
        # Never build password-reset URLs from an arbitrary forwarded Host.
        origin = settings.STUDIO_PASSWORD_RESET_ORIGIN
        parsed = urlsplit(origin)
        if parsed.scheme not in ("https", "http") or not parsed.netloc or parsed.username or parsed.password or parsed.path not in ("", "/") or parsed.query or parsed.fragment:
            return self._done()
        if parsed.scheme != "https" and not settings.DEBUG:
            return self._done()
        # The platform root serves Studio only when explicitly enabled. Do not
        # email a link to a host that would answer 404.
        if (is_platform_root_host(parsed.hostname, settings.PLATFORM_ROOT_DOMAIN)
                and not getattr(settings, "PLATFORM_PUBLIC_HOST_ENABLED", False)):
            return self._done()
        form.save(
            use_https=parsed.scheme == "https",
            domain_override=parsed.netloc,
            token_generator=self.token_generator,
            from_email=self.from_email,
            email_template_name=self.email_template_name,
            subject_template_name=self.subject_template_name,
            request=self.request,
        )
        return self._done()

    def _done(self):
        from django.http import HttpResponseRedirect
        return HttpResponseRedirect(self.get_success_url())
