"""Testes determinísticos: nenhum servidor, DNS, SMTP nem e-mail real."""
import copy
import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from src.bulletin import bulletin_digest, render_bulletin, validate_snapshot
from src.bulletin_delivery import PrivateBulletinLedger

ROOT = Path(__file__).resolve().parents[1]


def baseline():
    return json.loads((ROOT / "public/data/latest.json").read_text(encoding="utf-8"))


def operational():
    item = baseline()
    item["mode"] = "operational"
    item["publication_allowed"] = True
    item["health"]["stale"] = False
    item["generated_at"] = "2026-11-18T18:00:00Z"
    item["current"] = {"quality": "validated", "station_code": "56850000",
                       "observed_at_utc": "2026-11-18T17:15:00Z", "level_cm": 272}
    item["history"] = [
        {"quality": "validated", "station_code": "56850000",
         "observed_at_utc": "2026-11-18T16:15:00Z", "level_cm": 270},
        {"quality": "validated", "station_code": "56850000",
         "observed_at_utc": "2026-11-18T17:15:00Z", "level_cm": 272}]
    return item


class TestBulletinRenderer(unittest.TestCase):
    def test_snapshot_from_site_is_only_input(self):
        content = render_bulletin(baseline())
        self.assertIn("DEMONSTRAÇÃO OFFLINE", content)
        self.assertIn("2,70 m", content)
        self.assertIn("13:15 BRT", content)
        self.assertIn("Série insuficiente", content)
        self.assertNotIn("Abrir painel público", content)

    def test_staging_payload_is_not_current_or_graph(self):
        data = baseline()
        data["mode"] = "unverified_staging"
        data["history"] = []
        data["historical_reference"] = None
        data["staging_observations"] = [
            {"raw_nivel": "270.00", "quality": ["PUBLICATION_HOLD"]},
            {"raw_nivel": "272.00", "quality": ["UNIT_UNVERIFIED"]}]
        content = render_bulletin(data)
        self.assertIn("Indisponível", content)
        self.assertNotIn("2,72 m", content)
        self.assertNotIn("2,70 m", content)
        self.assertNotIn("Gráfico</th>", content)

    def test_operational_validated_with_curve_and_public_link(self):
        content = render_bulletin(operational(), public_url="https://painel.exemplo.org.br/")
        self.assertIn("2,72 m", content)
        self.assertIn("subindo", content)
        self.assertIn("Gráfico</th>", content)
        self.assertIn("Abrir painel público", content)
        self.assertIn("não é previsão", content.lower())

    def test_stale_sensor_never_current(self):
        data = operational()
        data["current"]["observed_at_utc"] = "2026-11-18T10:00:00Z"
        content = render_bulletin(data)
        self.assertIn("Nível atual indisponível", content)

    def test_no_publication_if_health_stale(self):
        data = operational()
        data["health"]["stale"] = True
        content = render_bulletin(data, public_url="https://painel.exemplo.org.br/")
        self.assertNotIn("Abrir painel público", content)
        self.assertNotIn("Gráfico</th>", content)

    def test_unsafe_link_blocked(self):
        content = render_bulletin(operational(), public_url="javascript:alert(1)")
        self.assertNotIn("javascript:", content)

    def test_thresholds_are_hidden_until_validity_gate(self):
        data = operational()
        data["thresholds"].update(verified=True, attention_cm=300, alert_cm=320,
                                  flood_cm=360, source_document="SGB-2026")
        content = render_bulletin(data)
        self.assertIn("A CALIBRAR", content)
        self.assertNotIn("3,60 m", content)
        data["thresholds"].update(
            validity_homologated=True,
            effective_from_utc="2026-01-01T00:00:00Z",
            effective_until_utc="2026-12-31T23:59:59Z")
        content = render_bulletin(data)
        self.assertIn("3,60 m", content)

    def test_forecast_probabilities_suppressed_until_validated(self):
        data = operational()
        data["forecast"] = {"status": "validated", "probabilities": {"up": 80, "down": 20}}
        text = render_bulletin(data)
        self.assertNotIn("80%", text)
        data["forecast"].update(probabilities_homologated=True, model_version="M1",
                                validation_evidence="backtest-assinado")
        text = render_bulletin(data)
        self.assertIn("80%", text)

    def test_rain_upstream_only_quality_gate(self):
        data = operational()
        data["rainfall"] = {"status": "validated", "basins": [{
            "name": "Montante Teste", "quality": "validated",
            "accumulated_mm": 8.5, "observed_at_utc": "2026-11-18T17:00:00Z"}]}
        data["upstream"] = {"status": "validated", "stations": [{
            "name": "Estação Teste", "quality": "validated", "level_cm": 235,
            "observed_at_utc": "2026-11-18T17:00:00Z"}]}
        text = render_bulletin(data)
        self.assertIn("8.5 mm", text)
        self.assertIn("Estação Teste", text)
        data["publication_allowed"] = False
        text = render_bulletin(data)
        self.assertNotIn("8.5 mm", text)

    def test_schema_and_time_fail_closed(self):
        data = baseline()
        data["schema"] = "monitor-rio-doce.snapshot.v2"
        with self.assertRaises(ValueError):
            validate_snapshot(data)
        data = baseline()
        data["generated_at"] = "2026-11-18T16:00:00"
        with self.assertRaises(ValueError):
            render_bulletin(data)

    def test_snapshot_digest_stable_across_order(self):
        data = baseline()
        reordered = dict(reversed(list(data.items())))
        self.assertEqual(bulletin_digest(data), bulletin_digest(reordered))
        self.assertEqual(len(bulletin_digest(data)), 64)

    def test_html_escaping(self):
        data = operational()
        data["source"]["url"] = "javascript:alert(1)"
        data["rainfall"] = {"status": "validated", "basins": [{
            "name": "<script>alert(1)</script>", "quality": "validated",
            "accumulated_mm": 5, "observed_at_utc": "2026-11-18T17:00:00Z"}]}
        text = render_bulletin(data)
        self.assertNotIn("<script>", text)
        self.assertNotIn("href='javascript:", text)


class TestPrivateLedger(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.file = Path(self.tmp.name) / "private" / "recipients.sqlite3"
        self.secret = b"synthetic_test_key_only_not_production_00001"
        self.ledger = PrivateBulletinLedger(self.file, self.secret)
        self.email = "teste@exemplo.invalid"
        self.digest = hashlib.sha256(b"snapshot").hexdigest()
        self.when = "2026-11-18T18:00:00Z"

    def test_pending_has_no_optin(self):
        rid = self.ledger.register_pending(self.email)
        status, receipt = self.ledger.reserve(rid, self.digest, self.when)
        self.assertEqual((status, receipt), ("NO_OPT_IN", None))

    def test_confirmation_requires_proof(self):
        self.ledger.register_pending(self.email)
        with self.assertRaises(ValueError):
            self.ledger.confirm_opt_in(self.email, self.when, "x")

    def test_offline_receipt_and_dedup(self):
        rid = self.ledger.register_pending(self.email)
        self.ledger.confirm_opt_in(self.email, self.when, "evidencia-fixture-001")
        status, receipt = self.ledger.reserve(rid, self.digest, self.when)
        self.assertEqual(status, "RESERVED")
        self.assertEqual(self.ledger.simulate_receipt(receipt), "SIMULATED")
        self.assertEqual(self.ledger.reserve(rid, self.digest, self.when)[0], "DUPLICATE")
        self.assertEqual(self.ledger.readback(receipt)["status"], "SIMULATED")
        self.assertNotIn("address", self.ledger.readback(receipt))

    def test_dedup_survives_restart(self):
        rid = self.ledger.register_pending(self.email)
        self.ledger.confirm_opt_in(self.email, self.when, "evidencia-fixture-001")
        status, receipt = self.ledger.reserve(rid, self.digest, self.when)
        restarted = PrivateBulletinLedger(self.file, self.secret)
        self.assertEqual(restarted.reserve(rid, self.digest, self.when)[0], "DUPLICATE")
        self.assertEqual(restarted.readback(receipt)["status"], "RESERVED")

    def test_optout_disables_new_reservation(self):
        rid = self.ledger.register_pending(self.email)
        self.ledger.confirm_opt_in(self.email, self.when, "evidencia-fixture-001")
        self.ledger.opt_out(self.email, "2026-11-18T18:15:00Z")
        self.assertEqual(self.ledger.reserve(rid, self.digest, self.when)[0], "NO_OPT_IN")

    def test_optout_after_reservation_blocks_transport(self):
        rid = self.ledger.register_pending(self.email)
        self.ledger.confirm_opt_in(self.email, self.when, "evidencia-fixture-001")
        _, receipt = self.ledger.reserve(rid, self.digest, self.when)
        self.assertTrue(self.ledger.ready_to_transport(receipt))
        self.ledger.opt_out(self.email, "2026-11-18T18:15:00Z")
        self.assertFalse(self.ledger.ready_to_transport(receipt))

    def test_different_hash_new_issue(self):
        rid = self.ledger.register_pending(self.email)
        self.ledger.confirm_opt_in(self.email, self.when, "evidencia-fixture-001")
        first = self.ledger.reserve(rid, self.digest, self.when)
        second = self.ledger.reserve(rid, hashlib.sha256(b"other").hexdigest(), self.when)
        self.assertEqual((first[0], second[0]), ("RESERVED", "RESERVED"))
        self.assertNotEqual(first[1], second[1])


if __name__ == "__main__":
    unittest.main()
