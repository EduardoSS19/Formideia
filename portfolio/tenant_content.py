"""Explicit portfolio-scoped content access; not yet wired to legacy endpoints.

Never use the global model manager or fall back to the first profile in a
tenant-facing request. A caller must resolve membership before reading or
writing private content. This module does not enable tenant routing.
"""
from django.core.exceptions import PermissionDenied

from portfolio.models import (
    ArtistProfile, BackgroundFrame, Category, Reference, ReferenceLink,
    SocialLink, Work, WorkImage, WorkVideo,
)
from tenancy.models import ArtistMembership


WRITE_ROLES = (
    ArtistMembership.Role.OWNER,
    ArtistMembership.Role.ADMIN,
    ArtistMembership.Role.EDITOR,
)
READ_ROLES = (*WRITE_ROLES, ArtistMembership.Role.VIEWER)


class PortfolioContent:
    def __init__(self, portfolio_id):
        if portfolio_id is None:
            raise ValueError("An explicit portfolio ID is required.")
        self.portfolio_id = portfolio_id

    @classmethod
    def for_member(cls, user, portfolio_id, *, write=False):
        if not getattr(user, "is_authenticated", False) or not getattr(user, "is_active", False):
            raise PermissionDenied
        roles = WRITE_ROLES if write else READ_ROLES
        # Keep all conditions on membership in the same filter: they must
        # refer to a single membership, not different members of the account.
        allowed = ArtistProfile.objects.filter(
            pk=portfolio_id,
            account__is_active=True,
            account__memberships__user=user,
            account__memberships__is_active=True,
            account__memberships__role__in=roles,
        ).exists()
        if not allowed:
            raise PermissionDenied
        return cls(portfolio_id)

    def categories(self):
        return Category.objects.filter(portfolio_id=self.portfolio_id)

    def works(self):
        return Work.objects.filter(category__portfolio_id=self.portfolio_id)

    def work_images(self):
        return WorkImage.objects.filter(work__category__portfolio_id=self.portfolio_id)

    def work_videos(self):
        return WorkVideo.objects.filter(work__category__portfolio_id=self.portfolio_id)

    def references(self):
        return Reference.objects.filter(portfolio_id=self.portfolio_id)

    def reference_links(self):
        return ReferenceLink.objects.filter(reference__portfolio_id=self.portfolio_id)

    def social_links(self):
        return SocialLink.objects.filter(portfolio_id=self.portfolio_id)

    def background_frames(self):
        return BackgroundFrame.objects.filter(portfolio_id=self.portfolio_id)
