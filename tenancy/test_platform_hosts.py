from django.test import SimpleTestCase

from config.platform_hosts import include_platform_hosts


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
