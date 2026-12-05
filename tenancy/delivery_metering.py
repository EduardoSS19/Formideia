"""Trusted finalized daily delivery totals, not a public event endpoint.

Only an operator-controlled collector may submit totals. The collector must
authenticate media routing, attribute the owner and account for cache hits.
The service does not measure delivery itself. Missing days are not zero.
"""
from datetime import date, timedelta, timezone

from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Count, Q, Sum
from django.utils.timezone import now

from portfolio.models import ArtistProfile
from tenancy.models import TenantDeliveryDay

MAX_COUNT = 10**15
FIELDS = {"site_id", "account_id", "day", "channel", "quality", "bytes_delivered", "requests", "cache_hits"}


def utc_today():
    return now().astimezone(timezone.utc).date()


def _integer(value, *, minimum=0):
    if type(value) is not int or not minimum <= value <= MAX_COUNT:
        raise ValidationError("Contador ou identificador inválido.")
    return value


@transaction.atomic
def import_delivery_days(records):
    if not isinstance(records, list) or not 1 <= len(records) <= 500:
        raise ValidationError("Informe entre 1 e 500 registros finalizados.")
    created = 0
    for record in records:
        if not isinstance(record, dict) or set(record) != FIELDS:
            raise ValidationError("Campos de medição inválidos.")
        site_id = _integer(record["site_id"], minimum=1)
        account_id = _integer(record["account_id"], minimum=1)
        try:
            day = date.fromisoformat(record["day"])
            if day.isoformat() != record["day"]:
                raise ValueError
        except (ValueError, TypeError) as exc:
            raise ValidationError("Data UTC inválida.") from exc
        if not date(2020, 1, 1) <= day < utc_today():
            raise ValidationError("Somente dias UTC completos podem ser importados.")
        channel, quality = record["channel"], record["quality"]
        if channel not in TenantDeliveryDay.Channel.values or quality not in TenantDeliveryDay.Quality.values:
            raise ValidationError("Canal ou qualidade da medição inválido.")
        delivered = _integer(record["bytes_delivered"])
        requests = _integer(record["requests"])
        hits = record["cache_hits"]
        if hits is not None:
            hits = _integer(hits)
            if hits > requests:
                raise ValidationError("Cache hits não podem exceder requisições.")
        if not requests and delivered:
            raise ValidationError("Bytes sem requisições.")
        # Serialize retries; never accept an account supplied by a visitor.
        site = ArtistProfile.objects.select_for_update().filter(pk=site_id, account_id=account_id).first()
        if site is None:
            raise ValidationError("Site não corresponde à conta informada.")
        values = dict(account_id=account_id, quality=quality, bytes_delivered=delivered,
                      requests=requests, cache_hits=hits)
        row, inserted = TenantDeliveryDay.objects.get_or_create(
            portfolio=site, day=day, channel=channel, defaults=values)
        if any(getattr(row, key) != value for key, value in values.items()):
            raise ValidationError("Dia já importado com valores diferentes; requer revisão.")
        created += int(inserted)
    return created


def delivery_summary():
    """Per site/account, 30 completed UTC days, with explicit coverage."""
    end = utc_today()
    start = end - timedelta(days=30)
    qs = TenantDeliveryDay.objects.filter(day__gte=start, day__lt=end)
    def grouped(field):
        result = {}
        for row in qs.order_by().values(field, "channel").annotate(
            measured_bytes=Sum("bytes_delivered", filter=Q(quality="measured")),
            estimated_bytes=Sum("bytes_delivered", filter=Q(quality="estimated")),
            total_requests=Sum("requests"), total_cache_hits=Sum("cache_hits"),
            unknown_cache=Count("pk", filter=Q(cache_hits__isnull=True)),
            samples=Count("pk"), days=Count("day", distinct=True)):
            row["requests"] = row.pop("total_requests")
            row["cache_hits"] = row.pop("total_cache_hits")
            if row["unknown_cache"]:
                row["cache_hits"] = None
            result.setdefault(row[field], {})[row["channel"]] = row
        return result
    return grouped("portfolio_id"), grouped("account_id")
