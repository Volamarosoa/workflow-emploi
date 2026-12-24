import base64
import email
import email.policy
import io
import json
from contextlib import closing
from types import SimpleNamespace as N

import pytest
import requests
from pypdf import PdfReader

from emploi import api, base, candidature, collecte, documents, faits, gmail, redaction, score
from fastapi.testclient import TestClient

from outils import offre

TEXTES = {"objet": "Candidature : Data Engineer", "mail": "Bonjour,\n\nVoici mon CV.\n\nCordialement,",
          "lettre": "Madame, Monsieur,\n\nJ'écris des modèles dbt en production.\n\nCordialement,"}


@pytest.fixture
def banc(tmp_path, monkeypatch, coffre_jetable):
    """Offre, profil et CV fictifs ; Claude et Gmail remplacés. Rien ne sort du PC."""
    ouvrir = base.ouvrir
    monkeypatch.setattr(base, "ouvrir", lambda: ouvrir(tmp_path / "t.db"))
    monkeypatch.setattr(base, "CHEMIN", tmp_path / "emploi.db")
    monkeypatch.setattr(score, "DOSSIER", tmp_path)
    profil = json.loads(score.EXEMPLE.read_text(encoding="utf-8"))
    profil["dossier_cv"] = "cv"
    (tmp_path / "profil.json").write_text(json.dumps(profil), encoding="utf-8")
    (tmp_path / "cv").mkdir()
    cv = documents.lettre_pdf(profil, "", "CV", "173 modèles dbt en production. Contact : moi@exemple.test, +261 34 00 000 00.")
    (tmp_path / "cv" / "CV_data.pdf").write_bytes(cv)
    with closing(base.ouvrir()) as cx:
        i = base.enregistrer(cx, offre(description=offre()["description"] + "\nApply: jobs@acme.test"))
        collecte.renoter(cx)

    b = N(id=i, reponses=[], demandes=[], envoyes=[], coffre=coffre_jetable, cv=cv, dossier=tmp_path,
          api=TestClient(api.app, base_url="http://localhost", client=("127.0.0.1", 5000)))

    def appeler(cx, systeme, demande, schema):
        b.demandes.append((systeme, demande))
        return b.reponses.pop(0)

    b.vrai_appel = redaction.appeler
    monkeypatch.setattr(redaction, "appeler", appeler)
    monkeypatch.setattr(gmail, "envoyer", b.envoyes.append)
    b.post = lambda chemin, **corps: b.api.post(f"/api/candidatures/{i}/{chemin}", json=corps)
    b.lire = lambda: b.api.get(f"/api/candidatures/{i}").json()
    return b


def test_redaction_chat_et_versions(banc):
    assert banc.lire()["candidature"] is None  # Regarder une offre ne crée pas de candidature.
    banc.reponses = [TEXTES, {"reponse": "Fait.", "proposition": {**TEXTES, "mail": "Plus court."}},
                     {"reponse": "Non.", "proposition": {**TEXTES, "mail": "Autre."}}, {"reponse": "Une réponse.", "proposition": None}]
    a = banc.post("rediger", langue="en").json()
    assert a["versions"][0]["mail"] == TEXTES["mail"] and a["adresses"] == ["jobs@acme.test"]
    systeme, demande = banc.demandes[0]
    assert "173 modèles" in systeme and "en anglais" in demande
    assert "moi@exemple.test" not in systeme and "+261" not in systeme  # Coordonnées gardées sur le PC.

    a = banc.post("chat", message="Plus court").json()
    assert a["versions"][0]["mail"] == TEXTES["mail"]  # Rien ne change sans accord.
    m = a["messages"][0]["id"]
    a = banc.post(f"propositions/{m}", accepter=True).json()
    assert [v["mail"] for v in a["versions"]] == ["Plus court.", TEXTES["mail"]]
    assert banc.post(f"propositions/{m}", accepter=True).status_code == 409

    m = banc.post("chat", message="Autre").json()["messages"][1]["id"]
    assert len(banc.post(f"propositions/{m}", accepter=False).json()["versions"]) == 2
    a = banc.post("chat", message="Une question").json()
    assert banc.post(f"propositions/{a['messages'][2]['id']}", accepter=True).status_code == 409
    assert "proposition acceptée" in banc.demandes[-1][1] and "proposition refusée" in banc.demandes[-1][1]
    assert banc.post("versions", objet="Un\nobjet", mail="m", lettre="l").json()["versions"][0]["objet"] == "Un objet"


def test_controle_des_faits(banc):
    banc.post("versions", **{**TEXTES, "lettre": "J'ai 12 ans d'expérience avec Snowflake et 173 modèles dbt. [Nom]"})
    controles = " | ".join(banc.lire()["controles"])
    assert "12" in controles and "Snowflake" in controles and "[Nom]" in controles
    assert "173" not in controles and "dbt" not in controles
    # Une citation inventée par Claude ne vaut pas une preuve.
    banc.reponses = [{"affirmations": [{"phrase": "vraie", "citation": "173 MODÈLES dbt"}, {"phrase": "inventée", "citation": "dix ans chez Google"},
                                       {"phrase": "sans preuve", "citation": None}]}]
    assert banc.post("relire").json()["versions"][0]["verification"] == ["inventée", "sans preuve"]
    assert faits.signaler({"objet": "", "mail": "", "lettre": "5,000 lignes"}, "5 000 lignes", {"competences": {}}, "") == []


def envoyer(banc, **k):
    return banc.post("envoyer", **{"version_id": banc.lire()["versions"][0]["id"], "destinataire": "jobs@acme.test", **k})


def test_envoi(banc):
    banc.post("versions", **TEXTES)
    assert envoyer(banc).status_code == 503  # Gmail non connecté.
    banc.coffre["gmail"] = {"email": "moi@exemple.test"}
    assert envoyer(banc, destinataire="a@b.test, c@d.test").status_code == 422
    assert envoyer(banc, version_id=999).status_code == 409
    assert not banc.envoyes

    assert envoyer(banc, essai=True).json()["candidature"]["etat"] == "a_postuler"
    assert banc.envoyes[0]["To"] == "moi@exemple.test" and banc.envoyes[0]["Subject"].startswith("[Essai]")

    c = envoyer(banc).json()["candidature"]
    assert (c["etat"], c["envoi"], c["destinataire"]) == ("envoyee", "fait", "jobs@acme.test")
    assert c["relance_le"] > c["envoyee_le"]
    m = email.message_from_bytes(banc.envoyes[1].as_bytes(), policy=email.policy.default)
    assert m["To"] == "jobs@acme.test" and m["Subject"] == TEXTES["objet"]
    assert "prenom.nom@exemple.test" in m.get_body().get_content()
    cv, lettre = m.iter_attachments()
    assert cv.get_filename() == "CV_data.pdf" and cv.get_content() == banc.cv
    assert "modèles dbt" in PdfReader(io.BytesIO(lettre.get_content())).pages[0].extract_text()
    assert envoyer(banc).status_code == 409 and len(banc.envoyes) == 2  # Jamais deux fois.
    assert banc.api.delete(f"/api/candidatures/{banc.id}").status_code == 409


def test_envoi_bloque_ou_incertain(banc, monkeypatch):
    banc.coffre["gmail"] = {"email": "moi@exemple.test"}
    banc.post("versions", **{**TEXTES, "mail": "J'ai 40 ans d'expérience."})
    assert envoyer(banc).status_code == 409 and not banc.envoyes
    monkeypatch.setattr(gmail, "envoyer", lambda m: (_ for _ in ()).throw(gmail.EnvoiRefuse("non")))
    assert envoyer(banc, alertes_vues=True).status_code == 502
    assert banc.lire()["candidature"]["envoi"] == ""  # Refus certain : on peut recommencer.
    monkeypatch.setattr(gmail, "envoyer", lambda m: (_ for _ in ()).throw(gmail.EnvoiIncertain()))
    assert envoyer(banc, alertes_vues=True).status_code == 504
    monkeypatch.setattr(gmail, "envoyer", banc.envoyes.append)
    assert envoyer(banc, alertes_vues=True).status_code == 409 and not banc.envoyes
    suivre = lambda **k: banc.api.patch(f"/api/candidatures/{banc.id}", json=k).json()["candidature"]
    assert suivre(envoi_parti=False)["envoi"] == ""
    assert envoyer(banc, alertes_vues=True).status_code == 200
    (banc.dossier / "cv" / "CV_data.pdf").unlink()
    suivre(etat="a_postuler")
    assert envoyer(banc, alertes_vues=True).status_code == 409 and len(banc.envoyes) == 1  # Pas de mail sans le CV annoncé.


def test_suivi(banc):
    suivre = lambda **k: banc.api.patch(f"/api/candidatures/{banc.id}", json=k)
    c = suivre(etat="envoyee", note=" vue sur le site ").json()["candidature"]
    assert c["envoyee_le"] and c["relance_le"] and c["note"] == "vue sur le site"
    envoyee = c["envoyee_le"]
    c = suivre(etat="entretien").json()["candidature"]
    assert c["envoyee_le"] == envoyee and c["relance_le"] is None
    assert suivre(etat="perdue").status_code == 422
    # L'offre expire : elle quitte les listes, pas le suivi.
    with closing(base.ouvrir()) as cx:
        cx.execute("UPDATE offre SET fin_annonce = '2020-01-01T00:00:00Z'")
        cx.commit()
    s = banc.api.get("/api/synchro").json()
    assert s["offres"] == [] and s["candidatures"][0]["titre"] == "Data Engineer"
    assert s["services"] == {"claude": False, "gmail": None, "alertes": False, "depense": 0, "plafond": redaction.PLAFOND_MENSUEL}
    suivre(etat="a_postuler")
    assert banc.api.delete(f"/api/candidatures/{banc.id}").status_code == 200
    assert banc.lire()["candidature"] is None


def test_copier_coller(banc):
    texte = banc.post("demande").json()["texte"]
    assert "Acme" in texte and "173 modèles" in texte and "OBJET" in texte
    reponse = "**OBJET**\nCandidature\n\n## MAIL :\nBonjour,\nMon mail.\n\nLETTRE\nMadame,\n\nMa lettre."
    v = banc.post("coller", texte=reponse).json()["versions"][0]
    assert (v["objet"], v["mail"], v["lettre"]) == ("Candidature", "Bonjour,\nMon mail.", "Madame,\n\nMa lettre.")
    assert redaction.lire_reponse("OBJET : Poste\nMAIL : Bonjour\nLETTRE : Madame")["objet"] == "Poste"
    assert banc.post("coller", texte="Voici juste une lettre sans parties").status_code == 422


# Appels réels des bibliothèques, avec un faux réseau.

class FauxFlux:
    def __init__(self, message): self.message = message
    def __enter__(self): return self
    def __exit__(self, *_): return False
    def get_final_message(self): return self.message


def test_appel_claude(banc, monkeypatch):
    with closing(base.ouvrir()) as cx:
        appel = lambda: banc.vrai_appel(cx, "s", "d", redaction.BROUILLON)
        with pytest.raises(redaction.ErreurClaude, match="Aucune clé"):
            appel()
        banc.coffre["claude"] = {"cle": "sk-ant-fausse"}
        m = N(model="claude-opus-5-6", stop_reason="end_turn", content=[N(type="thinking"), N(type="text", text=json.dumps(TEXTES))],
              usage=N(input_tokens=1000, output_tokens=2000, cache_creation_input_tokens=None, cache_read_input_tokens=0))
        recus = []
        flux = lambda **k: recus.append(k) or FauxFlux(m)
        monkeypatch.setattr(redaction, "client", lambda: N(beta=N(messages=N(stream=flux))))
        assert appel() == TEXTES
        assert redaction.depense_du_mois(cx) == pytest.approx(0.044)
        for raison in ("refusal", "max_tokens", "schema_enforcement_failed"):
            m.stop_reason = raison
            with pytest.raises(redaction.ErreurClaude):
                appel()
        assert redaction.depense_du_mois(cx) == pytest.approx(0.176)  # Une réponse inutilisable est payée quand même.
        monkeypatch.setattr(redaction, "PLAFOND_MENSUEL", 0.1)
        with pytest.raises(redaction.ErreurClaude, match="plafond"):
            appel()
        assert len(recus) == 4


def test_double_demande_refusee(banc):
    with candidature.verrou_claude:
        assert banc.post("rediger").status_code == 409


@pytest.mark.parametrize("reponse, erreur", [(200, None), (400, "EnvoiRefuse"), (503, "EnvoiIncertain"), (None, "EnvoiIncertain")])
def test_requete_gmail(monkeypatch, reponse, erreur):
    vus = []

    def post(url, json, timeout):
        vus.append((url, json))
        if reponse is None:
            raise requests.Timeout
        return N(status_code=reponse, json=lambda: {"error": {"message": "x"}})

    monkeypatch.setattr(gmail, "_session", lambda: N(credentials=N(refresh=lambda r: None), post=post))
    m = gmail.message("a@b.test", "Été", "Bonjour é", [("cv.pdf", b"%PDF")])
    if erreur:
        with pytest.raises(getattr(gmail, erreur)):
            gmail.envoyer(m)
    else:
        gmail.envoyer(m)
    relu = email.message_from_bytes(base64.urlsafe_b64decode(vus[0][1]["raw"]), policy=email.policy.default)
    assert relu["Subject"] == "Été" and vus[0][0].startswith("https://gmail.googleapis.com/")
