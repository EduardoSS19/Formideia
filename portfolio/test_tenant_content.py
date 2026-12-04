from django.contrib.auth import get_user_model
from django.contrib.auth.models import AnonymousUser
from django.core.exceptions import PermissionDenied
from django.test import TestCase

from portfolio.models import (
    ArtistProfile, BackgroundFrame, Category, Reference, ReferenceLink,
    SocialLink, Work, WorkImage, WorkVideo,
)
from portfolio.tenant_content import PortfolioContent
from tenancy.models import ArtistAccount, ArtistMembership


class PortfolioContentTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.account = ArtistAccount.objects.create(name="Conta A", slug="scope-a")
        cls.other_account = ArtistAccount.objects.create(name="Conta B", slug="scope-b")
        cls.first = ArtistProfile.objects.create(name="Site A", bio="", account=cls.account)
        cls.sibling = ArtistProfile.objects.create(name="Site A2", bio="", account=cls.account)
        cls.second = ArtistProfile.objects.create(name="Site B", bio="", account=cls.other_account)
        User = get_user_model()
        cls.editor = User.objects.create_user(username="scope-editor")
        cls.viewer = User.objects.create_user(username="scope-viewer")
        cls.stranger = User.objects.create_user(username="scope-stranger", is_staff=True)
        cls.inactive_member = User.objects.create_user(username="scope-inactive")
        for user, role, active in (
            (cls.editor, ArtistMembership.Role.EDITOR, True),
            (cls.viewer, ArtistMembership.Role.VIEWER, True),
            (cls.inactive_member, ArtistMembership.Role.OWNER, False),
        ):
            ArtistMembership.objects.create(account=cls.account, user=user, role=role, is_active=active)
        ArtistMembership.objects.create(account=cls.other_account, user=cls.stranger, role=ArtistMembership.Role.OWNER)

        cls.records = {}
        for key, profile in (("first", cls.first), ("sibling", cls.sibling), ("second", cls.second), ("unassigned", None)):
            category = Category.objects.create(title=key, key="scope-" + key, portfolio=profile)
            work = Work.objects.create(category=category, title=key)
            ref = Reference.objects.create(title=key, portfolio=profile)
            cls.records[key] = {
                "categories": category.pk,
                "works": work.pk,
                "work_images": WorkImage.objects.create(work=work, image="test/image.jpg").pk,
                "work_videos": WorkVideo.objects.create(work=work, youtube_url="https://www.youtube.com/watch?v=abcdefghijk", video_id="abcdefghijk", video_title="Video", thumbnail_url="https://example.com/thumb.jpg").pk,
                "references": ref.pk,
                "reference_links": ReferenceLink.objects.create(reference=ref, text=key, url="https://example.com/").pk,
                "social_links": SocialLink.objects.create(title=key, url="https://example.com/", portfolio=profile).pk,
                "background_frames": BackgroundFrame.objects.create(image="test/background.jpg", portfolio=profile).pk,
            }

    def test_every_content_query_excludes_other_portfolios_and_unowned_rows(self):
        for profile, expected in ((self.first, "first"), (self.sibling, "sibling")):
            scoped = PortfolioContent.for_member(self.editor, profile.pk)
            for method, pk in self.records[expected].items():
                with self.subTest(portfolio=profile.pk, method=method):
                    self.assertEqual(list(getattr(scoped, method)().values_list("pk", flat=True)), [pk])
        other_scope = PortfolioContent.for_member(self.stranger, self.second.pk)
        self.assertEqual(list(other_scope.works().values_list("pk", flat=True)), [self.records["second"]["works"]])

    def test_membership_authorization_denies_cross_account_even_for_staff(self):
        for user in (AnonymousUser(), self.stranger, self.inactive_member):
            with self.subTest(user=user):
                with self.assertRaises(PermissionDenied):
                    PortfolioContent.for_member(user, self.first.pk)
        with self.assertRaises(PermissionDenied):
            PortfolioContent.for_member(self.editor, self.second.pk)
        with self.assertRaises(PermissionDenied):
            PortfolioContent.for_member(self.editor, 99999999)

    def test_viewer_cannot_write_but_editor_can(self):
        self.assertEqual(PortfolioContent.for_member(self.viewer, self.first.pk).portfolio_id, self.first.pk)
        with self.assertRaises(PermissionDenied):
            PortfolioContent.for_member(self.viewer, self.first.pk, write=True)
        self.assertEqual(PortfolioContent.for_member(self.editor, self.first.pk, write=True).portfolio_id, self.first.pk)

    def test_inactive_account_and_inactive_user_are_denied(self):
        self.account.is_active = False
        self.account.save(update_fields=["is_active"])
        with self.assertRaises(PermissionDenied):
            PortfolioContent.for_member(self.editor, self.first.pk)
        self.account.is_active = True
        self.account.save(update_fields=["is_active"])
        self.editor.is_active = False
        self.editor.save(update_fields=["is_active"])
        with self.assertRaises(PermissionDenied):
            PortfolioContent.for_member(self.editor, self.first.pk)

    def test_scope_rejects_missing_portfolio_without_fallback(self):
        with self.assertRaises(ValueError):
            PortfolioContent(None)


class LegacyIsolationApiTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        from portfolio.tenant_content import legacy_profile
        cls.legacy = legacy_profile()
        if cls.legacy is None:
            cls.legacy = ArtistProfile.objects.create(name="Legacy", bio="")
        if not cls.legacy.account_id:
            cls.legacy.account = ArtistAccount.objects.create(name="Legacy", slug="legacy-boundary")
            cls.legacy.save(update_fields=["account"])
        account = ArtistAccount.objects.create(name="Other tenant", slug="other-boundary")
        cls.other = ArtistProfile.objects.create(name="Other tenant", bio="Private profile", account=account)
        cls.legacy_category = Category.objects.create(portfolio=cls.legacy, title="Public legacy category", key="legacy-boundary-cat")
        cls.legacy_work = Work.objects.create(category=cls.legacy_category, title="Legacy work")
        cls.other_category = Category.objects.create(portfolio=cls.other, title="Other private category", key="other-boundary-cat")
        cls.other_work = Work.objects.create(category=cls.other_category, title="Other private work", is_share_image=True)
        cls.other_ref = Reference.objects.create(portfolio=cls.other, title="Other private reference")
        cls.other_image = WorkImage.objects.create(work=cls.other_work, image="test/foreign.jpg")
        User = get_user_model()
        cls.staff = User.objects.create_superuser(username="legacy-boundary-staff", password="test-legacy-pw", email="legacy@example.com")
        cls.other_staff = User.objects.create_user(username="other-boundary-staff", is_staff=True)
        ArtistMembership.objects.create(user=cls.other_staff, account=account, role=ArtistMembership.Role.OWNER)
        cls.viewer = User.objects.create_user(username="legacy-boundary-viewer", is_staff=True)
        ArtistMembership.objects.create(user=cls.viewer, account=cls.legacy.account, role=ArtistMembership.Role.VIEWER)

    def test_public_endpoint_never_includes_another_portfolio(self):
        response = self.client.get("/api/portfolio/")
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Legacy work")
        self.assertNotContains(response, "Other private")

    def test_legacy_cms_lists_and_object_ids_exclude_foreign_content(self):
        self.client.force_login(self.staff)
        self.assertNotContains(self.client.get("/api/cms/overview/"), "Other private")
        self.assertNotContains(self.client.get("/api/cms/works/"), "Other private")
        self.assertNotContains(self.client.get("/api/cms/media/"), "Other private")
        self.assertEqual(self.client.get(f"/api/cms/works/{self.other_work.pk}/").status_code, 404)
        self.assertEqual(self.client.delete(f"/api/cms/content/references/{self.other_ref.pk}/").status_code, 404)
        response = self.client.post("/api/cms/media/move/", {"type": "image", "itemId": self.other_image.pk, "workId": self.legacy_work.pk}, content_type="application/json")
        self.assertEqual(response.status_code, 404)
        self.other_image.refresh_from_db()
        self.assertEqual(self.other_image.work_id, self.other_work.pk)

    def test_staff_of_other_account_cannot_enter_legacy_cms(self):
        self.client.force_login(self.other_staff)
        for path in ("/api/cms/overview/", "/api/cms/profile/", "/api/cms/layout/", "/api/cms/media/"):
            with self.subTest(path=path):
                self.assertEqual(self.client.get(path).status_code, 403)
        self.assertEqual(self.client.get("/api/cms/sites/").status_code, 200)

    def test_viewer_cannot_mutate_legacy_content(self):
        self.client.force_login(self.viewer)
        self.assertEqual(self.client.get("/api/cms/overview/").status_code, 200)
        self.assertEqual(self.client.patch("/api/cms/layout/", {"theme": "light"}, content_type="application/json").status_code, 403)

    def test_creation_cannot_select_foreign_category(self):
        self.client.force_login(self.staff)
        response = self.client.post("/api/cms/works/create/", {"title": "Cross account", "category": self.other_category.pk}, content_type="application/json")
        self.assertEqual(response.status_code, 400)
        self.assertFalse(Work.objects.filter(title="Cross account").exists())

    def test_legacy_creation_sets_portfolio_owner(self):
        self.client.force_login(self.staff)
        response = self.client.post("/api/cms/categories/", {"title": "New legacy category", "key": "new-legacy-boundary"}, content_type="application/json")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(Category.objects.get(pk=response.json()["id"]).portfolio_id, self.legacy.pk)
