import os
import unittest
from unittest.mock import patch
from urllib.error import URLError
from server import get_recording_evidence, provider_evidence, search_tracks

CODE = "USWB10102190"


class EvidenceTests(unittest.TestCase):
    def test_no_isrc_never_uses_title_fallback(self):
        with patch("server.fetch") as fetch:
            self.assertEqual(provider_evidence({"duration_ms": 253000}, [])["status"], "exact_preview_unverified")
            fetch.assert_not_called()

    def test_other_cut_and_wrong_code_are_not_playable(self):
        provider = {"id": 4091206, "isrc": CODE, "duration": 311, "preview": "https://example.invalid/sample"}
        with patch("server.fetch", return_value=provider):
            self.assertEqual(provider_evidence({"duration_ms": 253000}, [CODE])["status"], "exact_preview_unverified")
            self.assertEqual(provider_evidence({"duration_ms": 311000}, ["USWB12001209"])["status"], "exact_preview_unverified")

    def test_reported_preview_is_not_measured_or_heard(self):
        provider = {"id": 4091206, "isrc": CODE, "duration": 311, "preview": "https://example.invalid/sample"}
        with patch("server.fetch", return_value=provider):
            value = provider_evidence({"duration_ms": 311000}, [CODE])
            self.assertEqual(value["status"], "provider_reports_preview")
            self.assertFalse(value["playback_verified"])
            self.assertFalse(value["measurement_verified"])
            self.assertNotIn("preview_url", value)

    def test_local_default_does_not_fall_through_to_public_search(self):
        with patch.dict(os.environ, {}, clear=True), patch("server.fetch") as fetch:
            self.assertEqual(search_tracks("unreleased track")["status"], "not_configured")
            self.assertEqual(get_recording_evidence("take-a")["status"], "not_configured")
            fetch.assert_not_called()

    def test_public_outage_and_invalid_uuid_have_explicit_states(self):
        with patch("server.fetch", side_effect=URLError("test")) as fetch:
            self.assertEqual(get_recording_evidence("https://example.invalid", "public_reference")["status"], "invalid_id")
            fetch.assert_not_called()
            self.assertEqual(search_tracks("Tom Petty - It's Good to Be King", "public_reference")["status"], "provider_unavailable")
