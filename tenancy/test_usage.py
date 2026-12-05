from django.contrib.auth import get_user_model
from django.test import TestCase

from portfolio.models import ArtistProfile, Category, Work, WorkImage
from tenancy.models import ArtistAccount, ArtistMembership, TenantAsset
from tenancy.usage import usage_inventory


class PlatformUsageTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()
        cls.admin = User.objects.create_superuser("usage-admin", "admin@example.test", "test-password")
        cls.member = User.objects.create_user("usage-member")
        cls.account = ArtistAccount.objects.create(name="Conta Alfa", slug="usage-alfa", storage_limit_bytes=10000)
        cls.other = ArtistAccount.objects.create(name="Conta Beta", slug="usage-beta")
        ArtistMembership.objects.create(account=cls.account, user=cls.member, role="owner")
        cls.site = ArtistProfile.objects.create(account=cls.account, name="Site Alfa", bio="")
        cls.sibling = ArtistProfile.objects.create(account=cls.account, name="Site Gama", bio="")
        cls.foreign = ArtistProfile.objects.create(account=cls.other, name="Site Beta", bio="")
        ca = Category.objects.create(portfolio=cls.site, title="A", key="usage-a")
        hidden = Category.objects.create(portfolio=cls.site, title="Hidden", key="usage-hidden", is_active=False)
        cb = Category.objects.create(portfolio=cls.foreign, title="B", key="usage-b")
        work = Work.objects.create(category=ca, title="A", image="legacy/a.jpg")
        WorkImage.objects.create(work=work, image="legacy/gallery.jpg", position=0)
        Work.objects.create(category=ca, title="Draft", is_active=False)
        Work.objects.create(category=hidden, title="Hidden work")
        Work.objects.create(category=cb, title="B")
        for site, key, size, state in (
            (cls.site, "a", 1200, "stored"), (cls.site, "b", 300, "pending"),
            (cls.sibling, "c", 1000, "stored"), (cls.foreign, "d", 5000, "stored"),
            (cls.foreign, "e", 250, "failed"),
        ):
            TenantAsset.objects.create(portfolio=site, storage_key=key, size_bytes=size, state=state)

    def test_counts_and_bytes_are_not_multiplied_by_join_fanout(self):
        rows, accounts, totals = usage_inventory()
        row = next(r for r in rows if r["site"].pk == self.site.pk)
        self.assertEqual(row["works"], 3)
        self.assertEqual(row["published"], 1)
        self.assertEqual(row["drafts"], 1)
        self.assertEqual(row["hidden"], 2)
        self.assertEqual(row["legacy_refs"], 2)
        self.assertEqual(row["stored_bytes"], 1200)
        self.assertEqual(row["reserved_bytes"], 300)
        self.assertEqual(accounts[self.account.pk]["stored_bytes"], 2200)
        self.assertEqual(accounts[self.account.pk]["reserved_bytes"], 300)
        self.assertEqual(accounts[self.other.pk]["stored_bytes"], 5000)
        self.assertEqual(totals["stored_bytes"], 7200)
        self.assertEqual(totals["reserved_bytes"], 550)

    def test_management_requires_superuser_and_filters_site_rows(self):
        self.assertEqual(self.client.get("/gestao/").status_code, 302)
        self.client.force_login(self.member)
        self.assertEqual(self.client.get("/gestao/").status_code, 403)
        self.client.force_login(self.admin)
        response = self.client.get("/gestao/?q=Alfa&sort=works")
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Uso e armazenamento por site")
        self.assertEqual([row["site"].pk for row in response.context["usage_page"]], [self.site.pk, self.sibling.pk])
        self.assertEqual(response.context["usage_totals"]["stored_bytes"], 7200)
