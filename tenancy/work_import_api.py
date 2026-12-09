import csv
import io
import json
from collections import Counter

from django.core.exceptions import RequestDataTooBig
from django.db import transaction
from django.db.models import Max
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.http import require_POST

from portfolio.models import ArtistProfile, Category, Work
from tenancy.private_api import member_site

FIELDS = {"title": 150, "description": 4000, "technique": 160, "material": 160, "support": 160, "series": 160, "year": 4}
MAX_ROWS = 100


def parse_payload(request):
    if request.content_type != "application/json":
        return None
    try:
        if len(request.body) > 600000:
            return None
        data = json.loads(request.body)
    except (ValueError, UnicodeError, RequestDataTooBig):
        return None
    if not isinstance(data, dict) or set(data) != {"csv", "categoryId", "delimiter", "commit"}:
        return None
    if not isinstance(data["csv"], str) or len(data["csv"]) > 250000 or "\x00" in data["csv"]:
        return None
    if type(data["categoryId"]) is not int or not 0 < data["categoryId"] < 2**63 or type(data["commit"]) is not bool or data["delimiter"] not in (",", ";"):
        return None
    return data


def parse_rows(text, delimiter):
    rows, errors = [], []
    try:
        reader = csv.reader(io.StringIO(text.lstrip("\ufeff"), newline=""), delimiter=delimiter, strict=True)
        header = next(reader, [])
        header = [h.strip().lower() for h in header]
        if "title" not in header or len(header) != len(set(header)) or any(h not in FIELDS for h in header):
            return [], [{"line": 1, "message": "Cabeçalho inválido. Use title e os campos opcionais documentados."}]
        for number, cells in enumerate(reader, 2):
            if number > MAX_ROWS + 1:
                return [], [{"line": number, "message": "Máximo de 100 registros por lote."}]
            if not any(cells):
                continue
            if len(cells) != len(header):
                errors.append({"line": number, "message": "Quantidade de colunas incorreta."})
                continue
            values = {key: value.strip() for key, value in zip(header, cells)}
            if not values["title"] or any(len(v) > FIELDS[k] for k,v in values.items()):
                errors.append({"line": number, "message": "Título obrigatório ou campo acima do limite."})
                continue
            year = values.pop("year", "")
            if year and (not year.isascii() or not year.isdigit() or not 1 <= int(year) <= 9999):
                errors.append({"line": number, "message": "Ano inválido."})
                continue
            rows.append((number, dict(values, year=int(year) if year else None)))
    except csv.Error:
        return [], [{"line": 0, "message": "CSV inválido. Confira delimitador e aspas."}]
    if not rows and not errors:
        errors.append({"line": 0, "message": "Nenhum registro válido."})
    return rows, errors


def validate_duplicates(rows, category):
    names = Counter(row["title"].casefold() for _, row in rows)
    existing = {title.casefold() for title in Work.objects.filter(category=category).values_list("title", flat=True).iterator()}
    return [{"line": number, "message": "Título duplicado neste lote ou na categoria."}
            for number, row in rows if names[row["title"].casefold()] > 1 or row["title"].casefold() in existing]


@require_POST
@csrf_protect
@member_site
def import_works(request, profile, can_change):
    data = parse_payload(request)
    if data is None:
        return JsonResponse({"error": "invalid_import"}, status=400)
    rows, errors = parse_rows(data["csv"], data["delimiter"])
    with transaction.atomic():
        if data["commit"]:
            ArtistProfile.objects.select_for_update().get(pk=profile.pk)
            scope = Category.objects.select_for_update()
        else:
            scope = Category.objects
        category = scope.filter(pk=data["categoryId"], portfolio=profile).first()
        if category is None:
            return JsonResponse({"error": "category_not_found"}, status=404)
        errors += validate_duplicates(rows, category)
        if errors or not data["commit"]:
            return JsonResponse({"valid": not errors, "errors": errors, "rows": [dict(row, line=number) for number, row in rows], "count": len(rows)}, status=400 if errors and data["commit"] else 200)
        position = (Work.objects.filter(category=category).aggregate(value=Max("position"))["value"] or 0) + 1
        if position + len(rows) > 2147483647:
            return JsonResponse({"error": "position_limit"}, status=409)
        Work.objects.bulk_create([Work(category=category, is_active=False, position=position+i, **row) for i, (_,row) in enumerate(rows)])
        return JsonResponse({"valid": True, "count": len(rows)}, status=201)
