from django.contrib.auth import get_user_model
from django.contrib.admin.models import LogEntry
from django.test import TestCase, Client
from django.urls import reverse
from portfolio.models import ArtistProfile
from tenancy.models import ArtistAccount, ArtistMembership, ArtistDomain


class PlatformClientActionTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()
        cls.admin = User.objects.create_superuser(username="platform-client-admin", email="admin@example.test", password="test-password")
        cls.customer = User.objects.create_user(username="platform-client-owner", email="owner@example.test")
        cls.other = User.objects.create_user(username="platform-client-other", email="other@example.test")
        cls.account = ArtistAccount.objects.create(name="Existing client", slug="existing-client")
        cls.site = ArtistProfile.objects.create(name="Existing site", account=cls.account, bio="Preserved")
        cls.url = reverse("platform-client-action")

    def test_requires_global_admin_and_csrf(self):
        data = {"operation":"link","email":self.customer.email,"account_id":self.account.pk}
        self.assertEqual(self.client.post(self.url,data).status_code,302)
        self.client.force_login(self.customer)
        self.assertEqual(self.client.post(self.url,data).status_code,403)
        client = Client(enforce_csrf_checks=True)
        client.force_login(self.admin)
        self.assertEqual(client.post(self.url,data).status_code,403)
        self.assertFalse(ArtistMembership.objects.filter(account=self.account).exists())

    def test_links_existing_owner_without_mutating_site_or_privileges(self):
        self.client.force_login(self.admin)
        data = {"operation":"link","email":self.customer.email,"account_id":self.account.pk}
        self.assertEqual(self.client.post(self.url,data).status_code,302)
        self.assertEqual(self.client.post(self.url,data).status_code,302)
        self.assertEqual(ArtistMembership.objects.filter(account=self.account).count(),1)
        self.assertEqual(ArtistMembership.objects.get(account=self.account).role,"owner")
        self.site.refresh_from_db()
        self.customer.refresh_from_db()
        self.assertEqual(self.site.bio,"Preserved")
        self.assertFalse(self.customer.is_staff)
        self.assertFalse(self.customer.is_superuser)
        self.assertTrue(LogEntry.objects.filter(user=self.admin,object_id=str(self.account.pk)).exists())
        self.client.post(self.url,{**data,"email":self.other.email})
        self.assertFalse(ArtistMembership.objects.filter(account=self.account,user=self.other).exists())

    def test_provisions_pending_site_and_does_not_duplicate(self):
        self.client.force_login(self.admin)
        data = {"operation":"provision","email":self.customer.email,"name":"New client","slug":"new-client"}
        self.assertEqual(self.client.post(self.url,data).status_code,302)
        account = ArtistAccount.objects.get(slug="new-client")
        self.assertEqual(account.portfolios.count(),1)
        self.assertEqual(ArtistMembership.objects.get(account=account).user,self.customer)
        domain = ArtistDomain.objects.get(portfolio=account.portfolios.get())
        self.assertEqual(domain.status,"pending")
        self.assertFalse(domain.is_verified)
        self.client.post(self.url,data)
        self.assertEqual(account.portfolios.count(),1)
