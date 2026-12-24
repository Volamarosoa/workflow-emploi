"""CV, signature et lettre en PDF."""
import re
from functools import lru_cache
from pathlib import Path

from . import score

COORDONNEES = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+|\+\d[\d ]{8,}\d")


def chemin_cv(profil: dict, cible: str) -> Path | None:
    """Le fichier d'origine, pour toujours joindre la dernière version du CV."""
    c = profil["cibles"].get(cible)
    if not c or not profil.get("dossier_cv"):
        return None
    chemin = score.DOSSIER / profil["dossier_cv"] / c["cv"]
    return chemin if chemin.is_file() else None


@lru_cache(maxsize=8)
def _texte_pdf(chemin: Path, modifie: int) -> str:
    from pypdf import PdfReader
    return "\n".join(p.extract_text() for p in PdfReader(chemin).pages)


def texte_cv(chemin: Path | None) -> str:
    """Sans mail ni téléphone : Claude n'en a pas besoin pour rédiger."""
    return COORDONNEES.sub("", _texte_pdf(chemin, chemin.stat().st_mtime_ns)) if chemin else ""


def signature(profil: dict) -> str:
    i = profil.get("identite", {})
    return "\n".join(v for v in (i.get("nom"), i.get("telephone"), i.get("email"), *i.get("liens", [])) if v)


def nom_fichier(texte: str) -> str:
    return re.sub(r"[^\w-]+", "_", texte).strip("_")[:60] or "candidature"


def lettre_pdf(profil: dict, entreprise: str, objet: str, lettre: str) -> bytes:
    from fpdf import FPDF
    pdf = FPDF(format="A4")
    pdf.set_margins(24, 22)
    pdf.set_auto_page_break(True, 20)
    pdf.add_font("DM", "", score.EXEMPLE.parent / "polices" / "DMSans_400Regular.ttf")
    pdf.add_font("DM", "B", score.EXEMPLE.parent / "polices" / "DMSans_600SemiBold.ttf")
    pdf.set_title(objet)
    pdf.add_page()
    nom, *reste = signature(profil).split("\n")

    def bloc(texte, taille=11, style="", apres=5.0):
        pdf.set_font("DM", style, taille)
        pdf.multi_cell(0, taille * 0.52, texte, align="L", new_x="LMARGIN", new_y="NEXT")
        pdf.ln(apres)

    bloc(nom, 15, "B", 1)
    bloc("\n".join(reste), 10, apres=9)
    bloc(entreprise, apres=3)
    bloc(objet, style="B", apres=6)
    for paragraphe in re.split(r"\n\s*\n", lettre.strip()):
        bloc(paragraphe, apres=3.5)
    bloc(nom)
    return bytes(pdf.output())
