"""Testes offline de P-E01; fixtures SINTETICAS derivadas do envelope publico P-A01."""
import hashlib
import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from src.montante import (
    STATIONS,PREDICTOR_MODELS,MultiStaging,parse_station_xml,build_url,
    estimate_lag,BadPayload
)
NOW=datetime(2026,11,18,19,35,0,tzinfo=timezone.utc)

def xml(code="56719998",hours=("2026-11-18 10:00:00","2026-11-18 11:00:00"),level="333.00"):
    rows=[]
    for h in hours:
        rows.append(f"<DadosHidrometereologicos><CodEstacao>{code}</CodEstacao>"
                    f"<DataHora>{h}</DataHora><Nivel>{level}</Nivel>"
                    "<Vazao>40.01</Vazao><Chuva>0.25</Chuva></DadosHidrometereologicos>")
    return ("<DataTable>"+"".join(rows)+"</DataTable>").encode()

class ParserTest(unittest.TestCase):
    def test_inventory(self):
        self.assertEqual(len(STATIONS),7)
        self.assertEqual(STATIONS["56825000"]["river"],"Rio Santo Antonio")
        self.assertEqual(STATIONS["56696000"]["river"],"Rio Piracicaba")

    def test_real_code_and_staging_held(self):
        rows=parse_station_xml(xml(), "56719998", NOW)
        self.assertEqual(len(rows),2)
        self.assertEqual(rows[0]["raw_nivel"],"333.00")
        self.assertIsNone(rows[0]["level_cm"])
        self.assertIsNone(rows[0]["observed_at_utc"])
        self.assertFalse(rows[0]["publication_allowed"])
        self.assertIn("TIMEZONE_UNVERIFIED",rows[0]["quality"])

    def test_identity_rejected(self):
        with self.assertRaises(BadPayload):
            parse_station_xml(xml("56719998"),"56825000",NOW)

    def test_xml_invalid(self):
        with self.assertRaises(BadPayload):
            parse_station_xml(b"<not-xml","56719998",NOW)

    def test_external_entity_prohibited(self):
        with self.assertRaises(BadPayload):
            parse_station_xml(b"<!DOCTYPE x><x/>","56719998",NOW)

    def test_negative_and_nan_rejected(self):
        for level in ("-1","NaN","10001"):
            with self.subTest(level=level):
                with self.assertRaises(BadPayload):
                    parse_station_xml(xml(level=level),"56719998",NOW)

    def test_nulls_keep_separate(self):
        row=parse_station_xml(xml().replace(b"<Nivel>333.00</Nivel>",b"<Nivel/>"),"56719998",NOW)[0]
        self.assertIsNone(row["raw_nivel"])
        self.assertEqual(row["raw_vazao"],"40.01")
        self.assertEqual(row["raw_chuva"],"0.25")

    def test_bad_station_and_range_rejected(self):
        with self.assertRaises(ValueError):build_url("00000000","2026-11-17","2026-11-18")
        with self.assertRaises(ValueError):build_url("56719998","2026-11-15","2026-11-18")

class DbTest(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.path=Path(self.tmp.name)/"p-e01.sqlite"
        self.db=MultiStaging(self.path)
    def tearDown(self):
        self.db.close()
        self.tmp.cleanup()

    def test_multistation_isolation(self):
        self.db.ingest("56719998",xml(),NOW)
        self.db.ingest("56825000",xml("56825000"),NOW)
        data=self.db.summary()
        self.assertEqual(data["stations"]["56719998"]["n_observations"],2)
        self.assertEqual(data["stations"]["56825000"]["n_observations"],2)
        self.assertEqual(data["stations"]["56850000"]["n_observations"],0)
        self.assertFalse(data["publication_allowed"])

    def test_idempotence_and_audit(self):
        a=self.db.ingest("56719998",xml(),NOW)
        b=self.db.ingest("56719998",xml(),NOW)
        self.assertEqual((a["inserted"],b["duplicates"]),(2,2))
        self.assertEqual(self.db.db.execute("SELECT count(*) FROM measurements").fetchone()[0],2)
        self.assertEqual(self.db.db.execute("SELECT count(*) FROM audit WHERE event='DUPLICATE'").fetchone()[0],2)
        self.assertEqual(a["sha256"],hashlib.sha256(xml()).hexdigest())

    def test_conflict_no_overwrite(self):
        self.db.ingest("56719998",xml(),NOW)
        r=self.db.ingest("56719998",xml(level="444.00"),NOW)
        self.assertEqual(r["conflicts"],2)
        self.assertEqual(self.db.db.execute("SELECT raw_nivel FROM measurements LIMIT 1").fetchone()[0],"333.00")

    def test_empty_discard(self):
        empty=xml().replace(b"<Nivel>333.00</Nivel>",b"<Nivel/>").replace(b"<Vazao>40.01</Vazao>",b"<Vazao/>").replace(b"<Chuva>0.25</Chuva>",b"<Chuva/>")
        r=self.db.ingest("56719998",empty,NOW)
        self.assertEqual(r["empty"],2)
        self.assertEqual(self.db.db.execute("SELECT count(*) FROM measurements").fetchone()[0],0)

    def test_gap_raw_clock_only(self):
        self.db.ingest("56719998",xml(hours=("2026-11-18 10:00:00","2026-11-18 11:00:00","2026-11-18 14:00:00")),NOW)
        st=self.db.summary()["stations"]["56719998"]
        self.assertEqual(st["typical_step_raw_minutes"],60)
        self.assertEqual(st["gap_count_estimate_raw_clock"],2)
        self.assertIsNone(st["age_minutes_verified"])

    def test_throttle_30m_per_station_and_restart(self):
        self.assertTrue(self.db.reserve_poll("56719998",NOW))
        self.assertFalse(self.db.reserve_poll("56719998",NOW+timedelta(minutes=29)))
        self.assertTrue(self.db.reserve_poll("56825000",NOW))
        self.db.close()
        self.db=MultiStaging(self.path)
        self.assertFalse(self.db.reserve_poll("56719998",NOW+timedelta(minutes=29)))
        self.assertTrue(self.db.reserve_poll("56719998",NOW+timedelta(minutes=30)))

    def test_readback_stable_on_restart(self):
        self.db.ingest("56719998",xml(),NOW)
        self.db.close()
        self.db=MultiStaging(self.path)
        self.assertEqual(self.db.summary()["stations"]["56719998"]["n_observations"],2)

    def test_lag_model_not_leaked(self):
        self.assertEqual(estimate_lag([],[])["status"],"HOLD_BACKTEST")
        self.assertIsNone(estimate_lag([],[])["lag_hours"])
        self.assertEqual(PREDICTOR_MODELS["H12"]["horizon_hours_historical"],12)
        self.assertNotEqual(PREDICTOR_MODELS["H24_SALTO_GRANDE"]["inputs"],PREDICTOR_MODELS["H24_PORTO_ESTRELA"]["inputs"])

if __name__=="__main__":unittest.main()
