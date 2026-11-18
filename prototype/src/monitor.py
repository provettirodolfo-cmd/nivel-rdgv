"""Construção auditável de snapshot e preview, sem fontes ao vivo nem SMTP."""
from __future__ import annotations

import csv
import html
import json
import math
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

STATION_GV = "56850000"
SCHEMA = "monitor-rio-doce.snapshot.v1"
BRT = ZoneInfo("America/Sao_Paulo")
OFFICIAL_SACE = "https://sace.sgb.gov.br/doce/"


def normalized_time(raw: str) -> datetime:
    dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        raise ValueError("Horário sem timezone não pode ser aceito")
    return dt.astimezone(timezone.utc)


def read_verified_csv(path: str | Path) -> list[dict]:
    """Importa linhas preexistentes; nenhuma medição é criada ou inferida."""
    items: dict[tuple[str, str, str], dict] = {}
    with Path(path).open("r", encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        for row in reader:
            station = row["station_code"].strip()
            if station != STATION_GV:
                raise ValueError(f"Estação inesperada: {station}")
            raw_level = float(row["level_cm"])
            if not math.isfinite(raw_level) or not (0 <= raw_level <= 10000):
                raise ValueError("Nível inválido ou não finito")
            dt = normalized_time(row["observed_at"])
            source = row["source"].strip()
            if not source:
                raise ValueError("Fonte obrigatória")
            iso = dt.isoformat().replace("+00:00", "Z")
            key = (station, iso, source)
            level = int(raw_level) if raw_level.is_integer() else raw_level
            if key in items and items[key]["level_cm"] != level:
                raise ValueError(f"Conflito de observação com mesma chave: {key}")
            items[key] = {
                "station_code": station,
                "observed_at_utc": iso,
                "level_cm": level,
                "source": source,
                "quality": "historical_reported",
            }
    return sorted(items.values(), key=lambda x: x["observed_at_utc"])


def trend_cm(history: list[dict]) -> dict:
    if len(history) < 2:
        return {"status": "insufficient_data", "delta_cm": None}
    prev, last = history[-2], history[-1]
    t1, t2 = normalized_time(prev["observed_at_utc"]), normalized_time(last["observed_at_utc"])
    if t2 <= t1:
        return {"status": "invalid_time_window", "delta_cm": None}
    delta = round(last["level_cm"] - prev["level_cm"], 3)
    return {"status": "rising" if delta > 0 else "falling" if delta < 0 else "stable",
            "delta_cm": delta, "period_hours": round((t2 - t1).total_seconds()/3600, 3)}


def classification(level_cm: float, thresholds: dict) -> str:
    if not thresholds.get("verified", False):
        return "A CALIBRAR"
    if not all(isinstance(thresholds.get(k), (int, float)) for k in
               ("attention_cm", "alert_cm", "flood_cm")):
        return "INDISPONÍVEL"
    a, b, c = (thresholds[k] for k in ("attention_cm", "alert_cm", "flood_cm"))
    if not (a < b < c):
        return "INDISPONÍVEL"
    return ("INUNDAÇÃO" if level_cm >= c else "ALERTA" if level_cm >= b
            else "ATENÇÃO" if level_cm >= a else "NORMAL")


def snapshot(history: list[dict], *, generation_time: str) -> dict:
    # Na REV00 não há coletor operacional: nenhuma leitura vira "current".
    if generation_time:
        normalized_time(generation_time)
    else:
        raise ValueError("Geração exige carimbo temporal")
    return {
        "schema": SCHEMA,
        "generated_at": generation_time,
        "mode": "historical_reference",
        "source": {"name": "SGB/SACE (leitura histórica relatada)", "url": OFFICIAL_SACE},
        "station": {"code": STATION_GV, "name": "Governador Valadares", "river": "Rio Doce"},
        "current": None,
        "history": history,
        "historical_reference": history[-1] if history else None,
        "trend": {"status": "not_operational", "delta_cm": None},
        "thresholds": {"verified": False, "attention_cm": 300, "alert_cm": 320,
                       "flood_cm": 360, "reference": "SGB 2021–2022, vigência a confirmar"},
        "forecast": {"status": "not_validated", "horizons": {}, "probabilities": None},
        "reference_conversion": {"status": "A CALIBRAR", "residential_height_m": 5.30,
                                 "residential_reference": None, "distance_cm": None},
        "upstream": {"status": "not_integrated", "stations": []},
        "rainfall": {"status": "not_integrated", "basins": []},
        "health": {"collector": "not_integrated", "last_success_at": None, "stale": True},
        "disclaimer": "PROTÓTIPO OFFLINE. Leitura histórica, não é nível atual nem alerta oficial.",
    }


def generate_preview_email(data: dict) -> str:
    if data.get("mode") != "historical_reference":
        raise ValueError("Este renderizador de prévia REV00 aceita somente histórico")
    ref = data.get("historical_reference") or {}
    val = f'{ref["level_cm"] / 100:.2f} m' if "level_cm" in ref else "Indisponível"
    time = "Indisponível"
    if ref.get("observed_at_utc"):
        dt = normalized_time(ref["observed_at_utc"]).astimezone(BRT)
        time = dt.strftime("%d/%m/%Y %H:%M BRT")
    level = html.escape(val)
    stamp = html.escape(time)
    return f'''<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Prévia Monitor Rio Doce GV</title></head>
<body style="font-family:Arial,sans-serif;background:#f1f7f9;padding:22px;color:#123047">
<table role="presentation" style="max-width:650px;width:100%;background:white;margin:auto;border-radius:18px;padding:28px"><tr><td>
<p style="font-size:13px;letter-spacing:1px;color:#147d86;font-weight:bold">MONITOR RIO DOCE GV • PRÉVIA</p>
<h1>Rio Doce em Governador Valadares</h1>
<p style="background:#ffeec2;padding:15px;border-radius:9px"><strong>DEMONSTRAÇÃO OFFLINE:</strong> este boletim não representa situação atual. Nenhuma mensagem foi enviada.</p>
<p><strong>Última referência histórica disponível nesta amostra</strong></p>
<p style="font-size:34px;margin:10px 0;color:#084a64"><strong>{level}</strong></p>
<p>Registrada em {stamp}, fonte informada: SACE/SGB.</p>
<h2>Histórico e previsão</h2><p>Série insuficiente para curva histórica; motor de previsão ainda não validado. Não há probabilidade de subida ou descida disponível.</p>
<h2>Referenciais e alertas</h2><p>Cotas de atenção, alerta, inundação e residência: A CALIBRAR antes de uso operacional.</p>
<h2>Estações a montante e chuva</h2><p>Integrações ainda não ativadas.</p>
<p>Fonte oficial: <a href="https://sace.sgb.gov.br/doce/">SACE / Serviço Geológico do Brasil</a>.</p>
<p style="font-size:12px;color:#5a6f76">Monitor comunitário em desenvolvimento. Consulte SGB e Defesa Civil para avisos oficiais.</p>
</td></tr></table></body></html>'''


def write_json(path: str | Path, data: dict) -> None:
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
