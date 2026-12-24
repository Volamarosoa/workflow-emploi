"""Qui peut appeler l'API : le PC lui-même, ou un téléphone qui connaît le code."""
import hmac
import secrets
import socket

from . import base

ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # Sans I, L, O, 0 ni 1, faciles à confondre.


def code_acces() -> str:
    """Créé au premier usage, puis gardé hors du dépôt. Supprimer le fichier pour en changer."""
    chemin = base.CHEMIN.parent / "code.txt"
    if not chemin.exists():
        chemin.parent.mkdir(parents=True, exist_ok=True)
        chemin.write_text("".join(secrets.choice(ALPHABET) for _ in range(8)), encoding="utf-8")
    return chemin.read_text(encoding="utf-8").strip()


def autorise(client: str | None, hote: str | None, code: str | None) -> bool:
    # L'hôte est vérifié aussi : un site web peut faire pointer son nom vers 127.0.0.1.
    if client in ("127.0.0.1", "::1") and hote in ("127.0.0.1", "localhost", "::1"):
        return True
    return bool(code) and hmac.compare_digest(code.strip().upper().encode(), code_acces().encode())


def adresse_locale() -> str:
    """Adresse du PC sur le Wi-Fi. Aucune donnée n'est envoyée : UDP choisit seulement la carte réseau."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        try:
            s.connect(("192.168.255.255", 9))
            return s.getsockname()[0]
        except OSError:
            return "127.0.0.1"
