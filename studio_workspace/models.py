from django.conf import settings
from django.db import models


class WorkspacePreference(models.Model):
    """Personal, site-scoped UI preferences, never public layout or permissions."""
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    portfolio = models.ForeignKey("portfolio.ArtistProfile", on_delete=models.CASCADE)
    profile = models.CharField(max_length=16)
    enabled = models.JSONField(default=list)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=("user", "portfolio"), name="uniq_workspace_user_site_preference"),
        ]
