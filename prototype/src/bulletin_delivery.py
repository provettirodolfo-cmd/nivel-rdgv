"""Ledger offline de boletins. Contatos em SQLite privado, sem transporte SMTP/HTTPS."""
from __future__ import annotations

import hashlib
import hmac
import re
import sqlite3
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path

_EMAIL = re.compile(r"^[^@\s]{1,64}@[^@\s]+\.[^@\s]+$")


class PrivateBulletinLedger:
    """Estado local de cadastro, consentimento e recibos; arquivo fora do Git."""

    def __init__(self, database: str | Path, secret: bytes):
        if not isinstance(secret, bytes) or len(secret) < 32:
            raise ValueError("Chave privada HMAC com ao menos 32 bytes obrigatória")
        self.secret = secret
        self.database = Path(database).resolve()
        if self.database.suffix not in (".sqlite3", ".db"):
            raise ValueError("Use arquivo SQLite privado")
        self.database.parent.mkdir(parents=True, exist_ok=True)
        with self._connect() as c:
            c.executescript("""
                CREATE TABLE IF NOT EXISTS recipients (
                  id TEXT PRIMARY KEY, address TEXT NOT NULL,
                  consent_at TEXT, consent_proof TEXT, revoked_at TEXT);
                CREATE TABLE IF NOT EXISTS deliveries (
                  receipt_id TEXT PRIMARY KEY, recipient_id TEXT NOT NULL,
                  bulletin_hash TEXT NOT NULL, status TEXT NOT NULL,
                  created_at TEXT NOT NULL, provider_receipt TEXT,
                  UNIQUE(recipient_id,bulletin_hash));
            """)

    @contextmanager
    def _connect(self):
        c = sqlite3.connect(self.database, timeout=5)
        try:
            c.execute("PRAGMA busy_timeout=5000")
            yield c
            c.commit()
        except BaseException:
            c.rollback()
            raise
        finally:
            c.close()

    def _id(self, email: str) -> tuple[str, str]:
        if not isinstance(email, str):
            raise ValueError("Destinatário inválido")
        normalized = email.strip().casefold()
        if not _EMAIL.fullmatch(normalized):
            raise ValueError("Destinatário inválido")
        digest = hmac.new(self.secret, normalized.encode(), hashlib.sha256).hexdigest()
        return digest, normalized

    @staticmethod
    def _timestamp(value: str) -> str:
        if not isinstance(value, str):
            raise ValueError("Evento sem horário")
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            raise ValueError("Evento sem timezone")
        return value

    def register_pending(self, email: str) -> str:
        """Cadastrar não constitui opt-in."""
        identifier, normalized = self._id(email)
        with self._connect() as c:
            c.execute("INSERT OR IGNORE INTO recipients(id,address) VALUES(?,?)",
                      (identifier, normalized))
        return identifier

    def confirm_opt_in(self, email: str, when: str, proof_ref: str) -> str:
        """A confirmação exige evidência externa. Não cria prova por conta própria."""
        identifier, _ = self._id(email)
        self._timestamp(when)
        if not isinstance(proof_ref, str) or len(proof_ref.strip()) < 8:
            raise ValueError("Referência auditável de consentimento obrigatória")
        with self._connect() as c:
            result = c.execute("UPDATE recipients SET consent_at=?,consent_proof=?,"
                               "revoked_at=NULL WHERE id=? AND revoked_at IS NULL",
                               (when, proof_ref, identifier))
            if result.rowcount != 1:
                raise ValueError("Cadastro inexistente ou revogado")
        return identifier

    def opt_out(self, email: str, when: str) -> None:
        identifier, _ = self._id(email)
        self._timestamp(when)
        with self._connect() as c:
            c.execute("UPDATE recipients SET revoked_at=? WHERE id=?",
                      (when, identifier))

    def reserve(self, recipient_id: str, bulletin_hash: str, when: str) -> tuple[str, str | None]:
        """Idempotência atômica antes do transporte; sem reenvio automático."""
        self._timestamp(when)
        if (not isinstance(bulletin_hash, str)
                or re.fullmatch(r"[0-9a-f]{64}", bulletin_hash) is None):
            raise ValueError("Hash inválido")
        if not isinstance(recipient_id, str):
            raise ValueError("Identidade inválida")
        receipt = hmac.new(self.secret, (recipient_id + ":" + bulletin_hash).encode(),
                           hashlib.sha256).hexdigest()
        with self._connect() as c:
            c.execute("BEGIN IMMEDIATE")
            row = c.execute("SELECT consent_at,revoked_at FROM recipients WHERE id=?",
                            (recipient_id,)).fetchone()
            if row is None or row[0] is None or row[1] is not None:
                return "NO_OPT_IN", None
            cur = c.execute("INSERT OR IGNORE INTO deliveries "
                            "(receipt_id,recipient_id,bulletin_hash,status,created_at)"
                            " VALUES(?,?,?,'RESERVED',?)",
                            (receipt, recipient_id, bulletin_hash, when))
            return ("RESERVED" if cur.rowcount == 1 else "DUPLICATE"), receipt

    def simulate_receipt(self, receipt_id: str) -> str:
        """Apenas ensaio offline. Nunca transforma em SENT."""
        with self._connect() as c:
            c.execute("UPDATE deliveries SET status='SIMULATED',"
                      "provider_receipt='OFFLINE-NO-NETWORK' "
                      "WHERE receipt_id=? AND status='RESERVED'", (receipt_id,))
            row = c.execute("SELECT status FROM deliveries WHERE receipt_id=?",
                            (receipt_id,)).fetchone()
        if row is None:
            raise ValueError("Recibo não encontrado")
        return row[0]

    def ready_to_transport(self, receipt_id: str) -> bool:
        """Rechecagem obrigatória de opt-in imediatamente antes de eventual envio."""
        with self._connect() as c:
            row = c.execute("SELECT 1 FROM deliveries d JOIN recipients r "
                            "ON d.recipient_id=r.id WHERE d.receipt_id=? "
                            "AND d.status='RESERVED' AND r.consent_at IS NOT NULL "
                            "AND r.revoked_at IS NULL", (receipt_id,)).fetchone()
        return row is not None

    def readback(self, receipt_id: str) -> dict | None:
        with self._connect() as c:
            row = c.execute("SELECT receipt_id,bulletin_hash,status,created_at,"
                            "provider_receipt FROM deliveries WHERE receipt_id=?",
                            (receipt_id,)).fetchone()
        return (dict(zip(("receipt_id", "bulletin_hash", "status", "created_at",
                          "provider_receipt"), row)) if row else None)
