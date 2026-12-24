"""Candidatures : versions des textes, échanges avec Claude, envoi et suivi."""
import json
import threading
from contextlib import closing
from datetime import timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field, StringConstraints

from . import base, documents, faits, gmail, redaction, score

routes = APIRouter(prefix="/api/candidatures")
RELANCE = timedelta(days=7)
verrou_claude = threading.Lock()
verrou_envoi = threading.Lock()


def _offre(cx, offre_id: int) -> dict:
    l = cx.execute("SELECT o.*, s.cible FROM offre o JOIN score s ON s.offre_id = o.id WHERE o.id = ?", (offre_id,)).fetchone()
    if not l:
        raise HTTPException(404, "Offre introuvable")
    return dict(l)


def _creer(cx, offre_id: int) -> None:
    cx.execute("INSERT INTO candidature (offre_id, modifiee_le) VALUES (?, ?) ON CONFLICT DO UPDATE SET modifiee_le = excluded.modifiee_le",
               (offre_id, base.iso(base.maintenant())))


def _derniere(cx, offre_id: int) -> dict | None:
    l = cx.execute("SELECT * FROM brouillon_version WHERE offre_id = ? ORDER BY id DESC LIMIT 1", (offre_id,)).fetchone()
    return dict(l) if l else None


def _ajouter_version(cx, offre_id: int, v: dict, origine: str) -> None:
    _creer(cx, offre_id)
    # Un objet sur plusieurs lignes serait refusé au moment de l'envoi.
    cx.execute("INSERT INTO brouillon_version (offre_id, objet, mail, lettre, origine, creee_le) VALUES (?, ?, ?, ?, ?, ?)",
               (offre_id, " ".join(v["objet"].split()), v["mail"].strip(), v["lettre"].strip(), origine, base.iso(base.maintenant())))


def _controles(o: dict, profil: dict, v: dict) -> list[str]:
    return faits.signaler(v, redaction.sources(profil, o["cible"]), profil, f"{o['titre']}\n{o['entreprise']}\n{o['description']}")


def services(cx) -> dict:
    return {"claude": redaction.cle_presente(), "gmail": gmail.compte(), "alertes": gmail.lecture_permise(),
            "depense": round(redaction.depense_du_mois(cx), 2), "plafond": redaction.PLAFOND_MENSUEL}


def suivi(cx) -> list[dict]:
    """Pour le téléphone : toutes les candidatures, même quand l'offre a expiré, avec les derniers textes."""
    lignes = cx.execute("""
        SELECT c.*, o.titre, o.entreprise, v.objet, v.mail, v.lettre
        FROM candidature c JOIN offre o ON o.id = c.offre_id
        LEFT JOIN brouillon_version v ON v.id = (SELECT max(id) FROM brouillon_version WHERE offre_id = c.offre_id)
        ORDER BY c.modifiee_le DESC, c.offre_id""")
    return [dict(l) for l in lignes]


def atelier(cx, offre_id: int) -> dict:
    o, profil = _offre(cx, offre_id), score.charger_profil()
    c = cx.execute("SELECT * FROM candidature WHERE offre_id = ?", (offre_id,)).fetchone()
    versions = [dict(v) for v in cx.execute("SELECT * FROM brouillon_version WHERE offre_id = ? ORDER BY id DESC", (offre_id,))]
    for v in versions:
        v["verification"] = json.loads(v["verification"]) if v["verification"] else None
    messages = [dict(m) for m in cx.execute("SELECT * FROM message_chat WHERE offre_id = ? ORDER BY id", (offre_id,))]
    for m in messages:
        m["proposition"] = json.loads(m["proposition"]) if m["proposition"] else None
    cv = documents.chemin_cv(profil, o["cible"])
    return {
        "offre": {k: o[k] for k in ("id", "titre", "entreprise")},
        "liens": [dict(l) for l in cx.execute("SELECT source, url FROM offre_source WHERE offre_id = ? ORDER BY source", (offre_id,))],
        "candidature": dict(c) if c else None, "versions": versions, "messages": messages,
        "controles": _controles(o, profil, versions[0]) if versions else [],
        "adresses": gmail.adresses(o["description"]), "signature": documents.signature(profil),
        "cv": cv.name if cv else None, "services": services(cx),
    }


@routes.get("/{offre_id}")
def lire(offre_id: int):
    with closing(base.ouvrir()) as cx:
        return atelier(cx, offre_id)


# Textes

Court = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]
Long = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=20_000)]


class Choix(BaseModel):
    langue: Literal["auto", "fr", "en"] = "auto"
    ton: Literal["naturel", "formel", "chaleureux"] = "naturel"
    longueur: Literal["courte", "moyenne", "longue"] = "moyenne"


class Textes(BaseModel):
    objet: Court
    mail: Long
    lettre: Long


class Collage(BaseModel):
    texte: str = Field(min_length=10, max_length=60_000)


class Message(BaseModel):
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]


class Decision(BaseModel):
    accepter: bool


class Vide(BaseModel):
    pass


def _avec_claude(travail):
    """Une demande à la fois : un double appui ne paie pas deux fois."""
    if not verrou_claude.acquire(blocking=False):
        raise HTTPException(409, "Claude travaille déjà sur une demande. Attends sa réponse.")
    try:
        return travail()
    except redaction.ErreurClaude as e:
        raise HTTPException(503, str(e))
    finally:
        verrou_claude.release()


@routes.post("/{offre_id}/rediger")
def rediger(offre_id: int, choix: Choix):
    with closing(base.ouvrir()) as cx:
        o = _offre(cx, offre_id)
        v = _avec_claude(lambda: redaction.rediger(cx, o, score.charger_profil(), choix.model_dump()))
        _ajouter_version(cx, offre_id, v, "claude")
        cx.commit()
        return atelier(cx, offre_id)


@routes.post("/{offre_id}/demande")
def demande(offre_id: int, choix: Choix):
    with closing(base.ouvrir()) as cx:
        return {"texte": redaction.demande_a_copier(_offre(cx, offre_id), score.charger_profil(), choix.model_dump())}


@routes.post("/{offre_id}/coller")
def coller(offre_id: int, c: Collage):
    try:
        v = redaction.lire_reponse(c.texte)
    except ValueError as e:
        raise HTTPException(422, str(e))
    with closing(base.ouvrir()) as cx:
        _offre(cx, offre_id)
        _ajouter_version(cx, offre_id, v, "claude")
        cx.commit()
        return atelier(cx, offre_id)


@routes.post("/{offre_id}/versions")
def enregistrer(offre_id: int, t: Textes):
    with closing(base.ouvrir()) as cx:
        _offre(cx, offre_id)
        _ajouter_version(cx, offre_id, t.model_dump(), "toi")
        cx.commit()
        return atelier(cx, offre_id)


@routes.post("/{offre_id}/chat")
def discuter(offre_id: int, m: Message):
    with closing(base.ouvrir()) as cx:
        o = _offre(cx, offre_id)
        historique = [dict(l) for l in cx.execute("SELECT * FROM message_chat WHERE offre_id = ? ORDER BY id", (offre_id,))]
        r = _avec_claude(lambda: redaction.discuter(cx, o, score.charger_profil(), _derniere(cx, offre_id), historique, m.message))
        _creer(cx, offre_id)
        cx.execute("INSERT INTO message_chat (offre_id, demande, reponse, proposition, creee_le) VALUES (?, ?, ?, ?, ?)",
                   (offre_id, m.message, r["reponse"], json.dumps(r["proposition"], ensure_ascii=False) if r["proposition"] else None,
                    base.iso(base.maintenant())))
        cx.commit()
        return atelier(cx, offre_id)


@routes.post("/{offre_id}/propositions/{message_id}")
def decider(offre_id: int, message_id: int, d: Decision):
    with closing(base.ouvrir()) as cx:
        l = cx.execute("UPDATE message_chat SET decision = ? WHERE id = ? AND offre_id = ? AND decision IS NULL AND proposition IS NOT NULL "
                       "RETURNING proposition", ("acceptee" if d.accepter else "refusee", message_id, offre_id)).fetchone()
        if not l:
            raise HTTPException(409, "Cette proposition a déjà reçu une réponse.")
        if d.accepter:
            _ajouter_version(cx, offre_id, json.loads(l["proposition"]), "chat")
        cx.commit()
        return atelier(cx, offre_id)


@routes.post("/{offre_id}/relire")
def relire(offre_id: int, _: Vide):
    with closing(base.ouvrir()) as cx:
        o, v = _offre(cx, offre_id), _derniere(cx, offre_id)
        if not v:
            raise HTTPException(409, "Il n'y a pas encore de texte à relire.")
        phrases = _avec_claude(lambda: redaction.relire(cx, o, score.charger_profil(), v))
        cx.execute("UPDATE brouillon_version SET verification = ? WHERE id = ?", (json.dumps(phrases, ensure_ascii=False), v["id"]))
        cx.commit()
        return atelier(cx, offre_id)


@routes.get("/{offre_id}/lettre.pdf")
def lettre(offre_id: int):
    with closing(base.ouvrir()) as cx:
        o, v = _offre(cx, offre_id), _derniere(cx, offre_id)
        if not v:
            raise HTTPException(404, "Il n'y a pas encore de lettre.")
        return Response(documents.lettre_pdf(score.charger_profil(), o["entreprise"], v["objet"], v["lettre"]), media_type="application/pdf")


# Envoi

class Envoi(BaseModel):
    version_id: int  # La version affichée à l'écran : une autre n'est jamais envoyée à sa place.
    destinataire: str = Field(max_length=200)
    joindre_cv: bool = True
    joindre_lettre: bool = True
    alertes_vues: bool = False
    essai: bool = False  # Envoie à sa propre adresse, sans toucher au suivi.


@routes.post("/{offre_id}/envoyer")
def envoyer(offre_id: int, e: Envoi):
    compte = gmail.compte()
    if not compte:
        raise HTTPException(503, "Gmail n'est pas connecté sur ton PC.")
    destinataire = compte if e.essai else e.destinataire.strip()
    if not gmail.adresse_valide(destinataire):
        raise HTTPException(422, "L'adresse du destinataire n'est pas valide.")
    if not verrou_envoi.acquire(blocking=False):
        raise HTTPException(409, "Un envoi est déjà en cours.")
    try:
        with closing(base.ouvrir()) as cx:
            return _envoyer(cx, offre_id, e, destinataire)
    finally:
        verrou_envoi.release()


def _envoyer(cx, offre_id: int, e: Envoi, destinataire: str) -> dict:
    o, v, profil = _offre(cx, offre_id), _derniere(cx, offre_id), score.charger_profil()
    if not v or v["id"] != e.version_id:
        raise HTTPException(409, "Les textes ont changé depuis l'ouverture de cet écran. Relis la dernière version.")
    if not e.essai:
        envoi = cx.execute("SELECT envoi FROM candidature WHERE offre_id = ?", (offre_id,)).fetchone()["envoi"]
        if envoi == "fait":
            raise HTTPException(409, "Cette candidature est déjà partie.")
        if envoi == "en_cours":
            raise HTTPException(409, "Un envoi précédent est resté sans réponse. Dis d'abord s'il est bien parti.")
        if not e.alertes_vues and (_controles(o, profil, v) or json.loads(v["verification"] or "[]")):
            raise HTTPException(409, "Des points sont à vérifier dans tes textes. Confirme que tu les as relus.")
    pieces = []
    nom = documents.nom_fichier(profil.get("identite", {}).get("nom", ""))
    if e.joindre_cv:
        cv = documents.chemin_cv(profil, o["cible"])
        if not cv:
            raise HTTPException(409, "Le fichier du CV est introuvable sur ton PC. Le mail n'est pas parti.")
        pieces.append((cv.name, cv.read_bytes()))
    if e.joindre_lettre:
        pieces.append((f"Lettre_{nom}.pdf", documents.lettre_pdf(profil, o["entreprise"], v["objet"], v["lettre"])))
    m = gmail.message(destinataire, ("[Essai] " if e.essai else "") + v["objet"], f"{v['mail']}\n\n{documents.signature(profil)}\n", pieces)

    def noter(envoi: str) -> None:
        if not e.essai:
            cx.execute("UPDATE candidature SET envoi = ?, destinataire = ? WHERE offre_id = ?", (envoi, destinataire, offre_id))
            cx.commit()

    # Noté avant l'envoi : si le PC s'arrête au milieu, la candidature ne peut pas partir deux fois sans prévenir.
    noter("en_cours")
    try:
        gmail.envoyer(m)
    except gmail.EnvoiRefuse as x:
        noter("")
        raise HTTPException(502, str(x))
    except gmail.EnvoiIncertain:
        raise HTTPException(504, "Gmail n'a pas répondu : le mail est peut-être parti. Regarde dans tes messages envoyés avant de recommencer.")
    if not e.essai:
        noter("fait")
        _changer_etat(cx, offre_id, "envoyee")
        cx.commit()
    return atelier(cx, offre_id)


# Suivi

Etat = Literal["a_postuler", "envoyee", "relance", "entretien", "refus", "acceptee"]


class Suivi(BaseModel):
    etat: Etat | None = None
    note: str | None = Field(None, max_length=4000)
    envoi_parti: bool | None = None  # Réponse à un envoi resté incertain.


def _changer_etat(cx, offre_id: int, etat: str) -> None:
    t = base.maintenant()
    # La relance est proposée une semaine après l'envoi, et seulement tant qu'il n'y a pas de réponse.
    cx.execute("""UPDATE candidature SET etat = :etat, modifiee_le = :t,
                    envoyee_le = CASE WHEN :etat = 'a_postuler' THEN NULL ELSE COALESCE(envoyee_le, :t) END,
                    envoi = CASE WHEN :etat = 'a_postuler' THEN '' ELSE 'fait' END,
                    relance_le = CASE WHEN :etat = 'envoyee' THEN :relance END
                  WHERE offre_id = :id""",
               {"etat": etat, "t": base.iso(t), "relance": base.iso(t + RELANCE), "id": offre_id})


@routes.patch("/{offre_id}")
def suivre(offre_id: int, s: Suivi):
    with closing(base.ouvrir()) as cx:
        _offre(cx, offre_id)
        _creer(cx, offre_id)
        if s.envoi_parti is not None:
            s.etat = "envoyee" if s.envoi_parti else "a_postuler"
        if s.etat:
            _changer_etat(cx, offre_id, s.etat)
        if s.note is not None:
            cx.execute("UPDATE candidature SET note = ? WHERE offre_id = ?", (s.note.strip(), offre_id))
        cx.commit()
        return atelier(cx, offre_id)


@routes.delete("/{offre_id}")
def retirer(offre_id: int):
    """Seulement avant l'envoi : une candidature partie reste dans le suivi."""
    with closing(base.ouvrir()) as cx:
        if not cx.execute("DELETE FROM candidature WHERE offre_id = ? AND etat = 'a_postuler' AND envoi = '' RETURNING 1", (offre_id,)).fetchone():
            raise HTTPException(409, "Cette candidature est déjà partie : elle reste dans ton suivi.")
        cx.commit()
        return {"retiree": True}
