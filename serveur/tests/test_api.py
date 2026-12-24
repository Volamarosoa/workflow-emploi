from datetime import timedelta
import json
import time

import pytest
from fastapi.testclient import TestClient

from emploi import acces, api, base, collecte, score

from outils import offre


def ajouter(cx, **k):
    i = base.enregistrer(cx, offre(**k))
    collecte.renoter(cx)
    return i


def test_listes(cx):
    t = base.maintenant()
    ajouter(cx, entreprise="recente")
    ajouter(cx, entreprise="vieille", publiee_le=t - timedelta(days=20))
    ajouter(cx, entreprise="urgente", publiee_le=t - timedelta(days=20), fin_annonce=t + timedelta(days=3))
    ajouter(cx, entreprise="limite", publiee_le=t - timedelta(days=20), date_limite=t + timedelta(days=2))
    ajouter(cx, entreprise="expiree", fin_annonce=t - timedelta(hours=1))
    ajouter(cx, entreprise="fermee", eligible="non")
    ajouter(cx, entreprise="floue", eligible="inconnu", publiee_le=None, fin_annonce=None)
    noms = lambda l: {o["entreprise"] for o in api.lister(cx, l)}
    assert noms("nouvelles") == {"recente"}
    assert noms("expirent") == {"urgente", "limite"}
    assert noms("a_verifier") == {"floue"}
    assert noms("toutes") == {"recente", "vieille", "urgente", "limite", "floue"}


@pytest.fixture
def dossier(tmp_path, monkeypatch):
    """Base, code et profil dans un dossier jetable : les vrais fichiers ne sont jamais touchés."""
    ouvrir = base.ouvrir
    monkeypatch.setattr(base, "ouvrir", lambda: ouvrir(tmp_path / "t.db"))
    monkeypatch.setattr(base, "CHEMIN", tmp_path / "donnees" / "emploi.db")
    monkeypatch.setattr(score, "DOSSIER", tmp_path)
    return tmp_path


def client(ip="127.0.0.1", hote="localhost"):
    return TestClient(api.app, base_url=f"http://{hote}", client=(ip, 5000))


def attendre():
    fin = time.time() + 20
    while api.verrou.locked() and time.time() < fin:
        time.sleep(0.02)
    assert not api.verrou.locked()


def test_api(dossier):
    c = client()
    r = c.post("/api/offres", json={"titre": "Data Engineer", "entreprise": "Acme", "url": "https://exemple.test",
                                    "texte": "<script>alert(1)</script>" + offre()["description"]})
    assert r.status_code == 200
    assert "alert" not in c.get("/api/offres?liste=toutes").json()[0]["description"]
    assert c.post(f"/api/offres/{r.json()['id']}/retour", json={"pertinente": True}).json()["haut_pertinentes"] == 1
    assert c.post("/api/offres/999/retour", json={"pertinente": True}).status_code == 404
    assert c.post("/api/offres", json={"titre": "X", "entreprise": "", "url": "javascript:alert(1)", "texte": ""}).status_code == 422
    assert c.get("/api/etat", headers={"Host": "pirate.test"}).status_code == 401
    assert c.get("/api/etat").json()["compteurs"] == {"expirent": 0, "a_verifier": 1, "a_noter": 0}
    assert c.get("/").status_code == 200
    assert c.get("/polices/DMSans_400Regular.ttf").status_code == 200


def test_retour_conserve_apres_collecte(cx):
    i = ajouter(cx)
    cx.execute("INSERT INTO retour VALUES (?, 1, '')", (i,))
    ajouter(cx)
    assert api.lister(cx, "toutes")[0]["pertinente"] is True


def test_acces_du_telephone(dossier):
    t = client("192.168.1.20", "192.168.1.5:8010")
    code = acces.code_acces()
    assert len(code) == 8 and code == acces.code_acces()
    for chemin in ("/", "/api/synchro", "/api/etat", "/docs", "/polices/DMSans_400Regular.ttf"):
        assert t.get(chemin).status_code == 401
        assert t.get(chemin, headers={"X-Code": "FAUX2345"}).status_code == 401
    assert t.get("/api/synchro", headers={"X-Code": code.lower()}).status_code == 200
    # Le téléphone ne peut pas se faire passer pour le PC avec un faux nom d'hôte.
    assert t.get("/api/synchro", headers={"Host": "localhost"}).status_code == 401


def test_seul_l_apercu_web_est_accepte(dossier):
    def origine(o):
        return client().get("/api/etat", headers={"Origin": o}).headers.get("access-control-allow-origin")
    assert origine("http://localhost:8082") == "http://localhost:8082"
    assert origine("https://pirate.test") is None


def test_synchro(dossier):
    with base.ouvrir() as cx:
        i = ajouter(cx)
    s = client().get("/api/synchro").json()
    assert [o["id"] for o in s["offres"]] == s["a_noter"] == [i]
    assert s["en_cours"] is False
    assert s["profil"]["personnel"] is False and len(s["profil"]["cibles"]) == 3


def test_echantillon_fixe(cx):
    """La mesure porte toujours sur les mêmes 50 offres, sans montrer leur classement."""
    for n in range(60):
        base.enregistrer(cx, offre(entreprise=f"e{n}"))
    collecte.renoter(cx)
    premieres = {o["id"] for o in api.a_noter(cx)}
    assert len(premieres) == 50 and api.mesurer(cx)["total"] == 50
    classement = [o["id"] for o in api.lister(cx, "a_noter")]
    assert [o["id"] for o in api.a_noter(cx)] != classement
    # De nouvelles offres mieux classées n'entrent pas dans l'échantillon.
    for n in range(5):
        base.enregistrer(cx, offre(entreprise=f"nouvelle{n}"))
    collecte.renoter(cx)
    cx.execute("UPDATE score SET total = 100 WHERE offre_id NOT IN (SELECT offre_id FROM echantillon)")
    assert {o["id"] for o in api.a_noter(cx)} == premieres
    # Expirée : elle sort si elle n'est pas notée, elle compte encore si elle l'est.
    notee, oubliee = classement[:2]
    cx.execute("INSERT INTO retour VALUES (?, 1, '')", (notee,))
    cx.execute("UPDATE offre SET fin_annonce = '2020-01-01T00:00:00Z' WHERE id IN (?, ?)", (notee, oubliee))
    m = api.mesurer(cx)
    assert (m["total"], m["notees"], m["pertinentes"], m["haut_pertinentes"], m["haut_non_notees"]) == (49, 1, 1, 1, 9)
    assert api.a_noter(cx)[-1]["id"] == notee


def test_retirer_une_note(dossier):
    with base.ouvrir() as cx:
        i = ajouter(cx)
    c = client()
    c.post(f"/api/offres/{i}/retour", json={"pertinente": False})
    assert c.get("/api/offres?liste=toutes").json()[0]["pertinente"] is False
    c.post(f"/api/offres/{i}/retour", json={"pertinente": None})
    assert c.get("/api/offres?liste=toutes").json()[0]["pertinente"] is None


def test_modifier_le_profil(dossier):
    with base.ouvrir() as cx:
        ajouter(cx)
    c = client()
    avant = c.get("/api/offres?liste=toutes").json()[0]["score"]
    assert avant["cible"] == "Data Engineer"
    r = c.put("/api/profil", json={"annees_experience": 3, "competences": {"React": "site en production"}, "cibles": ["Full Stack"]})
    assert r.status_code == 200
    attendre()
    apres = c.get("/api/offres?liste=toutes").json()[0]["score"]
    assert apres["total"] < avant["total"] and apres["cible"] == "Full Stack"
    p = json.loads((dossier / "profil.json").read_text(encoding="utf-8"))
    assert p["annees_experience"] == 3 and p["cibles"]["Data Engineer"]["active"] is False and p["langues"]
    # Une seconde modification garde une copie de la première.
    c.put("/api/profil", json={"annees_experience": 4, "competences": {"React": "site en production"}, "cibles": ["QA"]})
    attendre()
    copies = list((dossier / "donnees" / "profils").iterdir())
    assert len(copies) == 1 and json.loads(copies[0].read_text(encoding="utf-8"))["annees_experience"] == 3


@pytest.mark.parametrize("k", [{"competences": {}}, {"cibles": []}, {"cibles": ["Pilote"]}, {"annees_experience": -1},
                               {"competences": {"Potion": "potions en production"}}, {"competences": {"React": ""}}])
def test_profil_refuse(dossier, k):
    corps = {"annees_experience": 2, "competences": {"React": "site en production"}, "cibles": ["QA"], **k}
    assert client().put("/api/profil", json=corps).status_code == 422
    assert not (dossier / "profil.json").exists() and not api.verrou.locked()
