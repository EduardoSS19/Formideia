"""Synthetic-only A/B benchmark; no DB, R2, or public endpoint writes."""
import json
import math
import os
from hashlib import sha256
from html import escape
from http.client import HTTPConnection
from io import BytesIO
from pathlib import Path
from time import perf_counter, process_time
from urllib.parse import urlencode

from django.core.management.base import BaseCommand, CommandError
from PIL import Image, ImageChops, ImageStat, ImageCms

from tenancy.image_benchmark import synthetic_images
from tenancy.image_pipeline import FULL_RECIPE, _display_pixels, prepare_image

MAX_OUTPUT = 25 * 1024 * 1024
MIMES = {"webp":"image/webp", "png":"image/png", "jpg":"image/jpeg"}


def remote(data, edge, extension, quality, token, port):
    # Explicit loopback only: no user-provided URLs, redirects or proxy.
    connection = HTTPConnection("127.0.0.1", port, timeout=120)
    params = {"edge":edge, "format":MIMES[extension]}
    if quality is not None:
        params["quality"] = quality
    wall = perf_counter()
    try:
        connection.request("POST", "/benchmark?" + urlencode(params), body=data,
                           headers={"Authorization":"Bearer "+token, "Content-Type":"application/octet-stream"})
        response = connection.getresponse()
        if response.status != 200 or response.getheader("Content-Type") != MIMES[extension]:
            raise CommandError(f"Remote Images returned {response.status}; check Wrangler/binding.")
        body = response.read(MAX_OUTPUT + 1)
        if not body or len(body) > MAX_OUTPUT:
            raise CommandError("Invalid output size.")
        return body, (perf_counter()-wall)*1000, response.getheader("X-Transform-Ms")
    finally:
        connection.close()


def pixels(data):
    with Image.open(BytesIO(data)) as image:
        image.load()
        info = {"format":image.format, "icc":bool(image.info.get("icc_profile")),
                "exif":bool(image.getexif()), "xmp":bool(image.info.get("xmp"))}
        return _display_pixels(image).convert("RGBA"), info


def metrics(reference, candidate):
    if reference.size != candidate.size:
        return {"dimensions_match":False, "reference_size":reference.size, "actual_size":candidate.size}
    alpha = ImageChops.difference(reference.getchannel("A"),candidate.getchannel("A"))
    exact = reference.tobytes() == candidate.tobytes()
    results = {"dimensions_match":True, "rgba_exact":exact, "alpha_exact":alpha.getbbox() is None,
               "alpha_max_error":alpha.getextrema()[1]}
    # Composite over black and white so hidden RGB under transparent pixels
    # is not confused with a visible error; alpha is tested independently.
    for label, bg in (("black",(0,0,0,255)), ("white",(255,255,255,255))):
        background = Image.new("RGBA",reference.size,bg)
        a = Image.alpha_composite(background,reference).convert("RGB")
        b = Image.alpha_composite(background,candidate).convert("RGB")
        diff = ImageChops.difference(a,b)
        rms = math.sqrt(sum(x*x for x in ImageStat.Stat(diff).rms)/3)
        results[label+"_psnr_db"] = None if rms == 0 else round(20*math.log10(255/rms),3)
        results[label+"_exact"] = rms == 0
        results[label+"_max_channel_error"] = max(hi for _,hi in diff.getextrema())
    return results


def compare_outputs(reference, candidate):
    a, _ = pixels(reference)
    b, info = pixels(candidate)
    return {**metrics(a,b), **info}


def visual_page(rows):
    parts = ['<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Formideia A/B</title>',
             '<style>body{font:16px system-ui;margin:32px;background:#eee;color:#222}section{margin:24px 0;padding:16px;background:white} .pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}img{max-width:100%;height:auto;background:repeating-conic-gradient(#ccc 0% 25%,#fff 0% 50%) 50%/16px 16px}pre{white-space:pre-wrap}</style>',
             '<h1>Formideia — Pillow versus Cloudflare Images</h1><p>Abra cada imagem em uma nova aba para comparar em resolução nativa. PSNR null significa erro zero quando exact=true. Sem aprovação automática de qualidade.</p>']
    for row in rows:
        left,right = escape(row["baseline_file"]),escape(row["candidate_file"])
        parts.append(f'<section><h2>{escape(row["label"])}</h2><div class="pair"><div>Referência local<br><a href="{left}"><img loading="lazy" src="{left}"></a></div><div>Cloudflare<br><a href="{right}"><img loading="lazy" src="{right}"></a></div></div><pre>{escape(json.dumps(row["comparison"],ensure_ascii=False,indent=2))}</pre></section>')
    return "".join(parts)+"</html>"


class Command(BaseCommand):
    help = "Compare current compact Pillow pipeline against a local Wrangler remote Images binding."
    def add_arguments(self, parser):
        parser.add_argument("--output", required=True)
        parser.add_argument("--port", type=int, default=8787)
        parser.add_argument("--baseline-only", action="store_true")

    def handle(self, *args, **options):
        token = os.environ.get("FORMIDEIA_BENCHMARK_TOKEN", "")
        local_only = options["baseline_only"]
        if not 1024 <= options["port"] <= 65535 or (not local_only and len(token)<24):
            raise CommandError("Set FORMIDEIA_BENCHMARK_TOKEN (24+ chars) and a valid port.")
        folder = Path(options["output"])
        folder.mkdir(parents=True, exist_ok=False)
        rows, summaries = [], []
        fixtures = list(synthetic_images())
        tagged = BytesIO()
        with Image.open(BytesIO(fixtures[0][1])) as image:
            image.save(tagged,format='PNG',icc_profile=ImageCms.ImageCmsProfile(ImageCms.createProfile('sRGB')).tobytes())
        fixtures.append(('tagged-srgb',tagged.getvalue(),FULL_RECIPE))
        for label, source, _ in fixtures:
            # Full-frame only: edited recipes are a distinct follow-up test.
            digest = sha256(source).hexdigest()
            wall,cpu = perf_counter(),process_time()
            bundle = prepare_image(BytesIO(source),recipe=FULL_RECIPE,compact=True)
            baseline_ms,baseline_cpu = (perf_counter()-wall)*1000,(process_time()-cpu)*1000
            if bundle.original_sha256 != digest:
                raise CommandError("Baseline original changed.")
            summary = {"label":label,"source_sha256":digest,"source_bytes":len(source),
                       "baseline_ms":round(baseline_ms,2),"baseline_cpu_ms":round(baseline_cpu,2),
                       "baseline_bytes":sum(item.size_bytes for item in bundle.renditions),
                       "remote_total_ms":0,"remote_bytes":0}
            source_pixels,_ = pixels(source)
            for item in bundle.renditions:
                edge=max(item.width,item.height)
                stem=f"{label}-{edge}-{item.extension}"
                left=f"{stem}-pillow.{item.extension}"
                (folder/left).write_bytes(item.content)
                if local_only:
                    continue
                quality=None if item.extension=="png" else (
                    100 if item.extension=="webp" and bundle.source_format=="PNG" else
                    92 if edge>=1920 or edge==max(bundle.width,bundle.height) else 88)
                data,elapsed,transform_ms=remote(source,edge,item.extension,quality,token,options["port"])
                right=f"{stem}-cloudflare.{item.extension}"
                (folder/right).write_bytes(data)
                comparison=compare_outputs(item.content,data)
                reference=source_pixels.resize((item.width,item.height),Image.Resampling.LANCZOS)
                baseline_pixels,_=pixels(item.content)
                candidate_pixels,_=pixels(data)
                comparison['pillow_vs_resized_source']=metrics(reference,baseline_pixels)
                comparison['cloudflare_vs_resized_source']=metrics(reference,candidate_pixels)
                # Separate compression from resize differences using the same
                # native-resolution reference below. Baseline is not ground truth.
                row={"label":stem,"baseline_file":left,"candidate_file":right,
                     "quality_requested":quality,"remote_roundtrip_ms":round(elapsed,2),
                     "worker_transform_ms":transform_ms,"baseline_bytes":item.size_bytes,
                     "remote_bytes":len(data),"comparison":comparison}
                rows.append(row)
                summary["remote_total_ms"]+=elapsed
                summary["remote_bytes"]+=len(data)
                self.stdout.write(json.dumps(row,ensure_ascii=False))
            if not local_only:
                # Native lossless PNG and WebP 100, with no resize: pixel equality
                # after the baseline's orientation and color normalization.
                ref=source_pixels
                native=f"{label}-native-reference.png"
                ref.save(folder/native,format="PNG")
                for extension,quality in (("png",None),("webp",100)):
                    data,elapsed,transform_ms=remote(source,0,extension,quality,token,options["port"])
                    right=f"{label}-native-cloudflare.{extension}"
                    (folder/right).write_bytes(data)
                    candidate,info=pixels(data)
                    row={"label":f"{label}-native-{extension}","baseline_file":native,"candidate_file":right,
                         "quality_requested":quality,"remote_roundtrip_ms":round(elapsed,2),
                         "worker_transform_ms":transform_ms,"remote_bytes":len(data),
                         "comparison":{**metrics(ref,candidate),**info}}
                    rows.append(row)
                    self.stdout.write(json.dumps(row,ensure_ascii=False))
            summaries.append(summary)
            self.stdout.write(json.dumps(summary,ensure_ascii=False))
        report={"mode":"baseline-only" if local_only else "remote-binding-requested",
                "limitations":["synthetic corpus; no cropped variants, P3/AdobeRGB, R2 transfer, concurrency or cache",
                               "remote roundtrip includes transport; not directly equivalent to local CPU",
                               "quality=100 is a request, not proof of lossless output",
                               "no public delivery or original persistence tested"],
                "images":summaries,"comparisons":rows}
        (folder/"report.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
        if rows:
            (folder/"compare.html").write_text(visual_page(rows),encoding="utf-8")
        self.stdout.write(f"Report: {folder/'report.json'}")
