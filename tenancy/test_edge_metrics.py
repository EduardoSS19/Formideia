from datetime import timedelta
from io import BytesIO
from unittest.mock import Mock
import json
from django.core.exceptions import ValidationError
from django.test import SimpleTestCase
from tenancy.delivery_metering import utc_today
from tenancy.edge_metrics import query_day


class EdgeMetricTests(SimpleTestCase):
    def test_query_weights_samples_and_marks_estimated(self):
        day=utc_today()-timedelta(days=2)
        row={"account_id":"2","site_id":"7","bytes_delivered":1200,"requests":10,"cache_hits":8}
        opener=Mock()
        opener.open.return_value=BytesIO(json.dumps({"data":[row],"rows":1}).encode())
        result=query_day("a"*32,"studio_media","test-token",day,opener=opener)
        self.assertEqual(result,[{"account_id":2,"site_id":7,"day":day.isoformat(),"channel":"public","quality":"estimated","bytes_delivered":1200,"requests":10,"cache_hits":8}])
        req=opener.open.call_args.args[0]
        self.assertIn(b"_sample_interval",req.data)
        self.assertIn(b"LIMIT 501 FORMAT JSON",req.data)
        self.assertEqual(req.full_url,"https://api.cloudflare.com/client/v4/accounts/"+"a"*32+"/analytics_engine/sql")

    def test_invalid_config_incomplete_response_and_fresh_day(self):
        day=utc_today()-timedelta(days=2)
        opener=Mock()
        with self.assertRaises(ValidationError):
            query_day("a"*32,"bad;query","token",day,opener=opener)
        with self.assertRaises(ValidationError):
            query_day("a"*32,"studio_media","token",utc_today(),opener=opener)
        opener.open.assert_not_called()
        opener.open.return_value=BytesIO(b'{"data":[],"rows":1}')
        with self.assertRaises(ValidationError):
            query_day("a"*32,"studio_media","token",day,opener=opener)
