from django.conf import settings
from django.db import models


class GoogleIdentity(models.Model):
    subject = models.CharField(max_length=255, unique=True)
    user = models.OneToOneField(settings.AUTH_USER_MODEL,on_delete=models.CASCADE,related_name="studio_google_identity")
    linked_at = models.DateTimeField(auto_now_add=True)
