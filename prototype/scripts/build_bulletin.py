"""Converte o MESMO snapshot.v1 do site em preview de boletim, sem envio."""
import argparse
import json
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
from src.bulletin import bulletin_digest, render_bulletin


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--snapshot", type=Path, default=root / "public/data/latest.json")
    parser.add_argument("--output", type=Path, default=root / "boletim_preview.html")
    parser.add_argument("--public-url", default=None,
                        help="Só informar após URL HTTPS publicada e homologada")
    args = parser.parse_args()
    data = json.loads(args.snapshot.read_text(encoding="utf-8-sig"))
    html = render_bulletin(data, public_url=args.public_url)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(html, encoding="utf-8")
    print("PREVIEW_OFFLINE_ONLY: 1; SENT: 0")
    print("snapshot_sha256:", bulletin_digest(data))
    print("preview_path:", args.output)


if __name__ == "__main__":
    main()
