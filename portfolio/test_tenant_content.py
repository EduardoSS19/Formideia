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
