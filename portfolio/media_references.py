"""Conservative reference inventory across all sites and saved design states.

Retain ambiguous references rather than risk deleting a shared image. Never
infer ownership from a public ID alone. No storage/network reads here.
"""
import json
from urllib.parse import unquote
from django.apps import apps
from django.db import models


def normalize(value):
    if not isinstance(value, str):
        value = json.dumps(value, ensure_ascii=False, default=str)
    value = value.replace("\\/", "/")
    for _ in range(2):
        value = unquote(value)
    return value


def reference_inventory():
    refs = []
    for label in ("portfolio", "studio_catalog"):
        for model in apps.get_app_config(label).get_models():
            fields = [
                field.name for field in model._meta.concrete_fields
                if isinstance(field, (models.FileField, models.CharField, models.TextField, models.JSONField))
            ]
            if not fields:
                continue
            for values in model._base_manager.values_list(*fields).iterator(chunk_size=500):
                refs.extend(normalize(value) for value in values if value)
    return refs


def is_referenced(public_id, refs):
    key = normalize(public_id).strip("/")
    if not key:
        return True
    # Storage may omit the extension, add a media prefix, or embed a
    # transformed URL in nested JSON. Match the basename too (conservative).
    basename = key.rsplit("/", 1)[-1]
    if not basename:
        return True
    stems = {key, basename}
    if "." in basename:
        stem, extension = basename.rsplit(".", 1)
        if extension.lower() in {"jpg", "jpeg", "png", "webp", "gif", "avif", "svg", "heic", "tiff", "bmp"}:
            stems.add(stem)
    return any(term in text for term in stems for text in refs)
