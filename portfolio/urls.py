from django.urls import path
from django.http import JsonResponse
from django.views.decorators.cache import never_cache
from functools import wraps
from .tenant_content import legacy_cms_allowed
from tenancy.views import site_registry
from studio_exhibitions.views import exhibitions, exhibition_detail
from studio_projects.views import projects, project_detail
from studio_workspace.views import workspace_preferences
from studio_forms.views import forms_list, form_detail
from studio_contracts.views import contracts, contract_detail
from tenancy.work_import_api import import_works
from studio_commerce.views import products, product_detail
from studio_agenda.views import appointments, appointment_detail
from studio_clients.views import clients, client_detail
from studio_proposals.views import proposals, proposal_detail
from tenancy.collections_api import collections, collection_detail
from tenancy.workspace_preview import published_preview
from tenancy.image_queue_api import image_intake, image_status
from tenancy.media_api import media_library, media_preview, work_cover, work_gallery, media_edit
from tenancy.cloudinary_media_api import cloudinary_cover, cloudinary_gallery, cloudinary_gallery_item, cloudinary_gallery_delete
from tenancy.cloudinary_original_api import originals, original_download
from tenancy.private_api import (
    site_overview, site_profile, site_layout, site_layout_history, site_works, site_analytics,
    site_work_detail, site_work_create, site_work_publish, site_work_bulk_publish,
    site_work_videos, site_work_video_update, site_work_video_delete, site_category_work_order,
    site_categories, site_category_detail, site_preview, site_reusable_images,
    site_content, site_content_detail, site_content_toggle,
)

from .cms_analytics import cms_analytics
from .cms_utilities import cms_reusable_images, cms_export
from .cms_layout_api import cms_layout, cms_layout_history
from .cms_media_api import cms_media_library, cms_media_move
from .cms_content_api import cms_content, cms_content_detail, cms_content_toggle

from .cms_api import cms_overview, cms_work_cover_upload, cms_work_create, cms_work_gallery, cms_work_gallery_delete, cms_work_gallery_item, cms_work_video_delete, cms_work_video_update, cms_work_videos, cms_work_update, cms_work_preview, cms_work_publish, cms_work_bulk_publish, cms_work_delete, cms_works, cms_categories, cms_category_update, cms_category_work_order, cms_category_work_order_preview, cms_profile, cms_profile_photo_upload, cms_profile_brand_image_upload
from .views import contact, portfolio_data


urlpatterns = [
    path("portfolio/", portfolio_data, name="portfolio-data"),
    path("contact/", contact, name="contact"),
    path("cms/sites/", site_registry, name="cms-sites"),
    path("cms/sites/<int:site_id>/published-preview/", published_preview, name="tenant-published-preview"),
    path("cms/sites/<int:site_id>/collections/", collections, name="tenant-collections"),
    path("cms/sites/<int:site_id>/collections/<int:collection_id>/", collection_detail, name="tenant-collection-detail"),
    path("cms/sites/<int:site_id>/proposals/", proposals, name="tenant-proposals"),
    path("cms/sites/<int:site_id>/proposals/<int:proposal_id>/", proposal_detail, name="tenant-proposal-detail"),
    path("cms/sites/<int:site_id>/clients/", clients, name="tenant-clients"),
    path("cms/sites/<int:site_id>/clients/<int:client_id>/", client_detail, name="tenant-client-detail"),
    path("cms/sites/<int:site_id>/appointments/", appointments, name="tenant-appointments"),
    path("cms/sites/<int:site_id>/appointments/<int:appointment_id>/", appointment_detail, name="tenant-appointment-detail"),
    path("cms/sites/<int:site_id>/products/", products, name="tenant-products"),
    path("cms/sites/<int:site_id>/products/<int:product_id>/", product_detail, name="tenant-product-detail"),
    path("cms/sites/<int:site_id>/forms/", forms_list, name="tenant-forms"),
    path("cms/sites/<int:site_id>/forms/<int:form_id>/", form_detail, name="tenant-form-detail"),
    path("cms/sites/<int:site_id>/contracts/", contracts, name="tenant-contracts"),
    path("cms/sites/<int:site_id>/contracts/<int:contract_id>/", contract_detail, name="tenant-contract-detail"),
    path("cms/sites/<int:site_id>/works/import/", import_works, name="tenant-works-import"),
    path("cms/sites/<int:site_id>/exhibitions/", exhibitions, name="tenant-exhibitions"),
    path("cms/sites/<int:site_id>/exhibitions/<int:exhibition_id>/", exhibition_detail, name="tenant-exhibition-detail"),
    path("cms/sites/<int:site_id>/projects/", projects, name="tenant-projects"),
    path("cms/sites/<int:site_id>/projects/<int:project_id>/", project_detail, name="tenant-project-detail"),
    path("cms/sites/<int:site_id>/overview/", site_overview, name="tenant-overview"),
    path("cms/sites/<int:site_id>/preferences/", workspace_preferences, name="tenant-workspace-preferences"),
    path("cms/sites/<int:site_id>/analytics/", site_analytics, name="tenant-analytics"),
    path("cms/sites/<int:site_id>/content/", site_content, name="tenant-content"),
    path("cms/sites/<int:site_id>/content/<str:content_type>/<int:item_id>/", site_content_detail, name="tenant-content-detail"),
    path("cms/sites/<int:site_id>/content/<str:content_type>/<int:item_id>/toggle/", site_content_toggle, name="tenant-content-toggle"),
    path("cms/sites/<int:site_id>/preview/", site_preview, name="tenant-preview"),
    path("cms/sites/<int:site_id>/media/uploads/", image_intake, name="tenant-image-intake"),
    path("cms/sites/<int:site_id>/media/uploads/<uuid:job_id>/", image_status, name="tenant-image-status"),
    path("cms/sites/<int:site_id>/media/library/", media_library, name="tenant-media-library"),
    path("cms/sites/<int:site_id>/media/library/<str:bundle>/edit/", media_edit, name="tenant-media-edit"),
    path("cms/sites/<int:site_id>/media/library/<str:bundle>/<str:variant>/", media_preview, name="tenant-media-preview"),
    path("cms/sites/<int:site_id>/media/reusable/", site_reusable_images, name="tenant-reusable-images"),
    path("cms/sites/<int:site_id>/profile/", site_profile, name="tenant-profile"),
    path("cms/sites/<int:site_id>/layout/", site_layout, name="tenant-layout"),
    path("cms/sites/<int:site_id>/layout/history/", site_layout_history, name="tenant-layout-history"),
    path("cms/sites/<int:site_id>/works/", site_works, name="tenant-works"),
    path("cms/sites/<int:site_id>/works/create/", site_work_create, name="tenant-work-create"),
    path("cms/sites/<int:site_id>/works/bulk-publish/", site_work_bulk_publish, name="tenant-work-bulk-publish"),
    path("cms/sites/<int:site_id>/works/<int:work_id>/", site_work_detail, name="tenant-work-detail"),
    path("cms/sites/<int:site_id>/works/<int:work_id>/cover/", work_cover, name="tenant-work-cover"),
    path("cms/sites/<int:site_id>/works/<int:work_id>/cloudinary-cover/", cloudinary_cover, name="tenant-cloudinary-cover"),
    path("cms/sites/<int:site_id>/works/<int:work_id>/originals/", originals, name="tenant-cloudinary-originals"),
    path("cms/sites/<int:site_id>/works/<int:work_id>/originals/<int:original_id>/download/", original_download, name="tenant-cloudinary-original-download"),
    path("cms/sites/<int:site_id>/works/<int:work_id>/gallery/", cloudinary_gallery, name="tenant-cloudinary-gallery"),
    path("cms/sites/<int:site_id>/works/<int:work_id>/gallery/<int:image_id>/", cloudinary_gallery_item, name="tenant-cloudinary-gallery-item"),
    path("cms/sites/<int:site_id>/works/<int:work_id>/gallery/<int:image_id>/delete/", cloudinary_gallery_delete, name="tenant-cloudinary-gallery-delete"),
    path("cms/sites/<int:site_id>/works/<int:work_id>/private-gallery/", work_gallery, name="tenant-work-private-gallery"),
    path("cms/sites/<int:site_id>/works/<int:work_id>/publish/", site_work_publish, name="tenant-work-publish"),
    path("cms/sites/<int:site_id>/works/<int:work_id>/videos/", site_work_videos, name="tenant-work-videos"),
    path("cms/sites/<int:site_id>/works/<int:work_id>/videos/<int:video_id>/", site_work_video_update, name="tenant-work-video-update"),
    path("cms/sites/<int:site_id>/works/<int:work_id>/videos/<int:video_id>/delete/", site_work_video_delete, name="tenant-work-video-delete"),
    path("cms/sites/<int:site_id>/categories/<int:category_id>/works/order/", site_category_work_order, name="tenant-category-work-order"),
    path("cms/sites/<int:site_id>/categories/", site_categories, name="tenant-categories"),
    path("cms/sites/<int:site_id>/categories/<int:category_id>/", site_category_detail, name="tenant-category-detail"),
    path("cms/overview/", cms_overview, name="cms-overview"),
    path("cms/media/", cms_media_library, name="cms-media-library"),
    path("cms/media/reusable/", cms_reusable_images, name="cms-reusable-images"),
    path("cms/export/", cms_export, name="cms-export"),
    path("cms/media/move/", cms_media_move, name="cms-media-move"),
    path("cms/content/", cms_content, name="cms-content"),
    path("cms/content/<str:content_type>/<int:item_id>/", cms_content_detail, name="cms-content-detail"),
    path("cms/content/<str:content_type>/<int:item_id>/toggle/", cms_content_toggle, name="cms-content-toggle"),
    path("cms/profile/", cms_profile, name="cms-profile"),
    path("cms/layout/", cms_layout, name="cms-layout"),
    path("cms/layout/history/", cms_layout_history, name="cms-layout-history"),
    path("cms/profile/photo/", cms_profile_photo_upload, name="cms-profile-photo-upload"),
    path("cms/profile/brand-image/", cms_profile_brand_image_upload, name="cms-profile-brand-image-upload"),
    path("cms/analytics/", cms_analytics, name="cms-analytics"),
    path("cms/works/", cms_works, name="cms-works"),
    path("cms/categories/", cms_categories, name="cms-categories"),
    path("cms/categories/<int:category_id>/", cms_category_update, name="cms-category-update"),
    path("cms/categories/<int:category_id>/works/order/", cms_category_work_order, name="cms-category-work-order"),
    path("cms/categories/<int:category_id>/works/preview/", cms_category_work_order_preview, name="cms-category-work-order-preview"),
    path("cms/works/create/", cms_work_create, name="cms-work-create"),
    path("cms/works/bulk-publish/", cms_work_bulk_publish, name="cms-work-bulk-publish"),
    path("cms/works/<int:work_id>/delete/", cms_work_delete, name="cms-work-delete"),
    path("cms/works/<int:work_id>/", cms_work_update, name="cms-work-update"),
    path("cms/works/<int:work_id>/preview/", cms_work_preview, name="cms-work-preview"),
    path("cms/works/<int:work_id>/publish/", cms_work_publish, name="cms-work-publish"),
    path("cms/works/<int:work_id>/cover/", cms_work_cover_upload, name="cms-work-cover-upload"),
    path("cms/works/<int:work_id>/gallery/", cms_work_gallery, name="cms-work-gallery"),
    path("cms/works/<int:work_id>/gallery/<int:image_id>/", cms_work_gallery_item, name="cms-work-gallery-item"),
    path("cms/works/<int:work_id>/gallery/<int:image_id>/delete/", cms_work_gallery_delete, name="cms-work-gallery-delete"),
    path("cms/works/<int:work_id>/videos/", cms_work_videos, name="cms-work-videos"),
    path("cms/works/<int:work_id>/videos/<int:video_id>/", cms_work_video_update, name="cms-work-video-update"),
    path("cms/works/<int:work_id>/videos/<int:video_id>/delete/", cms_work_video_delete, name="cms-work-video-delete"),
]

# Until tenant routing is enabled, all existing CMS routes are legacy-only.
# This central boundary also covers endpoints with their own inline staff checks.
def _legacy_only(view):
    @wraps(view)
    @never_cache
    def wrapped(request, *args, **kwargs):
        if request.user.is_authenticated and not legacy_cms_allowed(
            request.user, write=request.method not in ("GET", "HEAD", "OPTIONS")
        ):
            return JsonResponse({"error": "staff_required"}, status=403)
        return view(request, *args, **kwargs)
    return wrapped


for pattern in urlpatterns:
    if pattern.name.startswith("cms-") and pattern.name != "cms-sites":
        pattern.callback = _legacy_only(pattern.callback)
