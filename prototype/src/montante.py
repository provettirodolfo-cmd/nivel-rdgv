"""P-E01: serie multiestacao em staging. Nao publica alertas, probabilidades ou previsoes."""
from __future__ import annotations

import hashlib
import json
import sqlite3
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from collections import Counter
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path

from .collector import ENDPOINT, MAX_BYTES, SOURCE, BadPayload, AuthorizationRequired, SourceUnavailable, iso_utc

# Topologia historica: P-A02 REV00 (18/11/2026); status operacional e datum vertical desconhecidos.
# datum aqui significa exclusivamente referencial GEOGRAFICO de coordenadas, NAO zero da regua.
STATIONS = {
    "56850000": {"name":"Governador Valadares","river":"Rio Doce","role":"target","coordinate_datum":"SAD-69 (ficha historica; confirmar)"},
    "56719998": {"name":"Belo Oriente","river":"Rio Doce","role":"mainstem_12h","coordinate_datum":"UNVERIFIED"},
    "56825000": {"name":"Naque Velho","river":"Rio Santo Antonio","role":"tributary_12h","coordinate_datum":"Corrego Alegre (ficha historica; confirmar)"},
    "56539000": {"name":"Cachoeira dos Oculos Montante","river":"Rio Doce","role":"mainstem_24h","coordinate_datum":"UNVERIFIED"},
    "56696000": {"name":"Mario de Carvalho","river":"Rio Piracicaba","role":"tributary_24h","coordinate_datum":"UNVERIFIED"},
    "56661000": {"name":"Nova Era Telemetrica","river":"Rio Piracicaba","role":"upstream_aux","coordinate_datum":"UNVERIFIED"},
    "56110005": {"name":"Ponte Nova Jusante","river":"Rio Piranga","role":"headwater_aux","coordinate_datum":"UNVERIFIED"},
}
PREDICTOR_MODELS = {
    "H12": {"inputs":["56719998","56825000"], "target":"56850000", "horizon_hours_historical":12,"source":"SGB SAH Doce 2022 secao 6.7","status":"NOT_BACKTESTED"},
    "H24_PORTO_ESTRELA": {"inputs":["56539000","56696000","UHE_PORTO_ESTRELA_DEFLUENCIA"],"target":"56850000","horizon_hours_historical":24,"source":"SGB SAH Doce 2022 secao 6.7","status":"HOLD_PLANT_SERIES"},
    "H24_SALTO_GRANDE": {"inputs":["56539000","56696000","UHE_SALTO_GRANDE_DEFLUENCIA"],"target":"56850000","horizon_hours_historical":24,"source":"SGB SAH Doce 2022 Tabela 4","status":"HOLD_DOCUMENT_CONFLICT"},
}

def build_url(station: str, start_day: str, end_day: str) -> str:
    if station not in STATIONS:
        raise ValueError("codigo ANA fora do inventario P-A02")
    a, b = (datetime.strptime(v, "%Y-%m-%d") for v in (start_day, end_day))
    if b < a or (b - a).days > 1:
        raise ValueError("janela maxima: dois dias calendario")
    return ENDPOINT + "?" + urllib.parse.urlencode({
        "codEstacao":station,"dataInicio":a.strftime("%d/%m/%Y"),"dataFim":b.strftime("%d/%m/%Y")
    })

def _parse_number(text: str | None, field: str) -> str | None:
    if text is None or not str(text).strip():
        return None
    try:
        val = Decimal(str(text).strip())
    except InvalidOperation as exc:
        raise BadPayload(field + " invalido") from exc
    if not val.is_finite() or val < 0:
        raise BadPayload(field + " invalido ou negativo")
    if field == "Nivel" and val > 10000:
        raise BadPayload("Nivel fora do dominio defensivo")
    return str(val)

def parse_station_xml(xml: bytes, station: str, fetched_at_utc: datetime) -> list[dict]:
    if station not in STATIONS:
        raise ValueError("estacao nao inventariada")
    if fetched_at_utc.tzinfo is None:
        raise ValueError("fetched_at exige timezone")
    if not xml or len(xml) > MAX_BYTES:
        raise BadPayload("payload vazio ou excedido")
    if b"<!DOCTYPE" in xml.upper() or b"<!ENTITY" in xml.upper():
        raise BadPayload("DTD proibido")
    try:
        root = ET.fromstring(xml)
    except ET.ParseError as exc:
        raise BadPayload("XML malformado") from exc
    rows = []
    for node in root.iter():
        if node.tag.split("}")[-1] != "DadosHidrometereologicos":
            continue
        x = {child.tag.split("}")[-1]:(child.text or "").strip() for child in node}
        if x.get("CodEstacao") != station:
            raise BadPayload("identidade ANA incompatível com consulta")
        try:
            ts = datetime.strptime(x["DataHora"], "%Y-%m-%d %H:%M:%S")
        except (KeyError, ValueError) as exc:
            raise BadPayload("DataHora ausente/invalida") from exc
        data = {key:_parse_number(x.get(key),key) for key in ("Nivel","Vazao","Chuva")}
        quality = ["TIMEZONE_UNVERIFIED","UNIT_UNVERIFIED","SOURCE_QC_NOT_EXPOSED","PUBLICATION_HOLD"]
        if all(v is None for v in data.values()):
            quality.append("EMPTY_MEASUREMENT")
        rows.append({
            "station_code_ana":station, "river":STATIONS[station]["river"],
            "observed_at_raw":ts.strftime("%Y-%m-%d %H:%M:%S"),
            "observed_at_utc":None, "observed_timezone":None,
            "fetched_at_utc":iso_utc(fetched_at_utc),
            "raw_nivel":data["Nivel"],"level_cm":None,
            "raw_vazao":data["Vazao"],"discharge_m3s":None,
            "raw_chuva":data["Chuva"],"rain_mm":None,
            "gauge_vertical_datum":None, "coordinate_datum":STATIONS[station]["coordinate_datum"],
            "quality":quality,"publication_allowed":False,
        })
    return sorted(rows,key=lambda x:x["observed_at_raw"])

def fetch_station(station: str, start_day: str, end_day: str, *, opener=urllib.request.urlopen) -> tuple[bytes,str]:
    request = urllib.request.Request(build_url(station,start_day,end_day),
        headers={"User-Agent":"NIVEL-RDGV-PE01-staging/1.0","Accept":"text/xml"})
    try:
        with opener(request,timeout=10) as r:
            if "xml" not in r.headers.get("Content-Type","").lower():
                raise BadPayload("Content-Type nao XML")
            body = r.read(MAX_BYTES+1)
            if len(body)>MAX_BYTES:
                raise BadPayload("payload grande")
            return body, str(r.headers.get("Date",""))
    except urllib.error.HTTPError as exc:
        if exc.code in (401,403):
            raise AuthorizationRequired("HTTP " + str(exc.code)) from None
        raise SourceUnavailable("HTTP " + str(exc.code)) from None
    except (urllib.error.URLError, TimeoutError, OSError):
        raise SourceUnavailable("falha rede") from None

class MultiStaging:
    """Nunca promove para snapshot publico. Auditoria imutavel e idempotencia por fonte/posto/hora bruta."""
    def __init__(self,path: str|Path):
        self.path=Path(path)
        self.path.parent.mkdir(parents=True,exist_ok=True)
        self.db=sqlite3.connect(self.path,timeout=10)
        self.db.row_factory=sqlite3.Row
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.executescript("""
        CREATE TABLE IF NOT EXISTS measurements (
          source TEXT NOT NULL,station TEXT NOT NULL,observed_at_raw TEXT NOT NULL,
          raw_nivel TEXT,raw_vazao TEXT,raw_chuva TEXT,fetched_at_utc TEXT NOT NULL,
          payload_sha256 TEXT NOT NULL,quality_json TEXT NOT NULL,
          PRIMARY KEY(source,station,observed_at_raw));
        CREATE TABLE IF NOT EXISTS audit (
          id INTEGER PRIMARY KEY AUTOINCREMENT,at_utc TEXT NOT NULL,station TEXT NOT NULL,
          event TEXT NOT NULL,observed_at_raw TEXT,sha256 TEXT,detail TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS polls (
          station TEXT PRIMARY KEY, attempted_at_utc TEXT NOT NULL);
        """)
        self.db.commit()

    def close(self): self.db.close()

    def reserve_poll(self,station:str,at:datetime)->bool:
        if station not in STATIONS: raise ValueError("estacao")
        self.db.execute("BEGIN IMMEDIATE")
        try:
            row=self.db.execute("SELECT attempted_at_utc FROM polls WHERE station=?",(station,)).fetchone()
            if row and at.astimezone(timezone.utc)-datetime.fromisoformat(row[0].replace("Z","+00:00"))<timedelta(minutes=30):
                self.db.rollback()
                return False
            self.db.execute("INSERT OR REPLACE INTO polls(station,attempted_at_utc) VALUES(?,?)",(station,iso_utc(at)))
            self.db.commit()
            return True
        except Exception:
            self.db.rollback()
            raise

    def audit(self,at:datetime,station:str,event:str,ts:str|None=None,sha:str|None=None,detail:str=""):
        self.db.execute("INSERT INTO audit(at_utc,station,event,observed_at_raw,sha256,detail) VALUES(?,?,?,?,?,?)",
            (iso_utc(at),station,event,ts,sha,detail))
        self.db.commit()

    def ingest(self,station:str,body:bytes,at:datetime,*,event:str="REPLAY_FIXTURE") ->dict:
        if event not in ("REPLAY_FIXTURE","FETCH_OK"): raise ValueError("proveniencia")
        rows=parse_station_xml(body,station,at)
        digest=hashlib.sha256(body).hexdigest()
        counts=Counter()
        for row in rows:
            key=(SOURCE,station,row["observed_at_raw"])
            val=(row["raw_nivel"],row["raw_vazao"],row["raw_chuva"])
            old=self.db.execute("SELECT raw_nivel,raw_vazao,raw_chuva FROM measurements WHERE source=? AND station=? AND observed_at_raw=?",key).fetchone()
            if old:
                if tuple(old)==val:
                    counts["duplicates"]+=1
                    self.audit(at,station,"DUPLICATE",row["observed_at_raw"],digest)
                else:
                    counts["conflicts"]+=1
                    self.audit(at,station,"CONFLICT",row["observed_at_raw"],digest)
                continue
            if all(v is None for v in val):
                counts["empty"]+=1
                self.audit(at,station,"EMPTY",row["observed_at_raw"],digest)
                continue
            self.db.execute(
                "INSERT INTO measurements VALUES(?,?,?,?,?,?,?,?,?)",
                (SOURCE,station,row["observed_at_raw"],*val,iso_utc(at),digest,json.dumps(row["quality"])))
            self.db.commit()
            counts["inserted"]+=1
            self.audit(at,station,"INSERT",row["observed_at_raw"],digest)
        self.audit(at,station,event,sha=digest,detail="status=STAGING_ONLY")
        return {"station":station,"rows":len(rows),"sha256":digest,**{k:counts[k] for k in ("inserted","duplicates","conflicts","empty")}}

    def summary(self)->dict:
        out={}
        for code,station in STATIONS.items():
            series=self.db.execute("SELECT * FROM measurements WHERE station=? ORDER BY observed_at_raw",(code,)).fetchall()
            times=[datetime.strptime(r["observed_at_raw"],"%Y-%m-%d %H:%M:%S") for r in series]
            diffs=[int((b-a).total_seconds()/60) for a,b in zip(times,times[1:])]
            increments=Counter(v for v in diffs if v>0)
            modal_step=increments.most_common(1)[0][0] if increments else None
            gaps=sum(max(0,(v//modal_step)-1) for v in diffs) if modal_step else None
            out[code]={
                "name":station["name"],"river":station["river"],"role":station["role"],
                "coordinate_datum":station["coordinate_datum"],"gauge_vertical_datum":None,
                "n_observations":len(series),
                "first_observed_raw":series[0]["observed_at_raw"] if series else None,
                "last_observed_raw":series[-1]["observed_at_raw"] if series else None,
                "typical_step_raw_minutes":modal_step,
                "gap_count_estimate_raw_clock":gaps,
                "missing_counts_by_variable":{v:sum(r[v] is None for r in series) for v in ("raw_nivel","raw_vazao","raw_chuva")},
                "observed_at_utc":None,
                "age_minutes_verified":None,
                "lag_to_GV_hours_verified":None,
                "validation":"UNVERIFIED_RAW_STAGING",
            }
        return {"schema":"nivel-rdgv.montante-staging.v1",
                "source":SOURCE,"mode":"unverified_staging","publication_allowed":False,
                "timestamp_timezone_verified":False,"units_verified":False,
                "predictions_allowed":False,
                "stations":out,"models":PREDICTOR_MODELS}

def estimate_lag(pre_upstream,pre_target,*,timezone_verified=False,units_verified=False,events_verified=0):
    """Nao correlacionar relogios ambiguos. Series reais de eventos devem ser homologadas."""
    if not timezone_verified or not units_verified or events_verified<3:
        return {"status":"HOLD_BACKTEST","lag_hours":None,"reason":"timezone/unidades ou 3 eventos independentes nao verificados"}
    raise NotImplementedError("estimador sera implementado e validado apenas apos curadoria da serie")
