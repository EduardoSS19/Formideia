from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.test import TestCase
from django.urls import reverse

from portfolio.models import ArtistProfile
from tenancy.delivery_metering import delivery_summary, import_delivery_days, utc_today
from tenancy.models import ArtistAccount, TenantDeliveryDay


class DeliveryMeteringTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.a = ArtistAccount.objects.create(name="A", slug="meter-a")
        cls.b = ArtistAccount.objects.create(name="B", slug="meter-b")
        cls.site = ArtistProfile.objects.create(account=cls.a, name="Meter A", bio="")
        cls.sibling = ArtistProfile.objects.create(account=cls.a, name="Meter sibling", bio="")
        cls.other = ArtistProfile.objects.create(account=cls.b, name="Meter B", bio="")

    def record(self, **changes):
        return dict(site_id=self.site.pk, account_id=self.a.pk,
                    day=(utc_today()-timedelta(days=1)).isoformat(), channel="public",
                    quality="measured", bytes_delivered=1000, requests=10,
                    cache_hits=8, **{}) | changes

    def test_idempotent_import_and_account_aggregation(self):
        item = self.record()
        self.assertEqual(import_delivery_days([item]), 1)
        self.assertEqual(import_delivery_days([item]), 0)
        import_delivery_days([
            self.record(site_id=self.sibling.pk, quality="estimated", bytes_delivered=2000, cache_hits=None),
            self.record(channel="cms", bytes_delivered=200),
            self.record(site_id=self.other.pk, account_id=self.b.pk, bytes_delivered=9000),
        ])
        sites, accounts = delivery_summary()
        self.assertEqual(sites[self.site.pk]["public"]["measured_bytes"], 1000)
        self.assertIsNone(sites[self.site.pk]["public"]["estimated_bytes"])
        self.assertNotIn("preview", sites[self.site.pk])
        self.assertEqual(accounts[self.a.pk]["public"]["estimated_bytes"], 2000)
        self.assertEqual(accounts[self.a.pk]["public"]["measured_bytes"], 1000)
        self.assertEqual(accounts[self.a.pk]["public"]["samples"], 2)
        self.assertIsNone(accounts[self.a.pk]["public"]["cache_hits"])
        self.assertEqual(accounts[self.b.pk]["public"]["measured_bytes"], 9000)

    def test_conflicting_duplicate_rolls_back_entire_batch(self):
        import_delivery_days([self.record()])
        with self.assertRaises(ValidationError):
            import_delivery_days([self.record(channel="cms"), self.record(bytes_delivered=999)])
        self.assertEqual(TenantDeliveryDay.objects.count(), 1)

    def test_invalid_records_do_not_create_measurements(self):
        for changes in [
            {"account_id": self.b.pk}, {"bytes_delivered": -1}, {"requests": True},
            {"cache_hits": 11}, {"day": utc_today().isoformat()}, {"quality": "guess"},
            {"channel": "unknown"}, {"ip": "not retained"}, {"requests": 0},
        ]:
            with self.assertRaises(ValidationError):
                import_delivery_days([self.record(**changes)])
        self.assertFalse(TenantDeliveryDay.objects.exists())

    def test_management_restricts_access_and_marks_missing_coverage(self):
        User = get_user_model()
        admin = User.objects.create_superuser("meter-admin", "meter@example.test", "password")
        member = User.objects.create_user("meter-member")
        self.client.force_login(member)
        self.assertEqual(self.client.get(reverse("platform-manager")).status_code, 403)
        self.client.force_login(admin)
        response = self.client.get(reverse("platform-manager"))
        self.assertContains(response, "Sem medição")
        import_delivery_days([self.record()])
        response = self.client.get(reverse("platform-manager"))
        self.assertContains(response, "Tráfego de mídia")
        self.assertContains(response, "1/30")
