from emploi import base

from outils import offre


def test_meme_offre_sur_deux_sources(cx):
    a = base.enregistrer(cx, offre(eligible="inconnu", publiee_le=None))
    b = base.enregistrer(cx, offre(source="Autre", titre="Data Engineer | Remote - Contract", url="https://exemple.test/2"))
    assert a == b
    o = cx.execute("SELECT * FROM offre").fetchone()
    assert o["eligible"] == "oui" and o["publiee_le"]
    assert cx.execute("SELECT count(*) FROM offre_source").fetchone()[0] == 2
