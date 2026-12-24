import pytest

from emploi import base


@pytest.fixture
def cx():
    return base.ouvrir(":memory:")
