"""Base SQLite : une offre peut être vue sur plusieurs sources."""
import json
import re
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

from .texte import normaliser

CHEMIN = Path(__file__).resolve().parent.parent / "donnees" / "emploi.db"

SCHEMA = """
CREATE TABLE IF NOT EXISTS offre (
    id INTEGER PRIMARY KEY,
    cle TEXT NOT NULL UNIQUE,
    titre TEXT NOT NULL,
    entreprise TEXT NOT NULL,
    description TEXT NOT NULL,
    lieu TEXT NOT NULL DEFAULT '',
    eligible TEXT NOT NULL CHECK (eligible IN ('oui', 'non', 'inconnu')),
    contrat TEXT NOT NULL DEFAULT '',
    publiee_le TEXT,
    fin_annonce TEXT,
    date_limite TEXT,
    vue_le TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS offre_source (
    offre_id INTEGER NOT NULL REFERENCES offre(id) ON DELETE CASCADE,
    source TEXT NOT NULL,
    url TEXT NOT NULL,
    PRIMARY KEY (offre_id, source)
);
CREATE TABLE IF NOT EXISTS score (
    offre_id INTEGER PRIMARY KEY REFERENCES offre(id) ON DELETE CASCADE,
    total INTEGER NOT NULL,
    cible TEXT NOT NULL,
    detail TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS retour (
    offre_id INTEGER PRIMARY KEY REFERENCES offre(id) ON DELETE CASCADE,
    pertinente INTEGER NOT NULL CHECK (pertinente IN (0, 1)),
    note_le TEXT NOT NULL
);
-- Les 50 offres qui servent à mesurer le tri : fixées une fois, pour comparer les réglages sur le même jeu.
CREATE TABLE IF NOT EXISTS echantillon (
    offre_id INTEGER PRIMARY KEY REFERENCES offre(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS collecte (
    source TEXT NOT NULL,
    faite_le TEXT NOT NULL,
    recues INTEGER NOT NULL,
    erreur TEXT
);
CREATE TABLE IF NOT EXISTS candidature (
    offre_id INTEGER PRIMARY KEY REFERENCES offre(id) ON DELETE CASCADE,
    etat TEXT NOT NULL DEFAULT 'a_postuler'
        CHECK (etat IN ('a_postuler', 'envoyee', 'relance', 'entretien', 'refus', 'acceptee')),
    destinataire TEXT NOT NULL DEFAULT '',
    -- 'en_cours' qui dure : Gmail n'a pas répondu, on ne sait pas si le mail est parti.
    envoi TEXT NOT NULL DEFAULT '' CHECK (envoi IN ('', 'en_cours', 'fait')),
    envoyee_le TEXT,
    relance_le TEXT,
    note TEXT NOT NULL DEFAULT '',
    modifiee_le TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS brouillon_version (
    id INTEGER PRIMARY KEY,
    offre_id INTEGER NOT NULL REFERENCES candidature(offre_id) ON DELETE CASCADE,
    objet TEXT NOT NULL,
    mail TEXT NOT NULL,
    lettre TEXT NOT NULL,
    origine TEXT NOT NULL CHECK (origine IN ('claude', 'chat', 'toi')),
    creee_le TEXT NOT NULL,
    verification TEXT  -- NULL : pas encore relue par Claude. Sinon, liste des phrases sans preuve.
);
CREATE TABLE IF NOT EXISTS message_chat (
    id INTEGER PRIMARY KEY,
    offre_id INTEGER NOT NULL REFERENCES candidature(offre_id) ON DELETE CASCADE,
    demande TEXT NOT NULL,
    reponse TEXT NOT NULL,
    proposition TEXT,
    decision TEXT CHECK (decision IN ('acceptee', 'refusee')),
    creee_le TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS appel_ia (
    fait_le TEXT NOT NULL,
    modele TEXT NOT NULL,
    lus INTEGER NOT NULL,
    ecrits INTEGER NOT NULL,
    cout REAL NOT NULL
);
"""


def maintenant() -> datetime:
    return datetime.now(timezone.utc)


def iso(d: datetime | None) -> str | None:
    """Toutes les dates sont stockées en UTC, dans un format comparable."""
    return d.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ") if d else None


def ouvrir(chemin: Path | str = CHEMIN) -> sqlite3.Connection:
    if chemin != ":memory:":
        Path(chemin).parent.mkdir(parents=True, exist_ok=True)
    cx = sqlite3.connect(chemin, timeout=15)
    cx.row_factory = sqlite3.Row
    cx.execute("PRAGMA foreign_keys = ON")
    cx.executescript(SCHEMA)
    return cx


def cle_offre(entreprise: str, titre: str) -> str:
    """Ignore ce qui varie d'une republication à l'autre : « | Remote - Contract »."""
    t = re.sub(r"\b(remote|global|worldwide|contract|h f|f h|m f d)\b", " ", normaliser(titre.split("|")[0]))
    return f"{normaliser(entreprise)}|{' '.join(t.split())}"


def enregistrer(cx: sqlite3.Connection, o: dict) -> int:
    """Ajoute l'offre, ou complète celle qui a la même entreprise et le même titre."""
    cle = cle_offre(o["entreprise"], o["titre"])
    v = {
        "cle": cle, "titre": o["titre"], "entreprise": o["entreprise"],
        "description": o["description"], "lieu": o.get("lieu", ""),
        "eligible": o["eligible"], "contrat": o.get("contrat", ""),
        "publiee_le": iso(o.get("publiee_le")), "fin_annonce": iso(o.get("fin_annonce")),
        "date_limite": iso(o.get("date_limite")), "vue_le": iso(maintenant()),
    }
    # Une même offre peut être ouverte à Madagascar sur un site et muette sur un
    # autre : « oui » l'emporte, puis « non », puis « inconnu ».
    offre_id = cx.execute(
        """
        INSERT INTO offre (cle, titre, entreprise, description, lieu, eligible, contrat,
                           publiee_le, fin_annonce, date_limite, vue_le)
        VALUES (:cle, :titre, :entreprise, :description, :lieu, :eligible, :contrat,
                :publiee_le, :fin_annonce, :date_limite, :vue_le)
        ON CONFLICT (cle) DO UPDATE SET
            description = CASE WHEN length(excluded.description) > length(description)
                               THEN excluded.description ELSE description END,
            lieu = CASE WHEN lieu = '' THEN excluded.lieu ELSE lieu END,
            contrat = CASE WHEN contrat = '' THEN excluded.contrat ELSE contrat END,
            eligible = CASE
                WHEN 'oui' IN (eligible, excluded.eligible) THEN 'oui'
                WHEN 'non' IN (eligible, excluded.eligible) THEN 'non'
                ELSE 'inconnu' END,
            publiee_le = COALESCE(max(publiee_le, excluded.publiee_le), publiee_le, excluded.publiee_le),
            fin_annonce = COALESCE(max(fin_annonce, excluded.fin_annonce), fin_annonce, excluded.fin_annonce),
            date_limite = COALESCE(excluded.date_limite, date_limite),
            vue_le = excluded.vue_le
        RETURNING id
        """, v).fetchone()[0]
    cx.execute(
        "INSERT INTO offre_source VALUES (?, ?, ?) "
        "ON CONFLICT (offre_id, source) DO UPDATE SET url = excluded.url",
        (offre_id, o["source"], o["url"]))
    return offre_id


def completer(cx: sqlite3.Connection, offre_id: int, o: dict) -> bool:
    """Ajoute l'annonce à une offre reçue par mail. La clé ne change pas : le prochain mail retrouvera l'offre."""
    v = {c: iso(o[c]) if c in ("publiee_le", "fin_annonce", "date_limite") else o[c]
         for c in ("titre", "entreprise", "description", "lieu", "publiee_le", "fin_annonce", "date_limite")}
    return cx.execute("""
        UPDATE offre SET titre = :titre, entreprise = :entreprise, description = :description, lieu = :lieu,
            publiee_le = COALESCE(:publiee_le, publiee_le), fin_annonce = COALESCE(:fin_annonce, fin_annonce),
            date_limite = COALESCE(:date_limite, date_limite)
        WHERE id = :id""", {**v, "id": offre_id}).rowcount == 1


def enregistrer_score(cx: sqlite3.Connection, offre_id: int, s: dict) -> None:
    cx.execute("INSERT OR REPLACE INTO score VALUES (?, ?, ?, ?)",
               (offre_id, s["total"], s["cible"], json.dumps(s, ensure_ascii=False)))
