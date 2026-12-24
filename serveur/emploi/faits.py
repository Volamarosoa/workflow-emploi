"""Contrôle d'un texte sans IA : chiffres, compétences et passages à compléter. Gratuit, refait à chaque lecture."""
import re

from .competences import reperer
from .texte import normaliser, sans_accents

NOMBRE = re.compile(r"\d+(?:[.,  \u202f]\d+)*")
A_COMPLETER = re.compile(r"\[[^\]\n]{1,80}\]|\bX{2,}\b|\{\{.*?\}\}|(?i:lorem ipsum)")


def _nombres(t: str) -> dict[str, str]:
    """Chiffres seuls -> forme écrite, pour que « 5 000 » et « 5,000 » soient égaux."""
    return {re.sub(r"\D", "", m): m for m in NOMBRE.findall(t)}


def signaler(v: dict, sources: str, profil: dict, annonce: str) -> list[str]:
    texte = "\n".join((v["objet"], v["mail"], v["lettre"]))
    alertes = [f"Passage à compléter : {m}" for m in dict.fromkeys(A_COMPLETER.findall(texte))]
    connus = _nombres(sources + "\n" + annonce)
    alertes += [f"Le chiffre {ecrit} n'est ni dans le CV joint, ni dans ton profil, ni dans l'annonce"
                for n, ecrit in _nombres(texte).items() if n not in connus]
    absentes = reperer(sans_accents(texte)) - set(profil["competences"]) - reperer(sans_accents(sources))
    alertes += [f"{c} est citée, mais absente de ton profil : la phrase ne doit pas laisser croire que tu la maîtrises"
                for c in sorted(absentes)]
    return alertes


def citation_exacte(citation: str | None, sources: str) -> bool:
    """La preuve donnée par Claude doit exister mot pour mot dans tes documents."""
    c = normaliser(citation or "")
    return len(c) >= 3 and f" {c} " in f" {normaliser(sources)} "
