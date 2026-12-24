"""Fichier à importer dans l'application, qui fonctionne ensuite sans le PC."""
import base64
import json
from pathlib import Path

from . import base, documents, score

# Mêmes tables et mêmes colonnes que TABLES dans mobile/src/local/moteur.ts.
TABLES = {
    # Fermée depuis Madagascar : l'application la garde sans son texte, qui ne sera jamais lu.
    "offre": "SELECT id, cle, titre, entreprise, CASE eligible WHEN 'non' THEN '' ELSE description END, lieu, eligible, contrat, "
             "publiee_le, fin_annonce, date_limite, vue_le FROM offre",
    "offre_source": "SELECT offre_id, source, url FROM offre_source",
    "score": "SELECT offre_id, total, detail FROM score WHERE offre_id IN (SELECT id FROM offre WHERE eligible != 'non')",
    "retour": "SELECT offre_id, pertinente, note_le FROM retour",
    "echantillon": "SELECT offre_id FROM echantillon",
    "collecte": "SELECT source, max(faite_le), recues, erreur, (SELECT max(faite_le) FROM collecte r WHERE r.source = c.source AND r.erreur IS NULL) "
                "FROM collecte c GROUP BY source",
    "candidature": "SELECT offre_id, etat, destinataire, envoi, envoyee_le, relance_le, note, modifiee_le FROM candidature",
    "brouillon_version": "SELECT id, offre_id, objet, mail, lettre, origine, creee_le FROM brouillon_version",
    "message_chat": "SELECT id, offre_id, demande, reponse, proposition, decision, creee_le FROM message_chat",
}


def creer(cx) -> dict:
    profil = score.charger_profil()
    tables = {nom: [list(l) for l in cx.execute(requete)] for nom, requete in TABLES.items()}
    tables["cv"] = []
    for nom in dict.fromkeys(c["cv"] for c in profil["cibles"].values()):
        cible = next(n for n, c in profil["cibles"].items() if c["cv"] == nom)
        chemin = documents.chemin_cv(profil, cible)
        contenu = base64.b64encode(chemin.read_bytes()).decode() if chemin else None
        tables["cv"].append([nom, documents.texte_cv(chemin), contenu])
    return {"format": "workflow-emploi", "version": 1, "faite_le": base.iso(base.maintenant()), "profil": profil, "tables": tables}


def ecrire(cx, chemin: Path) -> None:
    chemin.write_text(json.dumps(creer(cx), ensure_ascii=False), encoding="utf-8")
