"""Explicit portfolio-scoped content access; not yet wired to legacy endpoints.

Never use the global model manager or fall back to the first profile in a
tenant-facing request. A caller must resolve membership before reading or
writing private content. This module does not enable tenant routing.
"""
from django.conf import settings
from django.core.exceptions import PermissionDenied
from django.db.models import Q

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


def legacy_profile():
    """The single published site until verified host routing is implemented."""
    if settings.TENANT_PUBLIC_ROUTING:
        return ArtistProfile.objects.filter(pk=settings.LEGACY_PORTFOLIO_ID).first()
    return ArtistProfile.objects.order_by("pk").first()


def legacy_queryset(model):
    """Legacy endpoint boundary. Null ownership is reserved for old records.

    New tenant endpoints must use PortfolioContent, never this compatibility
    scope. Subqueries avoid locking nullable joined tables in PostgreSQL.
    """
    profile = legacy_profile()
    owner = Q(portfolio__isnull=True)
    if profile:
        owner |= Q(portfolio_id=profile.pk)
    if model in (Category, Reference, SocialLink, BackgroundFrame):
        return model.objects.filter(owner)
    categories = Category.objects.filter(owner).values("pk")
    if model is Work:
        return Work.objects.filter(category_id__in=categories)
    works = Work.objects.filter(category_id__in=categories).values("pk")
    if model in (WorkImage, WorkVideo):
        return model.objects.filter(work_id__in=works)
    if model is ReferenceLink:
        return model.objects.filter(reference_id__in=Reference.objects.filter(owner).values("pk"))
    raise ValueError("Unsupported legacy content model.")


def legacy_cms_allowed(user, *, write=False):
    """Existing staff can manage the legacy site, not future tenant content.

    Membership-aware staff must have an active membership of the legacy
    account; old staff without membership remain compatible until onboarding.
    Future artist accounts must not be given Django staff privileges.
    """
    if not user.is_authenticated or not user.is_active or not user.is_staff:
        return False
    if user.is_superuser:
        return True
    memberships = ArtistMembership.objects.filter(user=user)
    if not memberships.exists():
        return True
    profile = legacy_profile()
    if not profile or not profile.account_id:
        return False
    roles = WRITE_ROLES if write else READ_ROLES
    return memberships.filter(account_id=profile.account_id, is_active=True,
                              account__is_active=True, role__in=roles).exists()


def public_profile(request):
    """Only middleware-resolved tenants may select a non-legacy profile."""
    if getattr(request, "tenant_portfolio", None) is not None:
        return request.tenant_portfolio
    return legacy_profile()


def public_queryset(request, model):
    profile = getattr(request, "tenant_portfolio", None)
    if profile is None:
        return legacy_queryset(model)
    content = PortfolioContent(profile.pk)
    accessors = {
        Category: content.categories, Work: content.works,
        WorkImage: content.work_images, WorkVideo: content.work_videos,
        Reference: content.references, ReferenceLink: content.reference_links,
        SocialLink: content.social_links, BackgroundFrame: content.background_frames,
    }
    return accessors[model]()
