"""Cloudflare Analytics Engine SQL adapter; never claims exact client bytes."""
import json
import re
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation
from urllib.request import Request, build_opener, HTTPRedirectHandler
from django.core.exceptions import ValidationError
from tenancy.delivery_metering import import_delivery_days, utc_today, MAX_COUNT


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def counter(value):
    if isinstance(value, bool) or not isinstance(value,(str,int,Decimal)):
        raise ValidationError("Contador inválido.")
    try:
        n=Decimal(value)
    except InvalidOperation as exc:
        raise ValidationError("Contador inválido.") from exc
    if not n.is_finite() or not 0 <= n <= MAX_COUNT or n != n.to_integral_value():
        raise ValidationError("Contador inválido.")
    return int(n)


def query_day(account, dataset, token, day, *, opener=None):
    if not re.fullmatch(r"[a-f0-9]{32}",account) or not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]{0,63}",dataset) or not token:
        raise ValidationError("Configuração do Analytics Engine inválida.")
    if type(day) is not date or not date(2020,1,1)<=day<utc_today()-timedelta(days=1):
        raise ValidationError("Importe apenas dias UTC completos com pelo menos 24h de atraso.")
    end=day+timedelta(days=1)
    sql=f"""SELECT blob1 AS account_id, blob2 AS site_id,
 SUM(double1 * _sample_interval) AS bytes_delivered,
 SUM(double2 * _sample_interval) AS requests,
 SUM(double3 * _sample_interval) AS cache_hits
 FROM {dataset}
 WHERE timestamp >= toDateTime('{day.isoformat()} 00:00:00')
 AND timestamp < toDateTime('{end.isoformat()} 00:00:00')
 AND blob3 = 'public' AND blob4 = 'offered_v1'
 GROUP BY blob1, blob2 LIMIT 501 FORMAT JSON"""
    req=Request(f"https://api.cloudflare.com/client/v4/accounts/{account}/analytics_engine/sql",
        data=sql.encode(),headers={"Authorization":"Bearer "+token,"Content-Type":"text/plain","Accept":"application/json"},method="POST")
    with (opener or build_opener(NoRedirect())).open(req,timeout=30) as response:
        raw=response.read(2*1024*1024+1)
    if len(raw)>2*1024*1024:
        raise ValidationError("Resposta excede limite.")
    data=json.loads(raw,parse_float=Decimal)
    rows=data.get("data") if isinstance(data,dict) else None
    if not isinstance(rows,list) or len(rows)>500 or data.get("rows") != len(rows):
        raise ValidationError("Resposta incompleta ou limite excedido.")
    records=[]
    seen=set()
    for row in rows:
        if not isinstance(row,dict) or set(row)!={"account_id","site_id","bytes_delivered","requests","cache_hits"}:
            raise ValidationError("Resposta do coletor inválida.")
        a,s=counter(row["account_id"]),counter(row["site_id"])
        if (a,s) in seen:
            raise ValidationError("Site duplicado na consulta.")
        seen.add((a,s))
        records.append({"account_id":a,"site_id":s,"day":day.isoformat(),"channel":"public","quality":"estimated",
            **{k:counter(row[k]) for k in ("bytes_delivered","requests","cache_hits")}})
    return records
