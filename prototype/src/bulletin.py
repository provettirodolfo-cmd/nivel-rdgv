"""Boletim HTML do NIVEL RDGV: somente snapshot.v1, sem rede nem transporte."""
from __future__ import annotations

import hashlib
import html
import json
import math
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit
from .monitor import BRT, SCHEMA, STATION_GV, normalized_time

ACCEPTED_QUALITY = {"validated", "verified"}
HISTORICAL_QUALITY = {"historical_reported"}
MODES = {"historical_reference", "operational", "unverified_staging"}


def _esc(value: object) -> str:
    return html.escape(str(value), quote=True)


def _valid_number(value: object) -> bool:
    return type(value) in (int, float) and math.isfinite(value) and 0 <= value <= 10000


def _utc(value: object) -> datetime | None:
    if not isinstance(value, str):
        return None
    try:
        return normalized_time(value)
    except (ValueError, TypeError, OverflowError):
        return None


def _brt(value: object) -> str:
    parsed = _utc(value)
    return parsed.astimezone(BRT).strftime("%d/%m/%Y %H:%M BRT") if parsed else "Horário indisponível"


def _level(value: float) -> str:
    return f"{value / 100:.2f}".replace(".", ",") + " m"


def _source_link(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    try:
        u = urlsplit(value)
        if (u.scheme != "https" or not u.hostname or u.username or u.password
                or u.hostname.lower() in {"localhost", "127.0.0.1", "::1"}
                or u.port not in (None, 443)):
            return None
        return value
    except ValueError:
        return None


def bulletin_digest(snapshot: dict) -> str:
    """Identidade estável da mesma publicação; não inclui dados do destinatário."""
    validate_snapshot(snapshot)
    payload = json.dumps(snapshot, sort_keys=True, ensure_ascii=False,
                         separators=(",", ":"), allow_nan=False).encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def validate_snapshot(snapshot: dict) -> None:
    if not isinstance(snapshot, dict) or snapshot.get("schema") != SCHEMA:
        raise ValueError("snapshot.v1 incompatível")
    if snapshot.get("mode") not in MODES:
        raise ValueError("modo do snapshot não reconhecido")
    if not _utc(snapshot.get("generated_at")):
        raise ValueError("generated_at sem fuso validado")
    station = snapshot.get("station") or {}
    if station.get("code") != STATION_GV:
        raise ValueError("estação do snapshot inesperada")
    for key in ("history",):
        if not isinstance(snapshot.get(key), list):
            raise ValueError("history não é lista")


def _publication(snapshot: dict) -> bool:
    return (snapshot.get("mode") == "operational"
            and snapshot.get("publication_allowed") is True
            and (snapshot.get("health") or {}).get("stale") is False)


def _observation(raw: object, quality: set[str]) -> tuple[datetime, float] | None:
    if not isinstance(raw, dict) or raw.get("quality") not in quality:
        return None
    dt = _utc(raw.get("observed_at_utc"))
    level = raw.get("level_cm")
    if not dt or not _valid_number(level):
        return None
    code = raw.get("station_code", raw.get("station_code_ana", STATION_GV))
    if code != STATION_GV:
        return None
    return dt, float(level)


def _history(snapshot: dict, operational: bool) -> list[tuple[datetime, float]]:
    allowed = ACCEPTED_QUALITY if operational else HISTORICAL_QUALITY
    if snapshot["mode"] == "unverified_staging":
        return []
    items = {}
    for raw in snapshot["history"][-500:]:
        value = _observation(raw, allowed)
        if value is not None:
            if value[0] in items and items[value[0]] != value[1]:
                return []  # pontos conflitantes nunca formam gráfico
            items[value[0]] = value[1]
    generated = _utc(snapshot.get("generated_at"))
    return sorted(((when, value) for when, value in items.items() if when <= generated),
                  key=lambda item: item[0])


def _thresholds(snapshot: dict, now: datetime, operational: bool) -> str:
    t = snapshot.get("thresholds") or {}
    fields = ["attention_cm", "alert_cm", "flood_cm"]
    start = _utc(t.get("effective_from_utc"))
    until = _utc(t.get("effective_until_utc"))
    ok = (operational and t.get("verified") is True
          and t.get("validity_homologated") is True
          and bool(t.get("source_document"))
          and start is not None and until is not None and start <= now <= until
          and all(_valid_number(t.get(k)) for k in fields)
          and t["attention_cm"] < t["alert_cm"] < t["flood_cm"])
    if not ok:
        return "<p>Cotas do SGB, SAAE, Defesa Civil e referência residencial: <strong>A CALIBRAR</strong>.</p>"
    return ("<p>Limiares SGB homologados para esta vigência, em referência própria da régua:"
            f" atenção {_esc(_level(t['attention_cm']))};"
            f" alerta {_esc(_level(t['alert_cm']))};"
            f" inundação {_esc(_level(t['flood_cm']))}."
            " SAAE, Defesa Civil e referência residencial: <strong>A CALIBRAR</strong>.</p>")


def _forecast(snapshot: dict, operational: bool) -> str:
    f = snapshot.get("forecast") or {}
    values = f.get("probabilities")
    ok = (operational and f.get("status") == "validated"
          and f.get("probabilities_homologated") is True
          and bool(f.get("model_version")) and bool(f.get("validation_evidence"))
          and isinstance(values, dict)
          and all(type(values.get(k)) in (int, float)
                  and math.isfinite(values[k]) and 0 <= values[k] <= 100
                  for k in ("up", "down")))
    if not ok:
        return "<p>Previsão probabilística indisponível: modelo ainda não homologado para publicação.</p>"
    return (f"<p>Modelo homologado {_esc(f['model_version'])}: "
            f"subida {_esc(values['up'])}%, descida {_esc(values['down'])}%."
            " Probabilidades condicionais, não alertas oficiais.</p>")


def _measurements(snapshot: dict, operational: bool) -> tuple[str, str, list]:
    generated = _utc(snapshot["generated_at"])
    current = _observation(snapshot.get("current"), ACCEPTED_QUALITY) if operational else None
    if current and (generated - current[0] < timedelta(0)
                    or generated - current[0] > timedelta(minutes=120)):
        current = None
    ref = None
    if snapshot["mode"] == "historical_reference":
        ref = _observation(snapshot.get("historical_reference"), HISTORICAL_QUALITY)
    points = _history(snapshot, operational)
    if current:
        desc = ("Medição operacional validada", current, "validada para publicação")
    elif ref:
        desc = ("Referência histórica relatada, não é o nível atual", ref, "não validada para uso operacional")
    else:
        desc = ("Nível atual indisponível", None, "sem medição publicável")
    name, value, note = desc
    if value:
        line = (f"<p style='font-size:30px;font-weight:bold;color:#064d63;margin:6px 0'>"
                f"{_esc(_level(value[1]))}</p><p>{_esc(name)}.</p>"
                f"<p>Horário do sensor: {_esc(_brt(value[0].isoformat()))}.</p>")
    else:
        line = f"<p style='font-size:30px;font-weight:bold'>Indisponível</p><p>{_esc(name)}.</p>"
    return line, note, points


def _chart(points: list[tuple[datetime, float]]) -> str:
    if len(points) < 2:
        return "<p>Série insuficiente ou não homologada: nenhuma curva histórica foi desenhada.</p>"
    recent = points[-12:]
    top = max(value for _, value in recent)
    bars = []
    for stamp, level in recent:
        width = max(1, round(100 * level / top)) if top else 0
        bars.append(
            "<tr><td style='padding:4px;font-size:12px;white-space:nowrap'>"
            + _esc(_brt(stamp.isoformat())) +
            "</td><td style='padding:4px;width:190px'>"
            f"<div style='background:#0e8290;height:13px;width:{width}%;'></div>"
            "</td><td style='padding:4px;white-space:nowrap'>"
            + _esc(_level(level)) + "</td></tr>")
    return ("<p>Histórico observado, sem previsão. Barras com base em zero:"
            " valores completos estão na tabela acessível.</p>"
            "<table role='table' aria-label='Histórico do nível do Rio Doce'"
            " cellpadding='0' cellspacing='0' style='width:100%;font-size:12px'>"
            "<thead><tr><th align='left'>Leitura</th><th align='left'>Gráfico</th>"
            "<th align='left'>Nível</th></tr></thead><tbody>"
            + "".join(bars) + "</tbody></table>")


def _extra_rows(snapshot: dict, kind: str, operational: bool) -> str:
    data = snapshot.get(kind) or {}
    key = "stations" if kind == "upstream" else "basins"
    if not operational or data.get("status") != "validated":
        return "<p>Sem dados homologados disponíveis.</p>"
    rows = []
    for r in (data.get(key) or [])[:10]:
        if not isinstance(r, dict) or r.get("quality") != "validated":
            continue
        value = r.get("level_cm") if kind == "upstream" else r.get("accumulated_mm")
        stamp = r.get("observed_at_utc")
        if not _valid_number(value) or not _utc(stamp) or not r.get("name"):
            continue
        unit = _level(value) if kind == "upstream" else f"{value:g} mm"
        rows.append(f"<tr><td>{_esc(r['name'])}</td><td>{_esc(unit)}</td>"
                    f"<td>{_esc(_brt(stamp))}</td></tr>")
    if not rows:
        return "<p>Sem dados homologados disponíveis.</p>"
    return ("<table role='table' cellpadding='8' cellspacing='0' style='width:100%;border-collapse:collapse'>"
            "<thead><tr><th align='left'>Local</th><th align='left'>Valor</th>"
            "<th align='left'>Sensor</th></tr></thead><tbody>"
            + "".join(rows) + "</tbody></table>")


def render_bulletin(snapshot: dict, *, public_url: str | None = None) -> str:
    """Renderiza HTML portátil de e-mail; nenhuma I/O, rede ou destinatário."""
    validate_snapshot(snapshot)
    operational = _publication(snapshot)
    generated = _utc(snapshot["generated_at"])
    measurement, note, points = _measurements(snapshot, operational)
    verified_site = _source_link(public_url) if operational else None
    link = (f"<p><a href='{_esc(verified_site)}'>Abrir painel público</a></p>"
            if verified_site else "<p>Painel público: ainda não publicado ou não homologado.</p>")
    marker = ("DADOS OPERACIONAIS VALIDADOS" if operational else
              "DEMONSTRAÇÃO OFFLINE: este boletim não representa a situação atual. Nenhuma mensagem foi enviada.")
    source = snapshot.get("source") or {}
    source_url = (_source_link(source.get("url")) or
                  _source_link(source.get("official_url")) or
                  "https://sace.sgb.gov.br/doce/")
    source_name = str(source.get("name") or "fonte não identificada")
    trend = "<p>Tendência operacional: não disponível.</p>"
    if operational and len(points) >= 2:
        a, b = points[-2:]
        if b[0] > a[0]:
            diff = round(b[1] - a[1], 2)
            word = "subindo" if diff > 0 else ("descendo" if diff < 0 else "estável")
            trend = (f"<p>Variação observada entre duas leituras: <strong>{word}</strong>"
                     f" ({_esc(diff):s} cm em {_esc(round((b[0]-a[0]).total_seconds()/3600,2))} h)."
                     " Isto não é previsão.</p>")
    return ("""<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Boletim Rio Doce, Governador Valadares</title>
<style>@media(max-width:600px){.outer{padding:12px!important}.inner{padding:16px!important}
h1{font-size:23px!important}td{overflow-wrap:anywhere}}</style></head>
<body style="margin:0;background:#edf5f7;color:#123047;font-family:Arial,Helvetica,sans-serif">
<div class="outer" style="padding:26px 12px">
<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;max-width:650px;margin:auto;background:white;border-radius:14px">
<tr><td class="inner" style="padding:28px">
<p style="font-size:12px;letter-spacing:1px;color:#0b6473;font-weight:bold">NIVEL RDGV · BOLETIM</p>
<h1 style="font-size:28px;line-height:1.2">Rio Doce em Governador Valadares</h1>
<p role="status" style="background:#ffe8a7;padding:13px;border-radius:6px"><strong>"""
            + _esc(marker) + """</strong></p>
<h2 style="font-size:18px">Nível e horários</h2>"""
            + measurement +
            f"<p>Snapshot gerado em {_esc(_brt(snapshot['generated_at']))}; "
            f"situação: {_esc(note)}.</p>"
            + """<h2 style="font-size:18px">Tendência e histórico</h2>"""
            + trend + _chart(points) +
            """<h2 style="font-size:18px">Previsão</h2>"""
            + _forecast(snapshot, operational) +
            """<h2 style="font-size:18px">Chuva nas cabeceiras</h2>"""
            + _extra_rows(snapshot, "rainfall", operational) +
            """<h2 style="font-size:18px">Estações a montante</h2>"""
            + _extra_rows(snapshot, "upstream", operational) +
            """<h2 style="font-size:18px">Limiar e referenciais</h2>"""
            + _thresholds(snapshot, generated, operational) + link +
            f"<p>Fonte declarada no snapshot: {_esc(source_name)}. "
            f"<a href='{_esc(source_url)}'>Consultar a fonte oficial</a>.</p>"
            + """<p style="font-size:12px;color:#4c646b">Monitor comunitário em desenvolvimento.
Não substitui comunicados oficiais do SGB e da Defesa Civil.
Distribuição somente mediante consentimento confirmado. Cancelamento disponível no canal autenticado
quando o envio estiver homologado.</p></td></tr></table></div></body></html>""");
