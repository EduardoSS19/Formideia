"""Private R2 backend. Access must go through the tenant authorization boundary."""
from django.core.exceptions import PermissionDenied
from storages.backends.s3 import S3Storage


class PrivateR2Storage(S3Storage):
    def url(self, name, *args, **kwargs):
        # No bearer URLs for unpublished customer assets. A future authenticated
        # delivery endpoint must validate membership and registry state first.
        raise PermissionDenied("Private asset URLs are not exposed.")
