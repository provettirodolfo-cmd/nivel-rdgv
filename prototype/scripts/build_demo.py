"""Compila demonstração sem conexão externa, sem envio e sem níveis fictícios."""
from datetime import datetime
from pathlib import Path
import sys

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
from src.monitor import read_verified_csv, snapshot, generate_preview_email, write_json

history = read_verified_csv(root / "samples" / "gv_20261118_historico.csv")
data = snapshot(history, generation_time=datetime.now().astimezone().isoformat(timespec="seconds"))
write_json(root / "samples" / "snapshot.rev00.demo.json", data)
preview = root / "boletim_preview.html"
preview.write_text(generate_preview_email(data), encoding="utf-8")
print(f"Snapshot offline: {root/'public'/'data'/'latest.json'}")
print(f"Prévia de boletim (NÃO ENVIADA): {preview}")
print("Status: apenas fixture REV00, fora da pasta pública; coleta e previsões DESABILITADAS.")
