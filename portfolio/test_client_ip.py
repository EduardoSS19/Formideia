from django.core.exceptions import ImproperlyConfigured
from django.test import RequestFactory, SimpleTestCase, override_settings

from config.client_ip import client_ip, parse_trusted_proxy_ips


class TrustedClientIpTests(SimpleTestCase):
    def setUp(self):
        self.factory = RequestFactory()

    def request(self, peer, header="", **extra):
        return self.factory.get("/", REMOTE_ADDR=peer,
                                HTTP_X_PORTFOLIO_CLIENT_IP=header, **extra)

    @override_settings(TRUSTED_CLIENT_IP_PROXIES=frozenset())
    def test_disabled_by_default(self):
        self.assertEqual(client_ip(self.request("172.19.0.1", "203.0.113.10")), "172.19.0.1")

    @override_settings(TRUSTED_CLIENT_IP_PROXIES=frozenset({"172.19.0.1"}))
    def test_trusted_proxy_distinguishes_visitors(self):
        self.assertEqual(client_ip(self.request("172.19.0.1", "203.0.113.10")), "203.0.113.10")
        self.assertEqual(client_ip(self.request("172.19.0.1", "2001:db8::1")), "2001:db8::1")

    @override_settings(TRUSTED_CLIENT_IP_PROXIES=frozenset({"172.19.0.1"}))
    def test_untrusted_peer_cannot_spoof(self):
        self.assertEqual(client_ip(self.request("172.19.0.2", "203.0.113.10")), "172.19.0.2")

    @override_settings(TRUSTED_CLIENT_IP_PROXIES=frozenset({"172.19.0.1"}))
    def test_invalid_or_multiple_forwarded_addresses_fall_back(self):
        for header in ("", "bogus", "203.0.113.10, 203.0.113.11", "203.0.113.10:80", "fe80::1%eth0"):
            with self.subTest(header=header):
                self.assertEqual(client_ip(self.request("172.19.0.1", header)), "172.19.0.1")

    @override_settings(TRUSTED_CLIENT_IP_PROXIES=frozenset({"172.19.0.1"}))
    def test_ignores_uncontrolled_headers(self):
        request = self.request("172.19.0.1", HTTP_X_FORWARDED_FOR="203.0.113.10",
                               HTTP_CF_CONNECTING_IP="203.0.113.11")
        self.assertEqual(client_ip(request), "172.19.0.1")

    @override_settings(TRUSTED_CLIENT_IP_PROXIES=frozenset({"172.19.0.1"}))
    def test_normalizes_mapped_addresses(self):
        self.assertEqual(client_ip(self.request("::ffff:172.19.0.1", "::ffff:203.0.113.10")),
                         "203.0.113.10")

    def test_configuration_rejects_networks_and_invalid_addresses(self):
        self.assertEqual(parse_trusted_proxy_ips(""), frozenset())
        self.assertEqual(parse_trusted_proxy_ips("127.0.0.1,::1"), frozenset({"127.0.0.1", "::1"}))
        for value in ("0.0.0.0", "::", "*", "172.19.0.0/16", "bad", "224.0.0.1"):
            with self.subTest(value=value), self.assertRaises(ImproperlyConfigured):
                parse_trusted_proxy_ips(value)
