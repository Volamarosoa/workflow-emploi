import pytest

from emploi import base, coffre


@pytest.fixture
def cx():
    return base.ouvrir(":memory:")


@pytest.fixture(autouse=True)
def coffre_jetable(monkeypatch):
    """Aucun test ne lit ni ne modifie la vraie clé Claude ou le vrai accès Gmail."""
    contenu = {}
    monkeypatch.setattr(coffre, "lire", contenu.get)
    monkeypatch.setattr(coffre, "ecrire", contenu.__setitem__)
    monkeypatch.setattr(coffre, "supprimer", lambda nom: contenu.pop(nom, None))
    for v in ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"):
        monkeypatch.delenv(v, raising=False)
    return contenu
