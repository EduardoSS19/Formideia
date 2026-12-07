"""Explicit live-bucket smoke test: synthetic bytes only, no customer assets."""
from base64 import b64encode
from hashlib import md5
from time import perf_counter
from uuid import uuid4

from botocore.exceptions import ClientError
from django.core.files.storage import storages
from django.core.management.base import BaseCommand, CommandError

from tenancy.r2_storage import PrivateR2Storage, verified_put


class Command(BaseCommand):
    help = "Verify private R2 checksum rejection and conditional writes before enabling fast uploads."

    def add_arguments(self, parser):
        parser.add_argument("--confirm", action="store_true")

    def handle(self, *args, **options):
        if not options["confirm"]:
            raise CommandError("Use --confirm on staging; this writes and removes synthetic objects.")
        backend = storages["tenant_private"]
        if not isinstance(backend, PrivateR2Storage):
            raise CommandError("Private R2 backend required.")
        client, bucket = backend.verified_client, backend.bucket_name
        root = "_diagnostics/verified-put/" + uuid4().hex
        good, bad = root + "/good", root + "/bad"
        data = b"studio-checksum-test" * 4096
        try:
            start = perf_counter()
            verified_put(client, bucket, good, data, "application/octet-stream")
            elapsed = perf_counter() - start
            try:
                client.put_object(Bucket=bucket, Key=bad, Body=data,
                    ContentLength=len(data), ContentMD5=b64encode(md5(b"wrong", usedforsecurity=False).digest()).decode("ascii"),
                    IfNoneMatch="*", CacheControl="private, no-store")
            except ClientError as exc:
                if exc.response["Error"]["Code"] != "BadDigest":
                    raise CommandError("Unexpected checksum error: " + exc.response["Error"]["Code"]) from exc
            else:
                raise CommandError("R2 accepted an invalid checksum.")
            try:
                client.head_object(Bucket=bucket, Key=bad)
            except ClientError as exc:
                if exc.response["ResponseMetadata"]["HTTPStatusCode"] != 404:
                    raise
            else:
                raise CommandError("Rejected checksum unexpectedly created an object.")
            try:
                verified_put(client, bucket, good, data, "application/octet-stream")
            except ClientError as exc:
                if exc.response["ResponseMetadata"]["HTTPStatusCode"] != 412:
                    raise
            else:
                raise CommandError("R2 accepted a duplicate conditional write.")
            response = client.get_object(Bucket=bucket, Key=good)
            with response["Body"] as stream:
                actual = stream.read(len(data)+1)
            if actual != data:
                raise CommandError("Stored bytes do not match.")
        finally:
            for key in (good, bad):
                client.delete_object(Bucket=bucket, Key=key)
        self.stdout.write(self.style.SUCCESS("Verified PUT OK: correct bytes, BadDigest, no rejected object, conditional conflict. PUT: %.2fs" % elapsed))
