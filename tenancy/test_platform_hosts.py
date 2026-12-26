from django.test import SimpleTestCase

from config.platform_hosts import include_platform_hosts, is_platform_root_host


class PlatformHostSettingsTests(SimpleTestCase):
    def test_root_domain_adds_root_and_wildcard_once(self):
        hosts = include_platform_hosts(["localhost", "formideia.com.br"], "Formideia.com.br.")
        self.assertEqual(hosts, ["localhost", "formideia.com.br", ".formideia.com.br"])
        self.assertEqual(
            include_platform_hosts(hosts, "formideia.com.br"),
            ["localhost", "formideia.com.br", ".formideia.com.br"],
        )

    def test_empty_root_domain_is_a_noop(self):
        self.assertEqual(include_platform_hosts(["localhost"], ""), ["localhost"])
        self.assertEqual(include_platform_hosts(["localhost"], None), ["localhost"])

    def test_platform_root_host_excludes_tenant_subdomains(self):
        for host in ("formideia.com.br", "Formideia.com.br.", "www.formideia.com.br", "WWW.formideia.com.br."):
            with self.subTest(host=host):
                self.assertTrue(is_platform_root_host(host, "formideia.com.br"))
        for host in ("augustodrums.formideia.com.br", "www.lulibecker.com.br", "formideia.com.br.evil.test", ""):
            with self.subTest(host=host):
                self.assertFalse(is_platform_root_host(host, "formideia.com.br"))
        self.assertFalse(is_platform_root_host("formideia.com.br", ""))
