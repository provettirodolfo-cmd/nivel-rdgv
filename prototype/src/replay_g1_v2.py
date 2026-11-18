"""P-A01.G1.v2: replay integral READ-ONLY, provenance, SQLite staging e readback.
NUNCA promove XML legado a leitura atual nem executa rede. Payload permanece privado.
"""
from __future__ import annotations

import hashlib
import json
import os
import sqlite3
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from .collector import (BadPayload, Contract, SOURCE, STATION, iso_utc,
                        parse_ana_xml, raw_instant)

EXPECTED_SHA = "F0CEB068D36BF462AD1D6A9111D554BD5547EE416649E9D71274C91391397687"
CONTRACT_ID = "P-A01.G1.v2"
RECORD_COUNT = 166
VARIABLES = {"level": "raw_nivel", "flow": "raw_vazao", "rain": "raw_chuva"}
FLAGS = ("TIMEZONE_UNVERIFIED", "UNIT_UNVERIFIED", "QC_NOT_EXPOSED",
         "SOURCE_LEGACY_EOL", "PUBLICATION_HOLD")
OFFICIAL_URL = "https://sace.sgb.gov.br/doce/"


def sha256(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest().upper()


def _strict_utc(value: str) -> str:
    # Preservar literalmente a precisao subsegundo do manifesto original (7 digitos).
    # datetime do Python guarda microssegundos: nao reserializar 7 -> 6.
    dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if dt.tzinfo is None or dt.utcoffset() != timezone.utc.utcoffset(dt):
        raise BadPayload("carimbo do manifesto precisa conter offset UTC")
    if not value.endswith("Z"):
        raise BadPayload("esperado marcador UTC Z do manifesto atestado")
    return value


def _manifest_for_capture(blob: bytes, meta: dict, *, expected_sha: str = EXPECTED_SHA) -> dict:
    h = sha256(blob)
    if h != expected_sha.upper() or h != str(meta.get("sha256", "")).upper():
        raise BadPayload("SHA256 corpo XML difere do manifesto e do gate")
    if len(blob) != 53591 or len(blob) != int(meta.get("bytes", -1)):
        raise BadPayload("comprimento do XML integral nao corresponde a REV02")
    if meta.get("status") != 200 or str(meta.get("method", "")).upper() != "GET":
        raise BadPayload("HTTP/método nao atestado pelo manifesto")
    if str(meta.get("content_type", "")).lower() != "text/xml; charset=utf-8":
        raise BadPayload("content-type inesperado")
    if meta.get("record_count") != RECORD_COUNT:
        raise BadPayload("contagem diferente da prova G1")
    parsed = urlparse(meta.get("url", ""))
    if (parsed.scheme != "https" or parsed.netloc != "telemetriaws1.ana.gov.br"
        or parsed.path != "/ServiceANA.asmx/DadosHidrometeorologicos"):
        raise BadPayload("origem/rota inesperada")
    q = parse_qs(parsed.query, keep_blank_values=True)
    if q != {"codEstacao": [STATION], "dataInicio": ["17/11/2026"],
             "dataFim": ["18/11/2026"]}:
        raise BadPayload("consulta no manifesto nao equivale a P-A01 REV02")
    start = _strict_utc(meta["request_start_utc"])
    end = _strict_utc(meta["request_end_utc"])
    if start > end:
        raise BadPayload("intervalo da requisicao invertido")
    header_date = parsedate_to_datetime(meta["http_date"])
    if header_date.tzinfo is None:
        raise BadPayload("HTTP Date sem timezone")
    return {
        "source_id": SOURCE, "station_code_ana": STATION,
        "raw_http_sha256": h, "raw_http_bytes": len(blob),
        "request_url": meta["url"], "method": "GET", "http_status": 200,
        "content_type": meta["content_type"], "http_date_utc": iso_utc(header_date),
        "request_start_utc": start, "request_end_utc": end,
        # fetched == fim da aquisicao pelo cliente, NUNCA hora fisica da observacao
        "fetched_at_utc": end,
        "manifest_sha256": sha256(json.dumps(meta, sort_keys=True, ensure_ascii=False).encode("utf-8")),
    }


def _verify_original_order(raw: bytes) -> int:
    if b"<!DOCTYPE" in raw.upper() or b"<!ENTITY" in raw.upper():
        raise BadPayload("DOCTYPE e ENTITY proibidos")
    try:
        tree = ET.fromstring(raw)
    except ET.ParseError as exc:
        raise BadPayload("XML real invalido") from exc
    stamps = []
    for elem in tree.iter():
        if elem.tag.split("}")[-1] == "DadosHidrometereologicos":
            fields = {x.tag.split("}")[-1]: (x.text or "").strip() for x in elem}
            if fields.get("CodEstacao") != STATION:
                raise BadPayload("estacao divergente no corpo")
            stamps.append(raw_instant(fields["DataHora"]))
    if len(stamps) != RECORD_COUNT or stamps != sorted(stamps, reverse=True):
        raise BadPayload("quantidade ou ordenacao original difere do G1")
    if len(set(stamps)) != RECORD_COUNT:
        raise BadPayload("captura integral contem DataHora duplicada")
    return len(stamps)


class G1V2Staging:
    """Armazenamento com tabelas v2 isoladas; nao migra nem altera tabela v1."""
    def __init__(self, db_path: str | Path, raw_dir: str | Path):
        self.db_path = Path(db_path)
        self.raw_dir = Path(raw_dir)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.raw_dir.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(self.db_path, timeout=10)
        self.db.row_factory = sqlite3.Row
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.execute("PRAGMA busy_timeout=10000")
        self.db.executescript("""
        CREATE TABLE IF NOT EXISTS g1_v2_captures (
          raw_http_sha256 TEXT PRIMARY KEY,
          source_id TEXT NOT NULL,
          station_code_ana TEXT NOT NULL,
          request_url TEXT NOT NULL,
          method TEXT NOT NULL,
          http_status INTEGER NOT NULL,
          content_type TEXT NOT NULL,
          http_date_utc TEXT NOT NULL,
          request_start_utc TEXT NOT NULL,
          request_end_utc TEXT NOT NULL,
          fetched_at_utc TEXT NOT NULL,
          raw_http_bytes INTEGER NOT NULL,
          record_count INTEGER NOT NULL,
          manifest_sha256 TEXT NOT NULL,
          raw_file_path TEXT NOT NULL,
          replayed_at_utc TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS g1_v2_observations (
          source_id TEXT NOT NULL,
          station_code_ana TEXT NOT NULL,
          observed_at_raw TEXT NOT NULL,
          variable TEXT NOT NULL,
          value_raw TEXT,
          value_sha256 TEXT NOT NULL,
          raw_http_sha256 TEXT NOT NULL,
          fetched_at_utc TEXT NOT NULL,
          observed_timezone TEXT,
          observed_at_utc TEXT,
          level_cm TEXT,
          source_quality_status TEXT,
          quality_flags_json TEXT NOT NULL,
          stale INTEGER NOT NULL CHECK(stale=1),
          publication_allowed INTEGER NOT NULL CHECK(publication_allowed=0),
          PRIMARY KEY(source_id,station_code_ana,observed_at_raw,variable)
        );
        CREATE TABLE IF NOT EXISTS g1_v2_audit (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          at_utc TEXT NOT NULL, event TEXT NOT NULL,
          raw_http_sha256 TEXT, observed_at_raw TEXT,
          variable TEXT, detail TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS g1_v2_source_state (
          source_id TEXT PRIMARY KEY, state TEXT NOT NULL,
          changed_at_utc TEXT NOT NULL
        );
        """)
        self.db.commit()

    def close(self):
        self.db.close()

    def _raw_readback(self, name: str, raw: bytes) -> Path:
        path = self.raw_dir / (name + ".xml")
        if path.exists():
            if sha256(path.read_bytes()) != name:
                raise BadPayload("copia bruta persistida divergente")
        else:
            tmp = path.with_suffix(".tmp")
            try:
                with tmp.open("wb") as f:
                    f.write(raw)
                    f.flush()
                    os.fsync(f.fileno())
                if sha256(tmp.read_bytes()) != name:
                    raise BadPayload("readback da copia temp divergente")
                os.replace(tmp, path)
            finally:
                if tmp.exists():
                    tmp.unlink()
        return path

    def ingest_integral(self, xml_path: str | Path, manifest_path: str | Path,
                        at_utc: datetime) -> dict:
        # abre arquivo real em bytes, nunca reformata/reconstroi XML
        raw = Path(xml_path).read_bytes()
        manifest_bytes = Path(manifest_path).read_bytes()
        meta = json.loads(manifest_bytes.decode("utf-8-sig"))
        prov = _manifest_for_capture(raw, meta)
        prov["manifest_sha256"] = sha256(manifest_bytes)
        _verify_original_order(raw)
        at = iso_utc(at_utc)
        parsed = parse_ana_xml(raw, at_utc, Contract())
        if len(parsed) != RECORD_COUNT:
            raise BadPayload("parser nao produziu 166 observacoes")
        if parsed[0]["observed_at_raw"] != "2026-11-17 00:00:00":
            raise BadPayload("limite mais antigo divergente")
        if parsed[-1]["observed_at_raw"] != "2026-11-18 17:15:00":
            raise BadPayload("mais recente divergente")
        raw_path = self._raw_readback(prov["raw_http_sha256"], raw)
        stats = {"records": len(parsed), "variable_rows": 0, "inserted": 0,
                 "duplicates": 0, "conflicts": 0, "null_values": 0,
                 "raw_http_sha256": prov["raw_http_sha256"]}
        try:
            self.db.execute("BEGIN IMMEDIATE")
            capture = self.db.execute(
                "SELECT * FROM g1_v2_captures WHERE raw_http_sha256=?",
                (prov["raw_http_sha256"],)).fetchone()
            if capture is None:
                self.db.execute("""INSERT INTO g1_v2_captures
                  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                  (prov["raw_http_sha256"], SOURCE, STATION, prov["request_url"],
                   prov["method"], prov["http_status"], prov["content_type"],
                   prov["http_date_utc"], prov["request_start_utc"], prov["request_end_utc"],
                   prov["fetched_at_utc"], prov["raw_http_bytes"], len(parsed),
                   prov["manifest_sha256"], str(raw_path), at))
            elif (capture["manifest_sha256"] != prov["manifest_sha256"]
                  or capture["raw_file_path"] != str(raw_path)):
                raise BadPayload("manifesto de captura com mesmo SHA divergente")
            else:
                # Corrigir apenas truncamento de segundos criado na primeira tentativa
                # desta REV02; original validado em bytes no manifesto, nunca inferir hora.
                updates = {}
                for col in ("request_start_utc", "request_end_utc", "fetched_at_utc"):
                    if capture[col] != prov[col]:
                        original = datetime.fromisoformat(prov[col].replace("Z", "+00:00"))
                        if capture[col] != iso_utc(original):
                            raise BadPayload("captura existente com relogio divergente")
                        updates[col] = prov[col]
                if updates:
                    self.db.execute("""UPDATE g1_v2_captures SET
                        request_start_utc=?, request_end_utc=?, fetched_at_utc=?
                        WHERE raw_http_sha256=?""",
                        (prov["request_start_utc"], prov["request_end_utc"],
                         prov["fetched_at_utc"], prov["raw_http_sha256"]))
                    self.db.execute("""UPDATE g1_v2_observations SET fetched_at_utc=?
                        WHERE raw_http_sha256=?""",
                        (prov["fetched_at_utc"], prov["raw_http_sha256"]))
                    self.db.execute("""INSERT INTO g1_v2_audit
                        (at_utc,event,raw_http_sha256,detail) VALUES (?,?,?,?)""",
                        (at, "PRECISION_RESTORED", prov["raw_http_sha256"],
                         "carimbos originais recuperados do manifesto byte-identico"))
            for r in parsed:
                # Um registro por variavel, chave idempotente source/station/raw_time/variable.
                if r["observed_at_utc"] is not None or r["level_cm"] is not None:
                    raise BadPayload("timestamp ou unidade promovidos indevidamente")
                for variable, field in VARIABLES.items():
                    value = r[field]
                    value_hash = sha256(json.dumps(value, ensure_ascii=False).encode("utf-8"))
                    stats["variable_rows"] += 1
                    if value is None:
                        stats["null_values"] += 1
                    old = self.db.execute("""SELECT value_sha256,value_raw
                      FROM g1_v2_observations WHERE source_id=? AND station_code_ana=?
                        AND observed_at_raw=? AND variable=?""",
                        (SOURCE, STATION, r["observed_at_raw"], variable)).fetchone()
                    if old is None:
                        self.db.execute("""INSERT INTO g1_v2_observations
                          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                          (SOURCE, STATION, r["observed_at_raw"], variable, value, value_hash,
                           prov["raw_http_sha256"], prov["fetched_at_utc"], None,
                           None, None, None, json.dumps(FLAGS), 1, 0))
                        stats["inserted"] += 1
                    elif old["value_sha256"] == value_hash and old["value_raw"] == value:
                        stats["duplicates"] += 1
                    else:
                        stats["conflicts"] += 1
                        self.db.execute("""INSERT INTO g1_v2_audit
                          (at_utc,event,raw_http_sha256,observed_at_raw,variable,detail)
                          VALUES (?,?,?,?,?,?)""", (at, "CONFLICT", prov["raw_http_sha256"],
                          r["observed_at_raw"], variable, "valor divergente; original preservado"))
            self.db.execute("""INSERT INTO g1_v2_audit
              (at_utc,event,raw_http_sha256,detail) VALUES (?,?,?,?)""",
              (at, "REPLAY_REAL_XML", prov["raw_http_sha256"],
               f"total={stats['variable_rows']}; inserted={stats['inserted']}; "
               f"duplicates={stats['duplicates']}; conflicts={stats['conflicts']}"))
            self.db.execute("""INSERT INTO g1_v2_source_state VALUES (?,?,?)
              ON CONFLICT(source_id) DO NOTHING""", (SOURCE, "OFFLINE_REPLAY", at))
            self.db.commit()
        except Exception:
            self.db.rollback()
            raise
        # Readback independente da transacao: conferir contagem/hash/campos nulos e raw.
        got = self.readback(prov["raw_http_sha256"])
        if got["capture_bytes"] != len(raw) or got["capture_sha256"] != sha256(raw):
            raise RuntimeError("readback de captura divergente")
        return {**stats, "readback": got, "provenance": prov, "raw_file_path": str(raw_path)}

    def readback(self, digest: str) -> dict:
        cap = self.db.execute("SELECT * FROM g1_v2_captures WHERE raw_http_sha256=?",
                              (digest,)).fetchone()
        if cap is None:
            raise RuntimeError("captura ausente")
        saved = Path(cap["raw_file_path"]).read_bytes()
        digest_back = sha256(saved)
        rows = self.db.execute("""SELECT COUNT(*) AS n,
             SUM(CASE WHEN observed_at_utc IS NOT NULL OR level_cm IS NOT NULL OR
                           source_quality_status IS NOT NULL OR stale!=1 OR
                           publication_allowed!=0 THEN 1 ELSE 0 END) AS violations
             FROM g1_v2_observations WHERE raw_http_sha256=?""", (digest,)).fetchone()
        cnt = rows["n"]
        if digest_back != digest or cap["raw_http_bytes"] != len(saved) or rows["violations"]:
            raise RuntimeError("readback falhou (raw, hash, guardas)")
        return {"capture_sha256": digest_back, "capture_bytes": len(saved),
                "variable_rows": cnt, "gate_violations": rows["violations"] or 0,
                "http_date_utc": cap["http_date_utc"],
                "request_start_utc": cap["request_start_utc"],
                "request_end_utc": cap["request_end_utc"],
                "fetched_at_utc": cap["fetched_at_utc"],
                "manifest_sha256": cap["manifest_sha256"]}

    def record_failure(self, kind: str, at_utc: datetime):
        if kind not in ("NETWORK_ERROR", "AUTH_REQUIRED", "UPSTREAM_ERROR"):
            raise ValueError("falha nao catalogada")
        at = iso_utc(at_utc)
        with self.db:
            self.db.execute("""INSERT INTO g1_v2_source_state VALUES (?,?,?)
            ON CONFLICT(source_id) DO UPDATE SET
              state=excluded.state,changed_at_utc=excluded.changed_at_utc""",
              (SOURCE, kind, at))
            self.db.execute("""INSERT INTO g1_v2_audit
              (at_utc,event,detail) VALUES (?,?,?)""", (at, kind, "last_data_retained"))

    def snapshot_v1(self, at_utc: datetime) -> dict:
        row = self.db.execute("SELECT * FROM g1_v2_captures ORDER BY rowid DESC LIMIT 1").fetchone()
        state = self.db.execute("SELECT state,changed_at_utc FROM g1_v2_source_state WHERE source_id=?",
                                (SOURCE,)).fetchone()
        count = self.db.execute("SELECT COUNT(DISTINCT observed_at_raw) FROM g1_v2_observations").fetchone()[0]
        return {
            "schema": "monitor-rio-doce.snapshot.v1",
            "contract": CONTRACT_ID,
            "generated_at": iso_utc(at_utc),
            "mode": "unverified_staging",
            "source": {"name": SOURCE, "official_url": OFFICIAL_URL},
            "station": {"code": STATION, "name": "Governador Valadares", "river": "Rio Doce"},
            "current": None, "history": [], "historical_reference": None,
            "trend": {"status": "not_operational", "delta_cm": None},
            "forecast": {"status": "not_validated", "probabilities": None},
            "staging": {
                "record_count": count,
                "raw_http_sha256": row["raw_http_sha256"] if row else None,
                "observed_at_utc": None, "level_cm": None,
                "observed_timezone": None, "source_quality_status": None,
                "source_qc": "NOT_EXPOSED_LEGACY",
                "last_fetched_at_utc": row["fetched_at_utc"] if row else None,
                "http_date_utc": row["http_date_utc"] if row else None,
                "quality_flags": list(FLAGS),
            },
            "health": {
                "collector": "offline_replay_only",
                "upstream_available": False,
                "last_event": state["state"] if state else "NOT_FETCHED",
                "last_success_at_utc": None,
                "stale": True,
            },
            "stale": True, "publication_allowed": False,
            "disclaimer": "G1 HOLD: fonte legada sem fuso/unidade/QC/reuso homologados. Sem nivel atual.",
        }
