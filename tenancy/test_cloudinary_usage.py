from unittest.mock import patch
from django.core.cache import cache
from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.urls import reverse
from portfolio.models import ArtistProfile, Category, Work, WorkImage, LayoutRevision
from tenancy.models import ArtistAccount
from tenancy.cloudinary_usage import refresh_snapshot, get_snapshot, metric, _paths


@override_settings(CLOUDINARY_STORAGE={"CLOUD_NAME":"example","API_KEY":"test","API_SECRET":"test"})
class CloudinaryUsageTests(TestCase):
    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)
        self.account=ArtistAccount.objects.create(name="Luli",slug="luli-usage")
        self.site=ArtistProfile.objects.create(account=self.account,name="Luli",bio="",photo="sobre/profile")
        self.other=ArtistProfile.objects.create(account=self.account,name="Second",bio="",photo="sobre/profile")
        category=Category.objects.create(portfolio=self.site,title="Art",key="art")
        work=Work.objects.create(category=category,title="Draft",image="obras/draft",is_active=False)
        WorkImage.objects.create(work=work,image="obras/draft")
        LayoutRevision.objects.create(portfolio=self.site,settings={"image":"https://res.cloudinary.com/example/image/upload/w_300/v123/fundos/history.jpg"})
        self.admin=get_user_model().objects.create_superuser("cloud-admin","admin@example.test","password")
        self.user=get_user_model().objects.create_user("cloud-user")

    @patch("cloudinary.api.resources")
    @patch("cloudinary.api.usage")
    def test_inventory_deduplicates_per_account_and_paginates(self, usage, resources):
        usage.return_value={"storage":{"usage":17000,"limit":20000},"credits":{"usage":10,"limit":25}}
        resources.side_effect=[
            {"resources":[{"asset_id":"a","public_id":"media/sobre/profile","bytes":1000},{"asset_id":"b","public_id":"media/obras/draft","bytes":2000}],"next_cursor":"next"},
            {"resources":[{"asset_id":"c","public_id":"fundos/history","bytes":3000},{"asset_id":"d","public_id":"other/obras/draft","bytes":4000}]}
        ]
        result=refresh_snapshot()
        self.assertEqual(result["sites"][self.site.pk]["bytes"],6000)
        self.assertEqual(result["sites"][self.other.pk]["bytes"],1000)
        self.assertEqual(result["accounts"][self.account.pk]["bytes"],6000)
        self.assertEqual(result["original_bytes"],10000)
        self.assertEqual(result["unmatched_bytes"],4000)
        self.assertEqual(result["shared_bytes"],1000)
        self.assertEqual(result["provider"]["storage"]["remaining"],3000)
        self.assertEqual(result["provider"]["credits"]["remaining"],15)
        self.assertEqual(get_snapshot(),result)
        self.assertEqual(resources.call_args.kwargs["next_cursor"],"next")
        self.client.force_login(self.admin)
        self.assertContains(self.client.get("/gestao/"),"Cloudinary")

    def test_missing_limit_never_becomes_zero(self):
        self.assertIsNone(metric({"storage":{"usage":123}},"storage")["remaining"])
        self.assertFalse(list(_paths("https://res.cloudinary.com/another/image/upload/obras/draft.jpg","example")))
        self.assertFalse(list(_paths("https://example.test/obras/draft.jpg","example")))

    @patch("tenancy.manager.refresh_snapshot")
    def test_refresh_is_admin_only_and_throttled(self, refresh):
        url=reverse("platform-cloudinary-refresh")
        self.client.force_login(self.user)
        self.assertEqual(self.client.post(url).status_code,403)
        refresh.assert_not_called()
        self.client.force_login(self.admin)
        self.assertEqual(self.client.get(url).status_code,405)
        self.assertEqual(self.client.post(url).status_code,302)
        self.assertEqual(self.client.post(url).status_code,302)
        refresh.assert_called_once()
