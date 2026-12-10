"""Composable, allow-listed page composition schema."""
import re

SITE_BLOCK_TYPES = {"impact","roadmap","recognition","link-hub","service-list", "credentials", "team", "faq", "pricing", "events", "articles", "features", "menu", "cta", "client-stories", "partners", "programs", "resources", "opportunities", "locations", "milestones"}
PAGE_SECTION_TYPES = SITE_BLOCK_TYPES | {"hero", "about", "gallery", "featured-work", "rich-text", "image", "references", "contact", "footer", "tattoo-flash", "custom"}
MODULAR_HERO_VARIANTS = {"atlas","console","market","newspaper","orbit","projection","blueprint","pathway","stage","masthead","split-media","chapter","image-cover","minimal","catalog","poster","profile","service","storefront","product","mission"}
MODULAR_GALLERY_MODES = {"editorial","lista","grade","carousel","immersive","masonry","filmstrip","timeline","stack","spotlight","brutalist","museum","cinematic","swiss","tattoo-book","contact-sheet","accordion-gallery","diptych","curtain-reveal","page-turn","scroll-layers","polaroid","coverflow","reel","shelf"}
ADAPTIVE_LAYOUTS = {"about": ["image-left","image-right","stacked","profile","story","mission"],"contact": ["links","stacked","split","quote","location","booking"],"references": ["list","cards","timeline","quotes"],"footer": ["minimal","center","editorial","columns","commercial"],"rich-text": ["editorial","manifesto","columns"],"featured-work": ["cover","split"],"image": ["plain","framed"]}
PAGE_SETTING_LIMITS = {"width_percent":3,"min_height":4,"email":254,"phone":80,"address":500,"hours":300,"booking_url":500,"map_url":500,"mobile_align":20,"mobile_spacing":20,"variant":30,"background_style":20,"gallery_mode":30,"gallery_columns":5,"title":180,"eyebrow":100,"body":5000,"align":20,"width":20,"position":20,"spacing":20,"artwork_ratio":20,"artwork_fit":20,"layout":30,"category_key":50,"work_title":150,"show_description":None,"show_image":None,"show_bio":None,"cta_label":80,"cta_url":500,"image_url":500,"alt":180,"caption":300,"ratio":20,"custom_section_id":48}
PAGE_ITEM_FIELDS = {
    "tattoo-flash": {"size":80,"placement":120,"price":100,"status":120},
    "references": {"period":100,"venue":180,"location":180},
}
PAGE_ITEM_TYPES = (SITE_BLOCK_TYPES - {"cta"}) | {"tattoo-flash","references"}
for block in SITE_BLOCK_TYPES:
    PAGE_ITEM_FIELDS[block] = {"period":100,"price":100}


def normalize_page_items(section_type, value):
    if section_type not in PAGE_ITEM_TYPES or not isinstance(value, list):
        return []
    items = []
    for item in value[:30]:
        if not isinstance(item, dict):
            continue
        title = item.get("title")
        if not isinstance(title, str) or not title.strip():
            continue
        clean = {"title": title.strip()[:120]}
        for key, limit in {"description":1200,"image_url":500,"alt":250,"link_url":500,**PAGE_ITEM_FIELDS[section_type]}.items():
            candidate = item.get(key)
            if not isinstance(candidate, str):
                continue
            candidate = candidate.strip()
            if key in {"image_url","link_url"} and candidate and not candidate.startswith(("https://","http://", "/media/", "/static/") if key == "image_url" else ("https://","http://")):
                continue
            clean[key] = candidate[:limit]
        items.append(clean)
    return items

PAGE_ALIGNMENTS = {"left","center","right"}
PAGE_WIDTHS = {"narrow","standard","wide","full","edge"}
PAGE_RATIOS = {"landscape","portrait","square"}


def normalize_seo(value):
    clean = {}
    if isinstance(value, dict):
        for key, limit in {"title": 70, "description": 160, "image_url": 500}.items():
            candidate = value.get(key)
            if not isinstance(candidate, str) or not candidate.strip():
                continue
            candidate = candidate.strip()
            if key == "image_url" and not candidate.startswith(("https://", "http://", "/media/", "/static/")):
                continue
            clean[key] = candidate[:limit]
    return clean


def normalize_page_schema(value):
    if not isinstance(value, dict) or value.get("version") != 1:
        return None
    pages = []
    seen_page_ids, seen_slugs = set(), set()
    source_pages = value.get("pages") if isinstance(value.get("pages"), list) else []
    for page in source_pages[:12]:
        if not isinstance(page, dict):
            continue
        page_id, slug, title = page.get("id"), page.get("slug"), page.get("title")
        if not isinstance(page_id, str) or not re.fullmatch(r"[a-z0-9-]{1,48}", page_id):
            continue
        if not isinstance(slug, str) or not re.fullmatch(r"[a-z0-9-]{1,48}", slug):
            continue
        if not isinstance(title, str) or not title.strip() or page_id in seen_page_ids or slug in seen_slugs:
            continue
        seen_page_ids.add(page_id)
        seen_slugs.add(slug)
        sections = []
        seen_section_ids = set()
        source_sections = page.get("sections") if isinstance(page.get("sections"), list) else []
        for section in source_sections[:40]:
            if not isinstance(section, dict):
                continue
            section_id, section_type = section.get("id"), section.get("type")
            if not isinstance(section_id, str) or not re.fullmatch(r"[a-z0-9-]{1,48}", section_id):
                continue
            if not isinstance(section_type, str) or section_type not in PAGE_SECTION_TYPES or section_id in seen_section_ids:
                continue
            seen_section_ids.add(section_id)
            source_settings = section.get("settings") if isinstance(section.get("settings"), dict) else {}
            settings = {}
            for key, limit in PAGE_SETTING_LIMITS.items():
                candidate = source_settings.get(key)
                if limit is None:
                    if isinstance(candidate, bool):
                        settings[key] = candidate
                    continue
                if not isinstance(candidate, str):
                    continue
                candidate = candidate.strip()
                if key == "background_style" and (section_type != "hero" or candidate not in {"none","ambient","immersive","poster"}):
                    continue
                if key == "variant" and (section_type != "hero" or candidate not in MODULAR_HERO_VARIANTS):
                    continue
                if key == "gallery_columns" and (section_type not in {"gallery","tattoo-flash"} or candidate not in {"2","3","4"}):
                    continue
                if key == "gallery_mode" and (section_type not in {"gallery","tattoo-flash"} or candidate not in MODULAR_GALLERY_MODES):
                    continue
                if key == "layout" and section_type in ADAPTIVE_LAYOUTS and candidate not in ADAPTIVE_LAYOUTS[section_type]:
                    continue
                if key == "mobile_align" and candidate not in PAGE_ALIGNMENTS:
                    continue
                if key == "mobile_spacing" and candidate not in {"compact","comfortable","spacious"}:
                    continue
                if key == "align" and candidate not in PAGE_ALIGNMENTS:
                    continue
                if key == "width" and candidate not in PAGE_WIDTHS:
                    continue
                if key in {"width_percent", "min_height"}:
                    if not re.fullmatch(r"[1-9][0-9]{1,3}", candidate):
                        continue
                    number = int(candidate)
                    if not ((35 <= number <= 100) if key == "width_percent" else (120 <= number <= 1600)):
                        continue
                if key == "position" and candidate not in PAGE_ALIGNMENTS:
                    continue
                if key == "artwork_ratio" and candidate not in {"auto","landscape","square","portrait","panorama"}:
                    continue
                if key == "artwork_fit" and candidate not in {"auto","contain","cover"}:
                    continue
                if key == "spacing" and candidate not in {"compact", "comfortable", "spacious"}:
                    continue
                if key == "ratio" and candidate not in PAGE_RATIOS:
                    continue
                if key in {"cta_url", "image_url", "booking_url", "map_url"} and candidate and not candidate.startswith(("https://", "http://", "/", "#")):
                    continue
                settings[key] = candidate[:limit]
            normalized_section = {"id":section_id,"type":section_type,"settings":settings}
            if section.get("seeded") is True:
                normalized_section["seeded"] = True
            if section_type in PAGE_ITEM_TYPES and isinstance(section.get("items"), list):
                normalized_section["items"] = normalize_page_items(section_type, section.get("items"))
            sections.append(normalized_section)
        normalized_page = {"id":page_id,"slug":slug,"title":title.strip()[:100],"published":page.get("published") is not False,"sections":sections}
        clean_seo = normalize_seo(page.get("seo"))
        if clean_seo:
            normalized_page["seo"] = clean_seo
        pages.append(normalized_page)
    if not pages:
        return None
    result = {"version":1,"pages":pages}
    if value.get("engine") == "modular":
        result["engine"] = "modular"
        recipe = value.get("recipe")
        if isinstance(recipe, str) and re.fullmatch(r"[a-z0-9-]{1,60}", recipe):
            result["recipe"] = recipe
    return result
