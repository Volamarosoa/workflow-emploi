from datetime import timedelta

from fastapi.testclient import TestClient

from emploi import api, base, collecte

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


def test_api(tmp_path, monkeypatch):
    ouvrir = base.ouvrir
    monkeypatch.setattr(base, "ouvrir", lambda: ouvrir(tmp_path / "t.db"))
    c = TestClient(api.app)
    r = c.post("/api/offres", json={"titre": "Data Engineer", "entreprise": "Acme", "url": "https://exemple.test",
                                    "texte": "<script>alert(1)</script>" + offre()["description"]})
    assert r.status_code == 200
    assert "alert" not in c.get("/api/offres?liste=toutes").json()[0]["description"]
    assert c.post(f"/api/offres/{r.json()['id']}/retour", json={"pertinente": True}).json()["haut_pertinentes"] == 1
    assert c.post("/api/offres/999/retour", json={"pertinente": True}).status_code == 404
    assert c.post("/api/offres", json={"titre": "X", "entreprise": "", "url": "javascript:alert(1)", "texte": ""}).status_code == 422
    assert c.get("/api/etat", headers={"Host": "pirate.test"}).status_code == 400
    assert c.get("/api/etat").json()["compteurs"] == {"expirent": 0, "a_verifier": 1, "a_noter": 0}
    assert c.get("/").status_code == 200
    assert c.get("/polices/DMSans_400Regular.ttf").status_code == 200


def test_retour_conserve_apres_collecte(cx):
    i = ajouter(cx)
    cx.execute("INSERT INTO retour VALUES (?, 1, '')", (i,))
    ajouter(cx)
    assert api.lister(cx, "toutes")[0]["pertinente"] is True
