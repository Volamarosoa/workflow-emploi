"""Lecture et modification du profil depuis l'application."""
import json
import os

from . import base, score
from .competences import MOTIFS


def pour_application() -> dict:
    p = score.charger_profil()
    return {
        "personnel": (score.DOSSIER / "profil.json").exists(),
        "pays": p["pays"], "annees_experience": p["annees_experience"], "langues": p["langues"],
        "cibles": [{"nom": n, "cv": c["cv"], "active": c.get("active", True)} for n, c in p["cibles"].items()],
        "competences": [{"nom": n, "preuve": v} for n, v in p["competences"].items()],
        "connues": sorted(MOTIFS, key=str.lower),
    }


def modifier(annees: int, competences: dict[str, str], cibles: list[str]) -> None:
    """Remplace ce qui se règle dans l'application et garde le reste. L'ancienne version est conservée."""
    p = score.charger_profil()
    # Une compétence déjà au profil reste acceptée même si le score ne sait pas la repérer.
    inconnues = [c for c in competences if c not in MOTIFS and c not in p["competences"]]
    if inconnues:
        raise ValueError("Compétence inconnue du score : " + ", ".join(inconnues))
    if not cibles or any(c not in p["cibles"] for c in cibles):
        raise ValueError("Garde au moins une cible de ton profil")
    chemin = score.DOSSIER / "profil.json"
    if chemin.exists():
        copies = score.DOSSIER / "donnees" / "profils"
        copies.mkdir(parents=True, exist_ok=True)
        (copies / f"profil-{base.maintenant():%Y%m%d-%H%M%S-%f}.json").write_bytes(chemin.read_bytes())
    p["annees_experience"], p["competences"] = annees, competences
    for nom, c in p["cibles"].items():
        c["active"] = nom in cibles
    # Écrire à côté puis renommer : une coupure ne laisse jamais un profil à moitié écrit.
    provisoire = chemin.with_suffix(".provisoire")
    provisoire.write_text(json.dumps(p, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(provisoire, chemin)
