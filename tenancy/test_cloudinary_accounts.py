from io import BytesIO
from unittest.mock import patch
from cryptography.fernet import Fernet
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase, Client, override_settings
from django.urls import reverse
from tenancy.models import ArtistAccount,TenantCloudinaryConnection
from tenancy.cloudinary_accounts import seal,unseal,store_for_account,CloudinaryConnectionError
from tenancy.cloudinary_references import dedicated_url
from tenancy.cloudinary_account_storage import TenantCloudinaryStorage

KEY=Fernet.generate_key().decode()
METRICS={"credits":{"used":20,"limit":25,"remaining":5},
         "storage":{"used":100,"limit":None,"remaining":None},
         "bandwidth":{"used":200,"limit":None,"remaining":None},
         "transformations":{"used":10,"limit":None,"remaining":None}}

@override_settings(TENANT_CLOUDINARY_CREDENTIAL_KEY=KEY)
class CloudinaryAccountsTests(TestCase):
    def setUp(self):
        cache.clear()
        self.account=ArtistAccount.objects.create(name="A",slug="cloud-a")
        self.other=ArtistAccount.objects.create(name="B",slug="cloud-b")
        self.admin=get_user_model().objects.create_superuser(username="cloud-admin",email="a@example.test",password="test-only")
        self.user=get_user_model().objects.create_user("cloud-customer")
        self.url=reverse("platform-cloudinary-account",args=[self.account.pk])
        self.payload={"operation":"save","cloud_name":"independent-a","api_key":"test-key","api_secret":"test-secret"}
    @patch("tenancy.cloudinary_account_manager.query_usage",return_value=METRICS)
    def test_manage_permissions_encryption_and_no_secret_rendering(self,query):
        self.client.force_login(self.user)
        self.assertEqual(self.client.post(self.url,self.payload).status_code,403)
        csrf=Client(enforce_csrf_checks=True)
        csrf.force_login(self.admin)
        self.assertEqual(csrf.post(self.url,self.payload).status_code,403)
        self.client.force_login(self.admin)
        self.assertEqual(self.client.post(self.url,self.payload).status_code,302)
        c=TenantCloudinaryConnection.objects.get(account=self.account)
        self.assertNotIn(b"test-secret",bytes(c.encrypted_credentials))
        self.assertNotIn(b"test-key",bytes(c.encrypted_credentials))
        self.assertEqual(unseal(c),("test-key","test-secret"))
        self.assertEqual(c.usage_snapshot,METRICS)
        query.assert_called_once_with("independent-a",("test-key","test-secret"))
        page=self.client.get(reverse("platform-manager"))
        self.assertContains(page,"independent-a")
        self.assertNotContains(page,"test-secret")
        self.assertNotContains(page,"test-key")
        self.assertContains(page,"Consumo de 80% ou mais.")
    @patch("tenancy.cloudinary_account_manager.query_usage",return_value=METRICS)
    def test_conflicts_and_failed_rotation_preserve_existing(self,query):
        self.client.force_login(self.admin)
        self.client.post(self.url,self.payload)
        old=TenantCloudinaryConnection.objects.get(account=self.account)
        self.client.post(reverse("platform-cloudinary-account",args=[self.other.pk]),self.payload)
        self.assertFalse(TenantCloudinaryConnection.objects.filter(account=self.other).exists())
        cache.clear()
        self.client.post(self.url,{**self.payload,"cloud_name":"different"})
        old.refresh_from_db()
        self.assertEqual(old.cloud_name,"independent-a")
        cache.clear()
        query.side_effect=CloudinaryConnectionError
        self.client.post(self.url,{**self.payload,"api_secret":"new-secret"})
        old.refresh_from_db()
        self.assertEqual(unseal(old),("test-key","test-secret"))
        self.assertEqual(old.usage_snapshot,METRICS)
    @patch("tenancy.cloudinary_accounts.provider_request")
    def test_routing_and_fail_closed(self,provider):
        c=TenantCloudinaryConnection.objects.create(account=self.account,cloud_name="independent-a",
            encrypted_credentials=seal(self.account.pk,"independent-a","a-key","a-secret"))
        def upload(method,cloud,credentials,path,**kwargs):
            self.assertEqual((method,cloud,credentials,path),("POST","independent-a",("a-key","a-secret"),"image/upload"))
            return {"public_id":kwargs["data"]["public_id"],"resource_type":"image","type":"upload","format":"png"}
        provider.side_effect=upload
        name=store_for_account(self.account.pk,BytesIO(b"synthetic"),"png")
        self.assertTrue(dedicated_url(name).startswith("https://res.cloudinary.com/independent-a/image/upload/"))
        self.assertLessEqual(len(name),100)
        self.assertIsNone(store_for_account(self.other.pk,BytesIO(b"synthetic"),"png"))
        with override_settings(TENANT_CLOUDINARY_CREDENTIAL_KEY=Fernet.generate_key().decode()):
            with self.assertRaises(CloudinaryConnectionError):
                store_for_account(self.account.pk,BytesIO(b"synthetic"),"png")
        c.account=self.other
        with self.assertRaises(CloudinaryConnectionError):
            unseal(c)
        self.assertEqual(provider.call_count,1)
        with patch("cloudinary_storage.storage.MediaCloudinaryStorage.delete") as delete:
            storage=object.__new__(TenantCloudinaryStorage)
            self.assertEqual(storage.url(name),dedicated_url(name))
            storage.delete(name)
            delete.assert_not_called()

    @patch("tenancy.cloudinary_accounts.requests.request")
    def test_provider_transport_uses_explicit_credentials_and_no_redirects(self, request):
        from tenancy.cloudinary_accounts import query_usage
        response=request.return_value
        response.status_code=200
        response.json.return_value={"credits":{"usage":7,"limit":25}}
        self.assertEqual(query_usage("independent-a",("key","secret"))["credits"]["remaining"],18)
        request.assert_called_once_with("GET","https://api.cloudinary.com/v1_1/independent-a/usage",auth=("key","secret"),timeout=(5,10),allow_redirects=False)
        response.status_code=302
        with self.assertRaises(CloudinaryConnectionError):
            query_usage("independent-a",("key","secret"))
