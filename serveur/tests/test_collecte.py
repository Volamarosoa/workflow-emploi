from emploi import collecte

from outils import offre


def test_source_en_panne(cx):
    def panne():
        raise ConnectionError("hors ligne")
    b = collecte.collecter(cx, {"A": panne, "B": lambda: [offre()]})
    assert b["A"]["erreur"] and b["B"]["recues"] == 1 and cx.execute("SELECT count(*) FROM score").fetchone()[0] == 1
