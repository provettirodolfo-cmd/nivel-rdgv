"""P-B01: coletor ANA legado em staging, sem publicacao nem envio.
Contrato P-A01 REV01: timezone, unidade e reuso ainda NAO homologados.
Somente biblioteca padrao Python. Sem credenciais, sem fetch por visitante.
"""
from __future__ import annotations

import hashlib
import json
import random
import sqlite3
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from email.utils import parsedate_to_datetime
from pathlib import Path
from zoneinfo import ZoneInfo

SOURCE = "ANA_LEGACY_SERVICEANA"
STATION = "56850000"
ENDPOINT = "https://telemetriaws1.ana.gov.br/ServiceANA.asmx/DadosHidrometeorologicos"
SCHEMA = "monitor-rio-doce.snapshot.v1"
MAX_BYTES = 2_000_000
UTC = timezone.utc


class SourceUnavailable(RuntimeError):
    pass


class AuthorizationRequired(SourceUnavailable):
    pass


class BadPayload(SourceUnavailable):
    pass


def iso_utc(dt: datetime) -> str:
    if dt.tzinfo is None:
        raise ValueError("instante exige timezone")
    return dt.astimezone(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


def raw_instant(s: str) -> datetime:
    return datetime.strptime(s.strip(), "%Y-%m-%d %H:%M:%S")


@dataclass(frozen=True)
class Contract:
    # Estes campos somente podem ser ligados apos HOMOLOGACAO documental.
    timezone_confirmed: bool = False
    level_unit_cm_confirmed: bool = False
    observed_timezone: str | None = None

    def __post_init__(self):
        if self.timezone_confirmed and not self.observed_timezone:
            raise ValueError("fuso homologado exige nome IANA explicito")
        if self.observed_timezone and not self.timezone_confirmed:
            raise ValueError("nao atribuir fuso a fonte sem homologacao")


def parse_ana_xml(payload: bytes, fetched_at: datetime, contract: Contract = Contract()) -> list[dict]:
    if not isinstance(payload, bytes) or len(payload) > MAX_BYTES:
        raise BadPayload("payload ausente ou acima do limite")
    if b"<!DOCTYPE" in payload.upper() or b"<!ENTITY" in payload.upper():
        raise BadPayload("DTD/entidades proibidas")
    try:
        root = ET.fromstring(payload)
    except ET.ParseError as exc:
        raise BadPayload("XML malformado") from exc
    result = []
    for node in root.iter():
        if node.tag.split("}")[-1] != "DadosHidrometereologicos":
            continue
        values = {child.tag.split("}")[-1]: (child.text or "").strip() for child in node}
        if values.get("CodEstacao") != STATION:
            raise BadPayload("codigo ANA inesperado")
        try:
            observed = raw_instant(values["DataHora"])
        except (KeyError, ValueError) as exc:
            raise BadPayload("DataHora invalida") from exc
        raw_level = values.get("Nivel") or None
        flags = ["SOURCE_QC_NOT_EXPOSED", "PUBLICATION_HOLD"]
        decimal_level = None
        if raw_level is None:
            flags.append("EMPTY")
        else:
            try:
                decimal_level = Decimal(raw_level)
                if not decimal_level.is_finite() or not (Decimal(0) <= decimal_level <= Decimal(10000)):
                    raise InvalidOperation()
            except (InvalidOperation, ValueError) as exc:
                raise BadPayload("Nivel invalido ou fora do dominio") from exc
        observed_at_utc = None
        if contract.timezone_confirmed:
            # Nunca pressupor GMT-3 pela aparencia do campo legado.
            observed_at_utc = iso_utc(observed.replace(tzinfo=ZoneInfo(contract.observed_timezone)))
            if datetime.fromisoformat(observed_at_utc.replace("Z", "+00:00")) > fetched_at.astimezone(UTC) + timedelta(minutes=5):
                raise BadPayload("horario de sensor futuro")
        else:
            flags.append("TIMEZONE_UNVERIFIED")
        level_cm = None
        if contract.level_unit_cm_confirmed and decimal_level is not None:
            level_cm = str(decimal_level)
        else:
            flags.append("UNIT_UNVERIFIED")
        result.append({
            "source": SOURCE,
            "station_code_ana": STATION,
            "observed_at_raw": observed.strftime("%Y-%m-%d %H:%M:%S"),
            "observed_timezone": contract.observed_timezone if contract.timezone_confirmed else None,
            "observed_at_utc": observed_at_utc,
            "fetched_at_utc": iso_utc(fetched_at),
            "raw_nivel": raw_level,
            "level_cm": level_cm,
            "raw_vazao": values.get("Vazao") or None,
            "raw_chuva": values.get("Chuva") or None,
            "quality": sorted(flags),
            "publication_allowed": False,
        })
    # Nenhuma ordem do XML constitui semantica de latest.
    return sorted(result, key=lambda row: row["observed_at_raw"])


def source_url(station: str, start_day: str, end_day: str) -> str:
    if station != STATION:
        raise ValueError("somente a estacao homologavel 56850000 no piloto")
    a, b = datetime.strptime(start_day, "%Y-%m-%d"), datetime.strptime(end_day, "%Y-%m-%d")
    if b < a or (b - a).days > 1:
        raise ValueError("janela de extracao limitada a ate dois dias calendario")
    query = urllib.parse.urlencode({
        "codEstacao": station,
        "dataInicio": a.strftime("%d/%m/%Y"),
        "dataFim": b.strftime("%d/%m/%Y"),
    })
    return ENDPOINT + "?" + query


def _retry_after(headers) -> float:
    raw = headers.get("Retry-After", "") if headers else ""
    try:
        return max(0.0, float(raw))
    except (ValueError, TypeError):
        try:
            dt = parsedate_to_datetime(raw)
            return max(0.0, (dt - datetime.now(UTC)).total_seconds())
        except (ValueError, TypeError, OverflowError):
            return 0.0


def fetch_ana(url: str, *, opener=urllib.request.urlopen, sleeper=time.sleep) -> bytes:
    if not url.startswith(ENDPOINT + "?"):
        raise ValueError("origem nao autorizada")
    request = urllib.request.Request(
        url, headers={"User-Agent": "NIVEL-RDGV-PB01-staging/1.0", "Accept": "text/xml"}
    )
    for attempt in range(2):  # duas tentativas totais; nao repetir 401/403
        try:
            with opener(request, timeout=10) as response:
                content_type = response.headers.get("Content-Type", "").lower()
                if "xml" not in content_type:
                    raise BadPayload("content-type nao XML")
                payload = response.read(MAX_BYTES + 1)
                if len(payload) > MAX_BYTES:
                    raise BadPayload("payload acima do limite")
                return payload
        except urllib.error.HTTPError as exc:
            if exc.code in (401, 403):
                raise AuthorizationRequired("credenciamento exigido") from None
            if exc.code not in (408, 429, 500, 502, 503, 504) or attempt:
                raise SourceUnavailable("erro HTTP da origem: " + str(exc.code)) from None
            retry_after = _retry_after(exc.headers)
            if retry_after > 30.0:
                raise SourceUnavailable("Retry-After excede orcamento de retry; aguardar proximo ciclo") from None
            delay = max(1.0 + random.random(), retry_after)
        except BadPayload:
            raise
        except (urllib.error.URLError, TimeoutError, OSError):
            if attempt:
                raise SourceUnavailable("falha de rede apos limite de tentativas") from None
            delay = 1.0 + random.random()
        sleeper(min(delay, 30.0))
    raise SourceUnavailable("tentativas esgotadas")


class Staging:
    """SQLite local de ENSAIO. D1 sera outro adapter, sem publicacao direta."""
    def __init__(self, file: str | Path):
        self.path = Path(file)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(self.path, timeout=10)
        self.db.row_factory = sqlite3.Row
        self.db.execute("PRAGMA busy_timeout=10000")
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.executescript("""
          CREATE TABLE IF NOT EXISTS observations (
             source TEXT NOT NULL, station_code_ana TEXT NOT NULL,
             observed_key TEXT NOT NULL, observed_at_raw TEXT NOT NULL,
             observed_at_utc TEXT, observed_timezone TEXT, fetched_at_utc TEXT NOT NULL,
             raw_nivel TEXT, level_cm TEXT, raw_vazao TEXT, raw_chuva TEXT,
             quality_json TEXT NOT NULL, payload_sha256 TEXT NOT NULL,
             PRIMARY KEY(source, station_code_ana, observed_key)
          );
          CREATE TABLE IF NOT EXISTS audit (
             id INTEGER PRIMARY KEY AUTOINCREMENT,
             at_utc TEXT NOT NULL, event TEXT NOT NULL, source TEXT NOT NULL,
             station_code_ana TEXT NOT NULL, observed_key TEXT,
             payload_sha256 TEXT, detail TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS poll_control (
             source TEXT NOT NULL, station_code_ana TEXT NOT NULL,
             last_attempt_utc TEXT NOT NULL,
             PRIMARY KEY(source, station_code_ana)
          );
        """)
        self.db.commit()

    def close(self):
        self.db.close()

    def audit(self, at: datetime, event: str, *, key: str | None = None,
              digest: str | None = None, detail: str = ""):
        # Nunca persistir payload bruto, URLs de credenciais, excepcao ou header Authorization.
        self.db.execute(
            "INSERT INTO audit(at_utc,event,source,station_code_ana,observed_key,payload_sha256,detail) "
            "VALUES (?,?,?,?,?,?,?)",
            (iso_utc(at), event, SOURCE, STATION, key, digest, detail),
        )
        self.db.commit()

    def reserve_poll(self, now: datetime, *, minutes: int = 30) -> bool:
        if minutes < 30:
            raise ValueError("P-A01 exige pelo menos 30 minutos ate gate de escala")
        current = iso_utc(now)
        self.db.execute("BEGIN IMMEDIATE")
        try:
            row = self.db.execute(
                "SELECT last_attempt_utc FROM poll_control WHERE source=? AND station_code_ana=?",
                (SOURCE, STATION),
            ).fetchone()
            if row is not None:
                last = datetime.fromisoformat(row["last_attempt_utc"].replace("Z", "+00:00"))
                if now.astimezone(UTC) < last + timedelta(minutes=minutes):
                    self.db.rollback()
                    return False
            self.db.execute(
                "INSERT INTO poll_control(source,station_code_ana,last_attempt_utc) "
                "VALUES (?,?,?) ON CONFLICT(source,station_code_ana) "
                "DO UPDATE SET last_attempt_utc=excluded.last_attempt_utc",
                (SOURCE, STATION, current),
            )
            self.db.commit()
            return True
        except Exception:
            self.db.rollback()
            raise

    def ingest(self, rows: list[dict], payload: bytes, at: datetime) -> dict:
        digest = hashlib.sha256(payload).hexdigest()
        stats = {"inserted": 0, "duplicates": 0, "conflicts": 0, "empty": 0, "sha256": digest}
        for r in rows:
            key = r["observed_at_utc"] or "RAW:" + r["observed_at_raw"]
            if r["raw_nivel"] is None:
                stats["empty"] += 1
                self.audit(at, "EMPTY", key=key, digest=digest)
                continue
            self.db.execute("BEGIN IMMEDIATE")
            try:
                old = self.db.execute(
                    "SELECT raw_nivel, level_cm FROM observations "
                    "WHERE source=? AND station_code_ana=? AND observed_key=?",
                    (SOURCE, STATION, key),
                ).fetchone()
                if old:
                    event = "DUPLICATE" if old["raw_nivel"] == r["raw_nivel"] and old["level_cm"] == r["level_cm"] else "CONFLICT"
                    stats["duplicates" if event == "DUPLICATE" else "conflicts"] += 1
                else:
                    self.db.execute(
                        "INSERT INTO observations VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
                        (SOURCE, STATION, key, r["observed_at_raw"], r["observed_at_utc"],
                         r["observed_timezone"], r["fetched_at_utc"], r["raw_nivel"],
                         r["level_cm"], r["raw_vazao"], r["raw_chuva"],
                         json.dumps(r["quality"], sort_keys=True), digest),
                    )
                    stats["inserted"] += 1
                    event = "INSERTED"
                self.db.execute(
                    "INSERT INTO audit(at_utc,event,source,station_code_ana,observed_key,payload_sha256,detail) "
                    "VALUES (?,?,?,?,?,?,?)",
                    (iso_utc(at), event, SOURCE, STATION, key, digest, "staging"),
                )
                self.db.commit()
                if event == "INSERTED":
                    check = self.db.execute(
                        "SELECT raw_nivel,payload_sha256 FROM observations "
                        "WHERE source=? AND station_code_ana=? AND observed_key=?",
                        (SOURCE, STATION, key),
                    ).fetchone()
                    if not check or check["raw_nivel"] != r["raw_nivel"] or check["payload_sha256"] != digest:
                        raise RuntimeError("readback de escrita falhou")
            except Exception:
                self.db.rollback()
                raise
        return stats

    def snapshot(self, generated_at: datetime) -> dict:
        observations = self.db.execute(
            "SELECT * FROM observations WHERE source=? AND station_code_ana=? "
            "ORDER BY observed_at_raw DESC LIMIT 48", (SOURCE, STATION)
        ).fetchall()
        audit_events = self.db.execute(
            "SELECT at_utc,event FROM audit WHERE source=? AND station_code_ana=? "
            "AND event IN ('FETCH_OK','FETCH_FAILED','AUTH_REQUIRED','EMPTY_RESPONSE') "
            "ORDER BY id DESC LIMIT 1", (SOURCE, STATION)
        ).fetchone()
        last_success = self.db.execute(
            "SELECT at_utc FROM audit WHERE event='FETCH_OK' AND source=? AND station_code_ana=? "
            "ORDER BY id DESC LIMIT 1", (SOURCE, STATION)
        ).fetchone()
        last_event = audit_events["event"] if audit_events else "NOT_FETCHED"
        rows = []
        for row in reversed(observations):
            item = dict(row)
            item["quality"] = json.loads(item.pop("quality_json"))
            item["stale"] = True  # staging nao converte leitura nao homologada em dado atual
            rows.append(item)
        return {
            "schema": SCHEMA,
            "generated_at": iso_utc(generated_at),
            "mode": "unverified_staging",
            "station": {"code": STATION, "name": "Governador Valadares", "river": "Rio Doce"},
            "source": {"name": SOURCE, "official_url": ENDPOINT},
            "current": None,
            "history": [],
            "staging_observations": rows,
            "historical_reference": None,
            "trend": {"status": "not_operational", "delta_cm": None},
            "forecast": {"status": "not_validated", "probabilities": None},
            "health": {
                "collector": "staging_only",
                "upstream_available": last_event == "FETCH_OK",
                "last_event": last_event,
                "last_success_at_utc": last_success["at_utc"] if last_success else None,
                "stale": True,
            },
            "publication_allowed": False,
            "disclaimer": "ENSAIO. Unidade, fuso e direitos de reuso ANA legado pendentes; sem nivel atual ou alerta.",
        }


def run_once(storage: Staging, *, now: datetime, opener=urllib.request.urlopen,
             sleeper=time.sleep, contract: Contract = Contract(), start_day: str | None = None,
             end_day: str | None = None) -> dict:
    if not storage.reserve_poll(now):
        return {"status": "CACHED", "snapshot": storage.snapshot(now)}
    first = (now.astimezone(UTC) - timedelta(days=1)).strftime("%Y-%m-%d")
    last = now.astimezone(UTC).strftime("%Y-%m-%d")
    url = source_url(STATION, start_day or first, end_day or last)
    try:
        payload = fetch_ana(url, opener=opener, sleeper=sleeper)
        rows = parse_ana_xml(payload, now, contract)
        if not rows:
            storage.audit(now, "EMPTY_RESPONSE", detail="zero_medicoes")
            return {"status": "EMPTY", "snapshot": storage.snapshot(now)}
        stats = storage.ingest(rows, payload, now)
        storage.audit(now, "FETCH_OK", digest=stats["sha256"], detail="linhas=" + str(len(rows)))
        return {"status": "CONFLICT" if stats["conflicts"] else "STAGED", "stats": stats,
                "snapshot": storage.snapshot(now)}
    except AuthorizationRequired:
        storage.audit(now, "AUTH_REQUIRED", detail="401_403")
        return {"status": "AUTH_REQUIRED", "snapshot": storage.snapshot(now)}
    except (SourceUnavailable, BadPayload, ValueError):
        storage.audit(now, "FETCH_FAILED", detail="rede_ou_contrato")
        return {"status": "UPSTREAM_ERROR", "snapshot": storage.snapshot(now)}
