from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.urls import reverse

from portfolio.models import ArtistProfile, Category, Work
from tenancy.models import (
    ArtistAccount, ArtistDomain, ArtistMembership, TenantAsset,
    TenantWorkCover, TenantWorkGalleryImage,
)


@override_settings(
    TENANT_PUBLIC_MEDIA_HOST="",
    TENANT_PUBLIC_ROUTING=True,
    PLATFORM_ROOT_DOMAIN="preview.example.test",
    ALLOWED_HOSTS=["testserver", ".preview.example.test"],
    LEGACY_SITE_HOSTS={"testserver"},
    SECURE_SSL_REDIRECT=False,
)
class DesignPreviewMediaTests(TestCase):
    def setUp(self):
        account = ArtistAccount.objects.create(name="Preview", slug="preview-test")
        self.site = ArtistProfile.objects.create(name="Preview", account=account)
        self.user = get_user_model().objects.create_user(username="preview-owner")
        ArtistMembership.objects.create(account=account, user=self.user, role=ArtistMembership.Role.OWNER)
        category = Category.objects.create(portfolio=self.site, title="Galeria", key="gallery")
        self.work = Work.objects.create(category=category, title="Obra R2")
        ArtistDomain.objects.create(portfolio=self.site, subdomain="client",
                                    status=ArtistDomain.Status.ACTIVE, is_verified=True)
        self.cover, self.cover_url = self.bundle("a" * 32)
        self.gallery, self.gallery_url = self.bundle("b" * 32)
        TenantWorkCover.objects.create(work=self.work, original=self.cover)
        TenantWorkGalleryImage.objects.create(work=self.work, original=self.gallery, position=0)
        self.preview = reverse("tenant-preview", kwargs={"site_id": self.site.pk})

    def bundle(self, bundle):
        prefix = f"sites/{self.site.pk}/bundles/{bundle}/"
        original = TenantAsset.objects.create(portfolio=self.site, storage_key=prefix+"original/"+("c"*64)+".png",
                                              size_bytes=100, state=TenantAsset.State.STORED)
        variant = "960x1280-"+("d"*64)+".png"
        TenantAsset.objects.create(portfolio=self.site, storage_key=prefix+"renditions/v1/"+variant,
                                   size_bytes=80, state=TenantAsset.State.STORED)
        url = reverse("tenant-media-preview", kwargs={"site_id": self.site.pk, "bundle": bundle, "variant": variant})
        return original, url

    @patch("tenancy.design_preview_media.enabled", return_value=True)
    def test_member_sees_private_renditions_without_public_snapshot(self, _enabled):
        self.client.force_login(self.user)
        response = self.client.get(self.preview)
        self.assertEqual(response.status_code, 200)
        item = response.json()["categorias"][0]["obras"][0]
        self.assertEqual(item["imagem"], self.cover_url)
        self.assertEqual(item["imagens"], [self.cover_url, self.gallery_url])
        self.assertEqual([m["src"] for m in item["midias"]], [self.cover_url, self.gallery_url])
        self.assertIn("no-store", response["Cache-Control"])
        self.assertNotContains(response, "/original/")

    @patch("tenancy.design_preview_media.enabled", return_value=True)
    def test_public_site_does_not_get_private_urls_even_for_member(self, _enabled):
        self.client.force_login(self.user)
        response = self.client.get("/api/portfolio/?private_design_preview=1", HTTP_HOST="client.preview.example.test")
        self.assertEqual(response.status_code, 200)
        item = response.json()["categorias"][0]["obras"][0]
        self.assertEqual(item["imagem"], "")
        self.assertEqual(item["imagens"], [])

    @patch("tenancy.design_preview_media.enabled", return_value=True)
    def test_external_published_preview_never_overlays_draft_media(self, _enabled):
        self.client.force_login(self.user)
        url=reverse("tenant-published-preview", kwargs={"site_id": self.site.pk})
        response=self.client.get(url)
        self.assertEqual(response.status_code,200)
        item=response.json()["categorias"][0]["obras"][0]
        self.assertEqual(item["imagem"],"")
        self.assertNotContains(response,self.cover_url)
        self.assertIn("no-store",response["Cache-Control"])
        self.client.force_login(get_user_model().objects.create_user(username="external-preview-outsider"))
        self.assertEqual(self.client.get(url).status_code,404)

    def test_private_preview_requires_membership(self):
        self.assertEqual(self.client.get(self.preview).status_code, 401)
        other = get_user_model().objects.create_user(username="unrelated-preview")
        self.client.force_login(other)
        self.assertEqual(self.client.get(self.preview).status_code, 404)
        self.assertEqual(self.client.get(self.cover_url).status_code, 404)
