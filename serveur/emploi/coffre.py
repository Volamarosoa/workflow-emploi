"""Clé Claude et accès Gmail, chiffrés par le Gestionnaire d'identification de Windows. Jamais dans un fichier."""
import json

import keyring

SERVICE = "workflow-emploi"


def lire(nom: str) -> dict | None:
    v = keyring.get_password(SERVICE, nom)
    return json.loads(v) if v else None


def ecrire(nom: str, valeur: dict) -> None:
    keyring.set_password(SERVICE, nom, json.dumps(valeur))


def supprimer(nom: str) -> None:
    if lire(nom):
        keyring.delete_password(SERVICE, nom)
