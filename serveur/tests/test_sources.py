import pytest

from emploi import sources


@pytest.mark.parametrize("lieux, attendu", [
    (["Worldwide"], "oui"), (["USA", "Madagascar"], "oui"), (["EMEA"], "oui"), (["Africa"], "oui"),
    (["US Only"], "non"), (["South Africa"], "non"), (["France"], "non"), ([], "inconnu"), (["Remote"], "inconnu")])
def test_eligibilite(lieux, attendu):
    assert sources.eligibilite(lieux) == attendu
