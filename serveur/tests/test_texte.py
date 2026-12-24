import pytest

from emploi import texte


@pytest.mark.parametrize("t, attendu", [
    ("Date limite : 15 janvier 2027", "2027-01-15"), ("Date limite de candidature : 05/01/2027", "2027-01-05"),
    ("Please apply by January 9th, 2027.", "2027-01-09"), ("Application deadline: 2027-02-01", "2027-02-01"),
    ("Date limite : bientôt", None), ("Fondée le 3 mars 2020", None), ("Apply by email", None)])
def test_date_limite(t, attendu):
    d = texte.date_limite(t)
    assert (d.date().isoformat() if d else None) == attendu


def test_caracteres_abimes():
    assert texte.html_vers_texte("Weâ\x80\x99re \ufeffhiring") == "We\u2019re hiring"
    assert texte.html_vers_texte("Développeur · été") == "Développeur · été"
