import base64
from datetime import timedelta
from types import SimpleNamespace as N

import pytest

from emploi import alertes, api, base, collecte, gmail, sources

from outils import mail, offre
from test_api import attendre, client, dossier  # noqa: F401

LINKEDIN = "Alertes LinkedIn <jobalerts-noreply@linkedin.com>"
# Présentation relevée dans de vrais mails LinkedIn ; postes et entreprises inventés.
TEXTE = """Your job alert for data engineer in Madagascar
2 new jobs match your preferences.
 
Data Engineer (45k€)
Acme
Antananarivo, Madagascar

This company is actively hiring
View job: https://www.linkedin.com/comm/jobs/view/4335042741/?trackingId=abc%3D%3D&refId=moi&midToken=secret

---------------------------------------------------------

Analytics Engineer
Beta SARL
Paris, France
11 school alumni
View job: https://www.linkedin.com/comm/jobs/view/4335042742/?trackingId=abc

---------------------------------------------------------

See all jobs on LinkedIn: https://www.linkedin.com/comm/jobs/search?keywords=data
"""


def test_linkedin_texte():
    offres, rate = alertes.lire_mail(mail(LINKEDIN, "2 new jobs", TEXTE))
    assert not rate
    assert [(o["titre"], o["entreprise"], o["lieu"], o["eligible"]) for o in offres] == [
        ("Data Engineer (45k€)", "Acme", "Antananarivo, Madagascar", "oui"),
        ("Analytics Engineer", "Beta SARL", "Paris, France", "inconnu")]
    # Rien de ce qui identifie le destinataire ne reste dans le lien.
    assert offres[0]["url"] == "https://www.linkedin.com/jobs/view/4335042741/"


def test_linkedin_html_seul():
    html = """<style>.x{color:red}</style><table><tr><td><a href="https://www.linkedin.com/comm/jobs/view/4335042741/?t=1"><img src="logo"></a></td>
      <td><a href="https://www.linkedin.com/comm/jobs/view/4335042741/?t=2">Data&nbsp;Engineer</a><p>Acme · Antananarivo, Madagascar (Remote)</p>
      <p>Actively recruiting</p></td></tr>
      <tr><td><a href="https://www.linkedin.com/comm/jobs/view/4335042742/">QA Engineer</a><p>Beta - Test · Paris</p></td></tr></table>
      <a href="https://www.linkedin.com/comm/jobs/search">See all jobs</a>"""
    offres, _ = alertes.lire_mail(mail(LINKEDIN, html=html))
    assert [(o["titre"], o["entreprise"], o["lieu"]) for o in offres] == [
        ("Data Engineer", "Acme", "Antananarivo, Madagascar (Remote)"), ("QA Engineer", "Beta", "Test · Paris")]


def test_indeed_liste():
    html = """<div><a href="https://fr.indeed.com/rc/clk/dl?jk=a1b2c3d4e5f60001&from=ja&alid=moi">Data Engineer H/F</a></div>
      <div>Acme - Lyon (69)</div><div>40 000 € par an</div><div>Nous cherchons…</div>
      <div><a href="https://fr.indeed.com/pagead/clk/dl?jk=a1b2c3d4e5f60002">Développeur React</a></div><div>Beta</div><div>Télétravail</div>"""
    offres, _ = alertes.lire_mail(mail("Indeed <donotreply@jobalert.indeed.com>", html=html))
    assert [(o["titre"], o["entreprise"], o["lieu"], o["url"][-19:]) for o in offres] == [
        ("Data Engineer H/F", "Acme", "Lyon (69)", "jk=a1b2c3d4e5f60001"), ("Développeur React", "Beta", "Télétravail", "jk=a1b2c3d4e5f60002")]


def test_indeed_une_seule_offre():
    html = '<a href="https://cts.indeed.com/v3/abc">&#8203; View job &#8203;</a><a href="https://cts.indeed.com/v3/fin">Unsubscribe</a>'
    offres, _ = alertes.lire_mail(mail("Indeed <alert@indeed.com>", "Data Engineer @ Acme", html=html))
    assert [(o["titre"], o["entreprise"], o["url"]) for o in offres] == [("Data Engineer", "Acme", "https://cts.indeed.com/v3/abc")]


def test_france_travail():
    html = '<p><a href="https://candidat.francetravail.fr/offres/recherche/detail/201ABCD?at=1">Ingénieur data</a></p><p>Acme</p><p>75 - Paris</p>'
    (o,), _ = alertes.lire_mail(mail("France Travail <ne-pas-repondre@francetravail.fr>", html=html))
    assert (o["titre"], o["entreprise"], o["lieu"]) == ("Ingénieur data", "Acme", "75 - Paris")


@pytest.mark.parametrize("de", ["x@linkedin.com.pirate.test", "jobalerts-noreply@linkedin.com <x@pirate.test>", "messages-noreply@linkedin.com", ""])
def test_autres_expediteurs_ignores(de):
    assert alertes.lire_mail(mail(de or "inconnu", "Data Engineer @ Acme", TEXTE)) == ([], False)


@pytest.mark.parametrize("url", ["https://linkedin.com.pirate.test/jobs/view/4335042741", "javascript:alert(1)//linkedin.com/jobs/view/4335042741",
                                 "https://pirate.test/?u=https://www.linkedin.com/jobs/view/4335042741", "https://[", "https://fr.indeed.com/viewjob?jk=<script>"])
def test_liens_refuses(url):
    assert alertes.lien_offre(url) is None


def test_mail_non_compris_est_signale(monkeypatch):
    brut = mail(LINKEDIN, html='<a href="https://www.linkedin.com/jobs/view/4335042741/">Voir</a>')
    assert alertes.lire_mail(brut) == ([], True)
    monkeypatch.setattr(gmail, "lire", lambda q: [brut])
    with pytest.raises(alertes.AlertesIllisibles):
        alertes.collecter()
    # Une partie des mails suffit : les offres reconnues sont gardées.
    monkeypatch.setattr(gmail, "lire", lambda q: [brut, mail(LINKEDIN, "", TEXTE)])
    assert len(alertes.collecter()) == 2


def test_lecture_seulement_si_permise(coffre_jetable, cx, monkeypatch):
    monkeypatch.setattr(sources, "SOURCES", {"A": lambda: []})
    demandes = []
    monkeypatch.setattr(gmail, "lire", lambda q: demandes.append(q) or [mail(LINKEDIN, "", TEXTE)])
    coffre_jetable["gmail"] = {"email": "moi@exemple.test"}  # Connecté pour l'envoi seulement.
    assert set(collecte.collecter(cx)) == {"A"} and not demandes
    coffre_jetable["gmail"]["lecture"] = True
    assert collecte.collecter(cx)["Alertes mail"] == {"recues": 2, "erreur": None}
    assert "messages-noreply" not in demandes[0]


def test_lire_gmail(monkeypatch):
    appels = []

    def get(url, params, timeout):
        appels.append((url, params))
        corps = {"raw": base64.urlsafe_b64encode("é?>".encode()).decode().rstrip("=")} if url.endswith("/m1") else {"messages": [{"id": "m1"}]}
        return N(raise_for_status=lambda: None, json=lambda: corps)

    monkeypatch.setattr(gmail, "_session", lambda: N(credentials=N(refresh=lambda r: None), get=get))
    assert gmail.lire("from:x") == ["é?>".encode()]
    assert appels[0][1]["q"] == "from:x" and appels[1][1] == {"format": "raw"}


def test_offre_recue_puis_completee(dossier, monkeypatch):  # noqa: F811
    recevoir = lambda: [o for o in alertes.lire_mail(mail(LINKEDIN, "", TEXTE))[0]]
    with base.ouvrir() as cx:
        collecte.collecter(cx, {"Alertes mail": recevoir})
    c = client()
    s = c.get("/api/synchro").json()
    o = next(x for x in s["offres"] if x["entreprise"] == "Acme")
    assert o["description"] == "" and o["publiee_le"] is None and o["liens"][0]["source"] == "LinkedIn"
    assert s["a_noter"] == []  # Rien à juger sans annonce.
    r = c.post("/api/offres", json={"offre_id": o["id"], "titre": "Data Engineer", "entreprise": "Acme Madagascar", "lieu": o["lieu"],
                                    "url": o["liens"][0]["url"], "texte": offre()["description"]})
    assert r.json()["id"] == o["id"] and r.json()["score"]["total"] > o["score"]["total"]
    # Le même mail relu demain ne crée pas de doublon et n'efface pas l'annonce.
    with base.ouvrir() as cx:
        collecte.collecter(cx, {"Alertes mail": recevoir})
    apres = c.get("/api/synchro").json()["offres"]
    assert len(apres) == 2 and next(x for x in apres if x["id"] == o["id"])["description"]
    assert c.post("/api/offres", json={"offre_id": 999, "titre": "Data", "entreprise": "A", "url": "https://a.test", "texte": "x" * 40}).status_code == 404


def test_offre_incomplete_disparait_apres_trois_semaines(cx):
    i = base.enregistrer(cx, offre(description="", eligible="inconnu", publiee_le=None, fin_annonce=None))
    collecte.renoter(cx)
    assert len(api.lister(cx, "a_verifier")) == 1
    cx.execute("UPDATE offre SET vue_le = ? WHERE id = ?", (base.iso(base.maintenant() - timedelta(days=22)), i))
    assert api.lister(cx, "toutes") == []


def test_deux_recherches_par_jour(cx):
    assert api.a_collecter(cx)
    ajouter = lambda h: cx.execute("INSERT INTO collecte VALUES ('A', ?, 0, NULL)", (base.iso(base.maintenant() - timedelta(hours=h)),))
    ajouter(13)
    assert api.a_collecter(cx)
    ajouter(2)
    assert not api.a_collecter(cx)
