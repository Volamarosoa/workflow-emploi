from emploi import score
from emploi.competences import reperer

from outils import offre

PROFIL = score.charger_profil(score.EXEMPLE)


def test_score_explique():
    s = score.noter(offre(), PROFIL)
    assert s["cible"] == "Data Engineer" and s["total"] >= 80
    assert {"dbt", "Spark"} <= {a["competence"] for a in s["atouts"]}
    manques = {m["competence"]: m for m in s["manques"]}
    assert manques["BigQuery"]["proche"] == "StarRocks" and not manques["BigQuery"]["demande"]
    assert manques["Terraform"]["proche"] is None


def test_atouts_seulement_du_profil():
    for a in score.noter(offre(description=offre()["description"] + "\nKafka, Snowflake, Rust"), PROFIL)["atouts"]:
        assert a["preuve"] == PROFIL["competences"][a["competence"]]


def test_plafonds():
    assert score.noter(offre(titre="Senior Data Engineer"), PROFIL)["total"] <= 70
    assert score.noter(offre(titre="Principal Data Engineer"), PROFIL)["total"] <= 55
    s = score.noter(offre(description=offre()["description"] + "\n8+ years of experience required"), PROFIL)
    assert s["total"] <= 55 and "8 ans d'expérience demandés" in s["alertes"]


def test_autre_metier_et_restriction():
    assert score.noter(offre(titre="Account Executive", description="You will sell our product to customers in the region and grow revenue with the team."), PROFIL)["total"] < 45
    s = score.noter(offre(description=offre()["description"] + "\nYou must be based in the United States."), PROFIL)
    assert s["detail"]["lieu"] == 3


def test_mots_voisins():
    assert reperer("JavaScript") == {"JavaScript"}
    assert "SQL" not in reperer("NoSQL") and "Go" not in reperer("go to market")
    assert "React" not in reperer("React Native") and "C# / .NET" in reperer("C#, ASP.NET")
