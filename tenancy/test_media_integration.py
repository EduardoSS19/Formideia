import json
from io import BytesIO, StringIO
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.exceptions import PermissionDenied, ValidationError
from django.core.files.storage import InMemoryStorage, storages
from django.core.management import call_command, CommandError
from django.test import RequestFactory, TestCase, override_settings
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from PIL import Image
from portfolio.models import ArtistProfile, Category, Work
from portfolio.views import portfolio_data
from tenancy.image_bundles import TenantImageBundles
from tenancy.models import ArtistAccount, ArtistMembership, TenantAsset, TenantPublishedWorkCover, TenantWorkCover, TenantImageEdit, TenantWorkGalleryImage, TenantPublishedWorkGalleryImage
from tenancy.image_pipeline import FULL_RECIPE
from tenancy.models import TenantWorkPublicationJob
from tenancy.publication_queue import process_next
from tenancy.publication import PublicationService
from tenancy.usage import usage_inventory


class FakePublished:
    def __init__(self):
        self.objects={}
        self.active=set()
    def put(self,key,data,metadata,content_type):
        if key in self.objects:
            raise ValueError("already exists")
        self.objects[key]=(data,metadata,content_type)
    def remove(self,key):
        self.active.discard(key)
        self.objects.pop(key,None)
    def activate(self,root,site,names):
        if {root+name for name in names} != {key for key in self.objects if key.startswith(root)}:
            raise ValueError("incomplete publication")
        self.active.add(root+"_published")


class MediaIntegrationTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        User=get_user_model()
        cls.admin=User.objects.create_superuser("media-platform","media@example.test","password")
        cls.owner=User.objects.create_user("media-owner")
        cls.viewer=User.objects.create_user("media-viewer")
        cls.outsider=User.objects.create_user("media-outsider")
        cls.account=ArtistAccount.objects.create(name="Media",slug="media-integration",storage_limit_bytes=1000000)
        cls.site=ArtistProfile.objects.create(account=cls.account,name="Media",bio="")
        ArtistMembership.objects.create(account=cls.account,user=cls.owner,role="owner")
        ArtistMembership.objects.create(account=cls.account,user=cls.viewer,role="viewer")

    def image(self):
        out=BytesIO()
        Image.new("RGB",(16,12),"blue").save(out,format="PNG")
        return out.getvalue()

    def bundle(self,backend):
        return TenantImageBundles(self.owner,self.site.pk,storage=backend).save_bundle(BytesIO(self.image()))

    @override_settings(TENANT_PUBLIC_MEDIA_HOST="media.example.test")
    def test_public_work_cover_uses_only_published_fallback_formats(self):
        category = Category.objects.create(portfolio=self.site, title="Obras", key="obras")
        legacy = "https://example.test/legacy.jpg"
        work = Work.objects.create(category=category, title="Obra", image_url=legacy, is_active=True)
        private, public = InMemoryStorage(), FakePublished()
        bundle = self.bundle(private)
        original = TenantAsset.objects.get(storage_key=bundle["original_key"])
        other = ArtistProfile.objects.create(account=self.account, name="Outro site")
        other_category = Category.objects.create(portfolio=other, title="Obras", key="obras")
        other_work = Work.objects.create(category=other_category, title="Outra", image_url=legacy, is_active=True)
        TenantWorkCover.objects.create(work=work, original=original)
        TenantPublishedWorkCover.objects.create(work=other_work, original=original)

        def first_work(site):
            request = RequestFactory().get("/api/portfolio/")
            request.tenant_portfolio = site
            return json.loads(portfolio_data(request).content)["categorias"][0]["obras"][0]

        self.assertEqual(first_work(self.site)["imagem"], legacy)
        def apply_cover(action, expected=bundle["id"]):
            call_command("publicar_capa_r2", action, self.site.pk, work.pk,
                         operator=self.admin.username, confirm=True, bundle=expected, stdout=StringIO())

        with self.assertRaises(CommandError):
            apply_cover("publish")
        service = PublicationService(self.admin,self.site.pk,private=private,public=public)
        keys = service.publish(bundle["id"])
        self.assertEqual(first_work(self.site)["imagem"], legacy)
        with self.assertRaises(CommandError):
            apply_cover("publish", "f" * 32)
        apply_cover("publish")
        cover = "https://media.example.test/media/v1/" + next(key for key in keys if key.endswith(".png"))
        result = first_work(self.site)
        self.assertEqual(result["imagem"], cover)
        self.assertEqual(result["imagens"], [cover])
        self.assertEqual(result["midias"][0]["src"], cover)
        self.assertEqual(first_work(other)["imagem"], legacy)
        TenantWorkCover.objects.filter(work=work).delete()
        self.assertEqual(first_work(self.site)["imagem"], cover)
        apply_cover("revoke")
        self.assertEqual(first_work(self.site)["imagem"], legacy)
        TenantWorkCover.objects.create(work=work, original=original)
        apply_cover("publish")
        with override_settings(TENANT_PUBLIC_MEDIA_HOST=""):
            self.assertEqual(first_work(self.site)["imagem"], legacy)
        service.revoke(bundle["id"])
        self.assertEqual(first_work(self.site)["imagem"], legacy)

    @override_settings(TENANT_MEDIA_UPLOADS_ENABLED=True, STORAGES={
        "default": {"BACKEND": "django.core.files.storage.InMemoryStorage"},
        "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
        "tenant_private": {"BACKEND": "django.core.files.storage.InMemoryStorage"},
    })
    def test_private_work_cover_selection_replacement_and_unlink(self):
        category = Category.objects.create(portfolio=self.site, title="Obras", key="obras")
        legacy_url = "https://example.test/capa.jpg"
        work = Work.objects.create(category=category, title="Obra", image_url=legacy_url)
        other = ArtistProfile.objects.create(account=self.account, name="Outro site")
        other_category = Category.objects.create(portfolio=other, title="Obras", key="obras")
        other_work = Work.objects.create(category=other_category, title="Outra obra")
        storage = InMemoryStorage()
        a, b = self.bundle(storage), self.bundle(storage)
        foreign = TenantImageBundles(self.owner, other.pk, storage=storage).save_bundle(BytesIO(self.image()))
        url = reverse("tenant-work-cover", kwargs={"site_id": self.site.pk, "work_id": work.pk})
        other_url = reverse("tenant-work-cover", kwargs={"site_id": self.site.pk, "work_id": other_work.pk})

        def select(bundle, endpoint=url):
            return self.client.patch(endpoint, {"bundle": bundle}, content_type="application/json")

        self.client.force_login(self.owner)
        self.assertEqual(self.client.get(url).json(), {"cover": None})
        self.assertEqual(select(foreign["id"]).status_code, 404)
        self.assertEqual(select(a["id"], other_url).status_code, 404)
        self.assertEqual(select("https://example.test").status_code, 400)
        self.assertEqual(select(a["id"]).json()["cover"]["id"], a["id"])
        selected = select(b["id"]).json()["cover"]
        self.assertEqual(selected["id"], b["id"])
        self.assertEqual(TenantWorkCover.objects.get(work=work).original.storage_key, b["original_key"])
        library_url = f"/api/cms/sites/{self.site.pk}/works/"
        card = self.client.get(library_url).json()["results"][0]
        self.assertIn(card["image"], [v["url"] for v in selected["variants"]])
        self.assertEqual(card["media"]["images"], 1)
        # Even an inconsistent selection in another site cannot disclose this preview.
        TenantWorkCover.objects.create(work=other_work, original=TenantWorkCover.objects.get(work=work).original)
        other_card = self.client.get(f"/api/cms/sites/{other.pk}/works/").json()["results"][0]
        self.assertEqual(other_card["image"], "")
        self.assertEqual(other_card["media"]["images"], 0)
        self.client.force_login(self.outsider)
        self.assertEqual(self.client.get(library_url).status_code, 404)
        self.client.force_login(self.owner)
        self.client.force_login(self.viewer)
        self.assertEqual(self.client.get(url).json()["cover"]["id"], b["id"])
        self.assertEqual(select(None).status_code, 403)
        self.client.force_login(self.outsider)
        self.assertEqual(self.client.get(url).status_code, 404)
        self.client.force_login(self.owner)
        self.assertEqual(select(None).json(), {"cover": None})
        self.assertEqual(self.client.get(library_url).json()["results"][0]["image"], legacy_url)
        self.assertEqual(select(None).status_code, 200)
        work.refresh_from_db()
        self.assertEqual(work.image_url, legacy_url)
        self.assertTrue(storage.exists(a["original_key"]))
        self.assertTrue(storage.exists(b["original_key"]))

    @override_settings(TENANT_MEDIA_UPLOADS_ENABLED=True, STORAGES={
        "default": {"BACKEND": "django.core.files.storage.InMemoryStorage"},
        "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
        "tenant_private": {"BACKEND": "django.core.files.storage.InMemoryStorage"},
    })
    def test_create_work_with_private_cover_is_atomic_and_scoped(self):
        category = Category.objects.create(portfolio=self.site, title="Obras", key="obras")
        storage = InMemoryStorage()
        bundle = self.bundle(storage)
        url = reverse("tenant-work-create", kwargs={"site_id": self.site.pk})
        self.client.force_login(self.owner)
        data = {"title": "Nova obra", "category": category.pk, "position": 0, "dimension_unit": "cm", "currency": "BRL", "cover_bundle": "f" * 32}
        self.assertEqual(self.client.post(url, data, content_type="application/json").status_code, 400)
        self.assertFalse(Work.objects.filter(category=category).exists())
        data["cover_bundle"] = bundle["id"]
        response = self.client.post(url, data, content_type="application/json")
        self.assertEqual(response.status_code, 201, response.content)
        work = Work.objects.get(pk=response.json()["id"])
        self.assertFalse(work.is_active)
        self.assertEqual(work.tenant_cover.original.storage_key, bundle["original_key"])
        self.assertFalse(TenantPublishedWorkCover.objects.filter(work=work).exists())

    @override_settings(TENANT_MEDIA_UPLOADS_ENABLED=True, STORAGES={
        "default": {"BACKEND": "django.core.files.storage.InMemoryStorage"},
        "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
        "tenant_private": {"BACKEND": "django.core.files.storage.InMemoryStorage"},
    })
    def test_private_gallery_create_reorder_isolation_and_rollback(self):
        category = Category.objects.create(portfolio=self.site, title="Obras", key="obras")
        storage = InMemoryStorage()
        a, b, c = [self.bundle(storage) for _ in range(3)]
        other = ArtistProfile.objects.create(account=self.account, name="Outro site")
        foreign = TenantImageBundles(self.owner, other.pk, storage=storage).save_bundle(BytesIO(self.image()))
        self.client.force_login(self.owner)
        create = reverse("tenant-work-create", kwargs={"site_id": self.site.pk})
        data = {"title": "Galeria", "category": category.pk, "position": 0, "dimension_unit": "cm", "currency": "BRL", "cover_bundle": a["id"], "gallery_bundles": [b["id"], foreign["id"]]}
        self.assertEqual(self.client.post(create, data, content_type="application/json").status_code, 400)
        self.assertFalse(Work.objects.filter(category=category).exists())
        data["gallery_bundles"] = [b["id"], c["id"]]
        response = self.client.post(create, data, content_type="application/json")
        self.assertEqual(response.status_code, 201, response.content)
        work = Work.objects.get(pk=response.json()["id"])
        self.assertFalse(work.is_active)
        url = reverse("tenant-work-private-gallery", kwargs={"site_id": self.site.pk, "work_id": work.pk})
        def ids(response):
            return [item["id"] for item in response.json()["results"]]
        self.assertEqual(ids(self.client.get(url)), [b["id"], c["id"]])
        self.assertEqual(ids(self.client.patch(url, {"bundles": [c["id"], b["id"]]}, content_type="application/json")), [c["id"], b["id"]])
        for invalid in ([foreign["id"]], [b["id"], b["id"]], ["x" * 32], [b["id"]] * 31):
            self.assertEqual(self.client.patch(url, {"bundles": invalid}, content_type="application/json").status_code, 400)
        self.assertEqual(ids(self.client.get(url)), [c["id"], b["id"]])
        self.client.force_login(self.viewer)
        self.assertEqual(self.client.get(url).status_code, 200)
        self.assertEqual(self.client.patch(url, {"bundles": []}, content_type="application/json").status_code, 403)
        self.client.force_login(self.outsider)
        self.assertEqual(self.client.get(url).status_code, 404)
        self.client.force_login(self.owner)
        card = self.client.get(f"/api/cms/sites/{self.site.pk}/works/").json()["results"][0]
        self.assertEqual(card["media"]["gallery"], 2)
        self.assertEqual(ids(self.client.patch(url, {"bundles": []}, content_type="application/json")), [])
        self.assertTrue(storage.exists(b["original_key"]))
        self.assertFalse(TenantPublishedWorkCover.objects.filter(work=work).exists())

        # The unified editor changes the representative and order in one
        # transaction, without deleting assets or touching public bindings.
        count = TenantAsset.objects.filter(portfolio=self.site).count()
        response = self.client.patch(url, {"primary": b["id"], "bundles": [a["id"], c["id"]]}, content_type="application/json")
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["cover"]["id"], b["id"])
        self.assertEqual(ids(response), [a["id"], c["id"]])
        for invalid in (
            {"primary": foreign["id"], "bundles": [c["id"]]},
            {"primary": a["id"], "bundles": [a["id"]]},
            {"primary": c["id"], "bundles": [foreign["id"]]},
        ):
            self.assertEqual(self.client.patch(url, invalid, content_type="application/json").status_code, 400)
        response = self.client.get(url)
        self.assertEqual(response.json()["cover"]["id"], b["id"])
        self.assertEqual(ids(response), [a["id"], c["id"]])
        self.assertEqual(TenantAsset.objects.filter(portfolio=self.site).count(), count)
        self.assertFalse(TenantPublishedWorkCover.objects.filter(work=work).exists())
        self.assertEqual(self.client.patch(url, {"primary": None, "bundles": []}, content_type="application/json").status_code, 200)
        self.assertIsNone(self.client.get(url).json()["cover"])
        self.assertEqual(TenantAsset.objects.filter(portfolio=self.site).count(), count)

    @override_settings(TENANT_MEDIA_UPLOADS_ENABLED=True, STORAGES={
        "default": {"BACKEND": "django.core.files.storage.InMemoryStorage"},
        "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
        "tenant_private": {"BACKEND": "django.core.files.storage.InMemoryStorage"},
    })
    def test_crop_preserves_original_and_can_restore_without_new_storage(self):
        cache.clear()
        storage = storages["tenant_private"]
        source = self.bundle(storage)
        self.client.force_login(self.owner)
        url = reverse("tenant-media-edit", kwargs={"site_id": self.site.pk, "bundle": source["id"]})
        self.assertEqual(self.client.get(url).json()["recipe"], FULL_RECIPE)
        invalid = dict(FULL_RECIPE, x=9999)
        self.assertEqual(self.client.post(url, invalid, content_type="application/json").status_code, 400)
        recipe = dict(FULL_RECIPE, rotation=90, w=5000, flipX=True)
        response = self.client.post(url, recipe, content_type="application/json")
        self.assertEqual(response.status_code, 201, response.content)
        item = response.json()
        self.assertNotEqual(item["id"], source["id"])
        self.assertEqual({(v["width"], v["height"]) for v in item["variants"]}, {(6, 16)})
        edit = TenantImageEdit.objects.get()
        self.assertEqual(edit.source.storage_key, source["original_key"])
        self.assertEqual(edit.recipe, recipe)
        with storage.open(edit.original.storage_key, "rb") as derived, storage.open(source["original_key"], "rb") as original:
            self.assertEqual(derived.read(), original.read())
        self.assertEqual(TenantAsset.objects.filter(portfolio=self.site).count(), 6)
        derived_url = reverse("tenant-media-edit", kwargs={"site_id": self.site.pk, "bundle": item["id"]})
        self.assertEqual(self.client.get(derived_url).json()["source"]["id"], source["id"])
        self.assertEqual(self.client.post(derived_url, recipe, content_type="application/json").json()["id"], item["id"])
        self.assertEqual(self.client.post(url, recipe, content_type="application/json").json()["id"], item["id"])
        self.assertEqual(self.client.post(derived_url, FULL_RECIPE, content_type="application/json").json()["id"], source["id"])
        self.assertEqual(TenantAsset.objects.filter(portfolio=self.site).count(), 6)
        other = ArtistProfile.objects.create(account=self.account, name="Outro")
        self.assertEqual(self.client.get(reverse("tenant-media-edit", kwargs={"site_id": other.pk, "bundle": source["id"]})).status_code, 404)
        self.client.force_login(self.viewer)
        self.assertEqual(self.client.post(url, recipe, content_type="application/json").status_code, 403)
        self.client.force_login(self.outsider)
        self.assertEqual(self.client.get(url).status_code, 404)

    @override_settings(TENANT_WORK_PUBLICATION_ENABLED=True, TENANT_PUBLIC_MEDIA_HOST="media.example.test")
    def test_prepared_publication_commits_entire_snapshot_and_retains_old_version(self):
        category = Category.objects.create(portfolio=self.site, title="Obras", key="obras")
        work = Work.objects.create(category=category, title="Obra", is_active=False)
        private, public = InMemoryStorage(), FakePublished()
        a, b, c = [self.bundle(private) for _ in range(3)]
        originals = [TenantAsset.objects.get(storage_key=item["original_key"]) for item in (a,b,c)]
        TenantWorkCover.objects.create(work=work, original=originals[0])
        TenantWorkGalleryImage.objects.create(work=work, original=originals[1], position=0)
        TenantWorkGalleryImage.objects.create(work=work, original=originals[2], position=1)
        service = PublicationService(self.admin,self.site.pk,private=private,public=public)
        keys_a = service.publish(a["id"])
        keys_b = service.publish(b["id"])
        self.client.force_login(self.owner)
        url = reverse("tenant-work-publish", kwargs={"site_id": self.site.pk, "work_id": work.pk})
        def publish(value=True):
            return self.client.post(url, {"published": value}, content_type="application/json")
        def visible():
            request = RequestFactory().get("/api/portfolio/")
            request.tenant_portfolio = self.site
            return [item for category in json.loads(portfolio_data(request).content)["categorias"] for item in category["obras"]]
        bulk_url = f"/api/cms/sites/{self.site.pk}/works/bulk-publish/"
        self.assertEqual(self.client.post(bulk_url, {"ids": [work.pk], "published": True}, content_type="application/json").status_code, 409)
        self.assertEqual(publish().status_code,409)
        work.refresh_from_db()
        self.assertFalse(work.is_active)
        self.assertFalse(TenantPublishedWorkCover.objects.filter(work=work).exists())
        self.assertFalse(TenantPublishedWorkGalleryImage.objects.filter(work=work).exists())
        keys_c = service.publish(c["id"])
        self.assertEqual(publish().status_code,200)
        expected = ["https://media.example.test/media/v1/"+next(key for key in keys if key.endswith(".png")) for keys in (keys_a,keys_b,keys_c)]
        self.assertEqual(visible()[0]["imagens"],expected)
        self.assertEqual([item["src"] for item in visible()[0]["midias"]],expected)
        TenantWorkGalleryImage.objects.filter(work=work).delete()
        self.assertEqual(visible()[0]["imagens"],expected)
        other = ArtistProfile.objects.create(account=self.account,name="Outro")
        foreign = TenantImageBundles(self.owner,other.pk,storage=private).save_bundle(BytesIO(self.image()))
        TenantWorkGalleryImage.objects.create(work=work,original=TenantAsset.objects.get(storage_key=foreign["original_key"]),position=0)
        self.assertEqual(publish().status_code,409)
        self.assertEqual(visible()[0]["imagens"],expected)
        self.client.force_login(self.viewer)
        self.assertEqual(publish(False).status_code,403)
        self.client.force_login(self.outsider)
        self.assertEqual(publish(False).status_code,404)
        self.client.force_login(self.owner)
        self.assertEqual(publish(False).status_code,200)
        self.assertFalse(TenantPublishedWorkCover.objects.filter(work=work).exists())
        self.assertFalse(TenantPublishedWorkGalleryImage.objects.filter(work=work).exists())
        self.assertFalse(visible())
        self.assertTrue(private.exists(a["original_key"]))

    @override_settings(TENANT_WORK_PUBLICATION_ENABLED=True, TENANT_PUBLICATION_QUEUE_ENABLED=True,
                       TENANT_PUBLIC_MEDIA_HOST="media.example.test", TENANT_PUBLIC_R2={"test": True}, STORAGES={
        "default": {"BACKEND": "django.core.files.storage.InMemoryStorage"},
        "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
        "tenant_private": {"BACKEND": "django.core.files.storage.InMemoryStorage"},
    })
    def test_publication_queue_is_durable_scoped_and_rejects_changed_selection(self):
        category = Category.objects.create(portfolio=self.site, title="Obras", key="obras")
        work = Work.objects.create(category=category, title="Obra", is_active=False)
        private, public = InMemoryStorage(), FakePublished()
        a, b = [self.bundle(private) for _ in range(2)]
        original_a, original_b = [TenantAsset.objects.get(storage_key=item["original_key"]) for item in (a,b)]
        TenantWorkCover.objects.create(work=work, original=original_a)
        TenantWorkGalleryImage.objects.create(work=work, original=original_b, position=0)
        self.client.force_login(self.owner)
        url = reverse("tenant-work-publish", kwargs={"site_id": self.site.pk, "work_id": work.pk})
        def publish(value=True):
            return self.client.post(url, {"published": value}, content_type="application/json")
        response = publish()
        self.assertEqual(response.status_code, 202, response.content)
        self.assertEqual(response.json()["job"]["total"], 2)
        self.assertFalse(response.json()["published"])
        self.assertEqual(publish().status_code, 202)
        self.assertEqual(TenantWorkPublicationJob.objects.count(), 1)
        self.assertFalse(public.objects)
        self.assertTrue(process_next(private=private, public=public))
        status = self.client.get(url).json()
        self.assertTrue(status["published"])
        self.assertEqual(status["job"]["status"], "succeeded")
        self.assertEqual(status["job"]["completed"], 2)
        self.assertEqual(TenantPublishedWorkCover.objects.get(work=work).original, original_a)
        self.assertEqual(TenantPublishedWorkGalleryImage.objects.get(work=work).original, original_b)
        self.assertFalse(any("original/" in key for key in public.objects))
        self.assertEqual(publish().status_code, 202)
        TenantWorkGalleryImage.objects.filter(work=work).delete()
        self.assertTrue(process_next(private=private, public=public))
        self.assertEqual(self.client.get(url).json()["job"]["error"], "selection_changed")
        self.assertTrue(TenantPublishedWorkGalleryImage.objects.filter(work=work).exists())
        self.assertEqual(publish().status_code, 202)
        self.assertEqual(publish(False).status_code, 200)
        self.assertFalse(process_next(private=private, public=public))
        self.assertFalse(self.client.get(url).json()["published"])
        self.client.force_login(self.viewer)
        self.assertEqual(publish().status_code, 403)
        self.client.force_login(self.outsider)
        self.assertEqual(self.client.get(url).status_code, 404)

    @override_settings(TENANT_WORK_PUBLICATION_ENABLED=True, TENANT_PUBLICATION_QUEUE_ENABLED=True,
                       TENANT_MEDIA_UPLOADS_ENABLED=True,
                       TENANT_PUBLIC_MEDIA_HOST="media.example.test", TENANT_PUBLIC_R2={"test": True}, STORAGES={
        "default": {"BACKEND": "django.core.files.storage.InMemoryStorage"},
        "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
        "tenant_private": {"BACKEND": "django.core.files.storage.InMemoryStorage"},
    })
    def test_saved_media_auto_publishes_only_live_work_and_coalesces_edits(self):
        from tenancy.publication_queue import claim_job
        from unittest.mock import patch
        category = Category.objects.create(portfolio=self.site, title="Obras", key="obras")
        live = Work.objects.create(category=category, title="No ar", is_active=True)
        draft = Work.objects.create(category=category, title="Rascunho", is_active=False)
        private, public = InMemoryStorage(), FakePublished()
        a, b, c = [self.bundle(private) for _ in range(3)]
        self.client.force_login(self.owner)
        def save(work, primary, gallery):
            url = reverse("tenant-work-private-gallery", kwargs={"site_id":self.site.pk,"work_id":work.pk})
            return self.client.patch(url, {"primary":primary["id"],"bundles":[v["id"] for v in gallery]}, content_type="application/json")
        self.assertEqual(save(draft,a,[]).status_code,200)
        self.assertFalse(TenantWorkPublicationJob.objects.filter(work=draft).exists())
        self.assertEqual(save(live,a,[]).json()["publicationJob"]["status"],"queued")
        self.assertEqual(save(live,b,[]).json()["publicationJob"]["total"],1)
        self.assertEqual(TenantWorkPublicationJob.objects.count(),1)
        self.assertTrue(process_next(private=private,public=public))
        self.assertEqual(TenantPublishedWorkCover.objects.get(work=live).original.storage_key,b["original_key"])
        self.assertEqual(save(live,a,[]).status_code,200)
        job_id=claim_job()
        self.assertEqual(save(live,c,[b]).json()["publicationJob"]["status"],"running")
        self.assertEqual(TenantPublishedWorkCover.objects.get(work=live).original.storage_key,b["original_key"])
        with patch('tenancy.publication_queue.claim_job', return_value=job_id):
            self.assertTrue(process_next(private=private,public=public))
        self.assertEqual(TenantWorkPublicationJob.objects.get(pk=job_id).status,'queued')
        self.assertTrue(process_next(private=private,public=public))
        self.assertEqual(TenantPublishedWorkCover.objects.get(work=live).original.storage_key,c["original_key"])
        self.assertEqual(TenantPublishedWorkGalleryImage.objects.get(work=live).original.storage_key,b["original_key"])
        self.assertEqual(TenantWorkPublicationJob.objects.get(work=live).status,"succeeded")
        self.assertFalse(any("original/" in key for key in public.objects))

    def test_safe_revocation_preserves_shared_bindings_and_originals(self):
        from tenancy.models import TenantWorkPublicationJob
        from tenancy.publication_queue import recover_interrupted_jobs
        category = Category.objects.create(portfolio=self.site, title="Obras", key="obras")
        a = Work.objects.create(category=category, title="A", is_active=True)
        b = Work.objects.create(category=category, title="B", is_active=True)
        private, public = InMemoryStorage(), FakePublished()
        bundle = self.bundle(private)
        original = TenantAsset.objects.get(storage_key=bundle["original_key"])
        service = PublicationService(self.admin, self.site.pk, private=private, public=public)
        keys = service.publish(bundle["id"])
        TenantPublishedWorkCover.objects.create(work=a, original=original)
        TenantPublishedWorkGalleryImage.objects.create(work=b, original=original, position=0)
        with self.assertRaises(ValidationError):
            service.revoke(bundle["id"], only_unreferenced=True)
        TenantPublishedWorkCover.objects.filter(work=a).delete()
        with self.assertRaises(ValidationError):
            service.revoke(bundle["id"], only_unreferenced=True)
        TenantPublishedWorkGalleryImage.objects.filter(work=b).delete()
        job = TenantWorkPublicationJob.objects.create(work=a, requested_by=self.owner,
            status="running", snapshot={"site": self.site.pk, "category": category.pk, "cover": bundle["id"], "gallery": []})
        with self.assertRaises(ValidationError):
            service.revoke(bundle["id"], only_unreferenced=True)
        # Test the state transition in isolation; production requires the session lock.
        self.assertEqual(recover_interrupted_jobs(), 1)
        job.refresh_from_db()
        self.assertEqual(job.error, "reconciliation_required")
        self.assertEqual(job.status, "failed")
        self.assertTrue(public.active)
        self.assertEqual(service.revoke(bundle["id"], only_unreferenced=True), len(keys))
        self.assertFalse(public.active)
        self.assertFalse(public.objects)
        self.assertTrue(private.exists(bundle["original_key"]))
        self.assertEqual(TenantAsset.objects.filter(portfolio=self.site).count(), 3)

    def test_publication_only_variants_and_quota_and_revocation(self):
        private=InMemoryStorage()
        public=FakePublished()
        bundle=self.bundle(private)
        service=PublicationService(self.admin,self.site.pk,private=private,public=public)
        with self.assertRaises(PermissionDenied):
            PublicationService(self.owner,self.site.pk,private=private,public=public)
        ArtistAccount.objects.filter(pk=self.account.pk).update(storage_limit_bytes=bundle["total_bytes"])
        with self.assertRaises(ValidationError):
            service.publish(bundle["id"])
        self.assertFalse(public.objects)
        ArtistAccount.objects.filter(pk=self.account.pk).update(storage_limit_bytes=1000000)
        keys=service.publish(bundle["id"])
        self.assertEqual(public.active, {keys[0].rsplit("/",1)[0]+"/_published"})
        self.assertEqual(len(keys),2)
        self.assertTrue(all("original" not in key and key.startswith(f"accounts/{self.account.pk}/sites/{self.site.pk}/") for key in keys))
        self.assertTrue(all(x[1]["visibility"]=="published" for x in public.objects.values()))
        rows,_,_=usage_inventory()
        row=next(x for x in rows if x["site"].pk==self.site.pk)
        self.assertEqual(row["public_bytes"],sum(len(x[0]) for x in public.objects.values()))
        self.assertEqual(row["stored_bytes"],bundle["total_bytes"]+row["public_bytes"])
        with self.assertRaises(ValidationError):
            service.publish(bundle["id"])
        self.assertEqual(service.revoke(bundle["id"]),2)
        self.assertFalse(public.objects)
        self.assertFalse(public.active)
        self.assertTrue(private.exists(bundle["original_key"]))
        self.assertEqual(TenantAsset.objects.filter(portfolio=self.site).count(),3)

    def test_partial_publication_fails_and_keeps_reservation(self):
        private=InMemoryStorage()
        public=FakePublished()
        bundle=self.bundle(private)
        real=public.put
        def fail(key,*args):
            if public.objects:
                raise OSError("write failure")
            real(key,*args)
        public.put=fail
        service=PublicationService(self.admin,self.site.pk,private=private,public=public)
        with self.assertRaises(OSError):
            service.publish(bundle["id"])
        self.assertEqual(TenantAsset.objects.filter(portfolio=self.site,state="failed").count(),2)
        self.assertFalse(public.objects)
        self.assertFalse(public.active)
        self.assertEqual(service.revoke(bundle["id"]),2)
        self.assertTrue(private.exists(bundle["original_key"]))

    def test_ambiguous_activation_keeps_complete_bundle_until_revocation(self):
        private=InMemoryStorage()
        public=FakePublished()
        bundle=self.bundle(private)
        activate=public.activate

        def activate_then_timeout(root,site,names):
            activate(root,site,names)
            raise TimeoutError("activation response lost")

        public.activate=activate_then_timeout
        service=PublicationService(self.admin,self.site.pk,private=private,public=public)
        with self.assertRaises(TimeoutError):
            service.publish(bundle["id"])
        self.assertEqual(len(public.objects),2)
        self.assertTrue(public.active)
        self.assertEqual(TenantAsset.objects.filter(portfolio=self.site,state="failed").count(),2)
        self.assertEqual(service.revoke(bundle["id"]),2)
        self.assertFalse(public.active)
        self.assertFalse(public.objects)

    def test_bundle_can_require_configured_quota_before_any_write(self):
        backend=InMemoryStorage()
        ArtistAccount.objects.filter(pk=self.account.pk).update(storage_limit_bytes=None)
        bundles=TenantImageBundles(self.owner,self.site.pk,storage=backend)
        with self.assertRaisesMessage(ValidationError,"Configure a cota"):
            bundles.save_bundle(BytesIO(self.image()),require_quota=True)
        self.assertFalse(TenantAsset.objects.filter(portfolio=self.site).exists())

    @override_settings(TENANT_MEDIA_UPLOADS_ENABLED=True, STORAGES={
        "default": {"BACKEND": "django.core.files.storage.InMemoryStorage"},
        "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
        "tenant_private": {"BACKEND": "django.core.files.storage.InMemoryStorage"},
    })
    def test_large_gallery_preserves_order_with_bounded_inventory_queries(self):
        from django.db import connection
        from django.test.utils import CaptureQueriesContext
        category=Category.objects.create(portfolio=self.site,title="Ensaio",key="ensaio")
        work=Work.objects.create(category=category,title="Ensaio")
        rows=[]
        ids=[f"{i:032x}" for i in range(1,401)]
        for bundle in ids:
            prefix=f"sites/{self.site.pk}/bundles/{bundle}/"
            for suffix in ("original/"+"a"*64+".png","renditions/v1/16x12-"+"b"*64+".png"):
                rows.append(TenantAsset(portfolio=self.site,uploaded_by=self.owner,storage_key=prefix+suffix,size_bytes=32,state=TenantAsset.State.STORED))
        TenantAsset.objects.bulk_create(rows)
        self.client.force_login(self.owner)
        url=reverse("tenant-work-private-gallery",kwargs={"site_id":self.site.pk,"work_id":work.pk})
        order=ids[::-1]
        with CaptureQueriesContext(connection) as queries:
            response=self.client.patch(url,{"bundles":order},content_type="application/json")
        self.assertEqual(response.status_code,200,response.content[:300])
        self.assertEqual([item["id"] for item in response.json()["results"]],order)
        self.assertLess(len(queries),65)
        self.assertEqual([item["id"] for item in self.client.get(url).json()["results"]],order)

    @override_settings(TENANT_MEDIA_UPLOADS_ENABLED=True, STORAGES={
        "default": {"BACKEND": "django.core.files.storage.InMemoryStorage"},
        "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
        "tenant_private": {"BACKEND": "django.core.files.storage.InMemoryStorage"},
    })
    def test_library_category_scope_filter_and_atomic_move(self):
        storage=InMemoryStorage()
        a,b=[self.bundle(storage) for _ in range(2)]
        other=ArtistProfile.objects.create(account=self.account,name="Outro site")
        foreign=TenantImageBundles(self.owner,other.pk,storage=storage).save_bundle(BytesIO(self.image()))
        url=reverse("tenant-media-library",kwargs={"site_id":self.site.pk})
        self.client.force_login(self.owner)
        self.assertEqual(self.client.patch(url,{"bundles":[a["id"],foreign["id"]],"category":"Ensaio"},content_type="application/json").status_code,400)
        self.assertEqual(self.client.get(url,{"category":""}).json()["categories"],[{"name":"","count":2}])
        self.assertEqual(self.client.patch(url,{"bundles":[a["id"]],"category":"Ensaio"},content_type="application/json").status_code,200)
        self.assertEqual([item["id"] for item in self.client.get(url,{"category":"Ensaio"}).json()["results"]],[a["id"]])
        self.assertEqual([item["id"] for item in self.client.get(url,{"category":""}).json()["results"]],[b["id"]])
        self.client.force_login(self.viewer)
        self.assertEqual(self.client.patch(url,{"bundles":[a["id"]],"category":""},content_type="application/json").status_code,403)
        self.client.force_login(self.outsider)
        self.assertEqual(self.client.get(url).status_code,404)

    @override_settings(TENANT_MEDIA_UPLOADS_ENABLED=True,STORAGES={
        "default":{"BACKEND":"django.core.files.storage.InMemoryStorage"},
        "staticfiles":{"BACKEND":"django.contrib.staticfiles.storage.StaticFilesStorage"},
        "tenant_private":{"BACKEND":"django.core.files.storage.InMemoryStorage"},
    })
    def test_private_upload_library_and_preview_isolation(self):
        cache.clear()
        url=reverse("tenant-media-library",kwargs={"site_id":self.site.pk})
        self.client.force_login(self.owner)
        response=self.client.post(url,{"image":SimpleUploadedFile("source.png",self.image(),content_type="image/png")})
        self.assertEqual(response.status_code,201,response.content)
        data=response.json()
        self.assertEqual(len(data["variants"]),2)
        self.assertNotIn("original_key",data)
        self.assertEqual(self.client.get(url).json()["results"][0]["id"],data["id"])
        preview=data["variants"][0]["url"]
        response=self.client.get(preview)
        self.assertEqual(response.status_code,200)
        self.assertIn("no-store",response["Cache-Control"])
        self.assertEqual(len(b"".join(response.streaming_content)),int(response["Content-Length"]))
        self.client.force_login(self.viewer)
        self.assertEqual(self.client.post(url).status_code,403)
        response=self.client.get(preview)
        self.assertEqual(response.status_code,200)
        self.assertEqual(len(b"".join(response.streaming_content)),int(response["Content-Length"]))
        self.client.force_login(self.outsider)
        self.assertEqual(self.client.get(preview).status_code,404)
        self.assertEqual(self.client.get(url).status_code,404)

    @override_settings(TENANT_MEDIA_UPLOADS_ENABLED=True, STORAGES={
        "default": {"BACKEND": "django.core.files.storage.InMemoryStorage"},
        "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
        "tenant_private": {"BACKEND": "django.core.files.storage.InMemoryStorage"},
    })
    def test_first_upload_crop_preserves_original_without_uncropped_bundle(self):
        cache.clear()
        self.client.force_login(self.owner)
        url = reverse("tenant-media-library", kwargs={"site_id": self.site.pk})
        recipe = dict(FULL_RECIPE, w=5000, rotation=90)
        original = self.image()
        response = self.client.post(url, {"image": SimpleUploadedFile("source.png", original), "recipe": json.dumps(recipe)})
        self.assertEqual(response.status_code, 201, response.content)
        item = response.json()
        self.assertEqual({(v["width"], v["height"]) for v in item["variants"]}, {(6, 16)})
        self.assertEqual(TenantAsset.objects.filter(portfolio=self.site).count(), 3)
        edit = TenantImageEdit.objects.get(original__portfolio=self.site)
        self.assertEqual(edit.original_id, edit.source_id)
        with storages["tenant_private"].open(edit.original.storage_key, "rb") as stream:
            self.assertEqual(stream.read(), original)
        endpoint = reverse("tenant-media-edit", kwargs={"site_id": self.site.pk, "bundle": item["id"]})
        data = self.client.get(endpoint).json()
        self.assertEqual(data["recipe"], recipe)
        preview = self.client.get(data["sourcePreviewUrl"])
        self.assertEqual(preview.status_code, 200)
        self.assertEqual(Image.open(BytesIO(b"".join(preview.streaming_content))).size, (16, 12))
        self.client.force_login(self.outsider)
        self.assertEqual(self.client.get(data["sourcePreviewUrl"]).status_code, 404)
        self.client.force_login(self.owner)
        restored = self.client.post(endpoint, json.dumps(FULL_RECIPE), content_type="application/json")
        self.assertEqual(restored.status_code, 201, restored.content)
        self.assertEqual({(v["width"], v["height"]) for v in restored.json()["variants"]}, {(16, 12)})
        self.assertEqual(self.client.post(url, {"image": SimpleUploadedFile("bad.png", original), "recipe": "{}"}).status_code, 400)
