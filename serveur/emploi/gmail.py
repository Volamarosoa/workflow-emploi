"""Gmail : envoi des candidatures et, seulement si tu l'as demandé, lecture des alertes d'offres."""
import base64
import re
from email.message import EmailMessage

from . import coffre

ENVOI = "https://www.googleapis.com/auth/gmail.send"
LECTURE = "https://www.googleapis.com/auth/gmail.readonly"
API = "https://gmail.googleapis.com/gmail/v1/users/me/messages"
# L'adresse sert à montrer, avant l'envoi, de quel compte partira le mail.
AUTORISATIONS = ["openid", "https://www.googleapis.com/auth/userinfo.email", ENVOI]
ADRESSE = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}")


class EnvoiRefuse(Exception):
    """Le mail n'est pas parti."""


class EnvoiIncertain(Exception):
    """Gmail n'a pas répondu : le mail est peut-être parti."""


def adresse_valide(a: str) -> bool:
    return bool(ADRESSE.fullmatch(a))


def adresses(texte: str) -> list[str]:
    return list(dict.fromkeys(ADRESSE.findall(texte)))


def compte() -> str | None:
    acces = coffre.lire("gmail")
    return acces["email"] if acces else None


def lecture_permise() -> bool:
    acces = coffre.lire("gmail")
    return bool(acces and acces.get("lecture"))


def connecter(fichier: str, lecture: bool = False) -> str:
    """Ouvre la page Google dans le navigateur du PC, puis garde l'autorisation."""
    from google_auth_oauthlib.flow import InstalledAppFlow
    flux = InstalledAppFlow.from_client_secrets_file(fichier, AUTORISATIONS + [LECTURE] * lecture)
    acces = flux.run_local_server(port=0, prompt="consent", authorization_prompt_message="Donne ton accord dans la page Google qui s'ouvre.",
                                  success_message="C'est fait. Tu peux fermer cet onglet.")
    accordees = acces.granted_scopes or acces.scopes
    if lecture and LECTURE not in accordees:
        raise EnvoiRefuse("La lecture des alertes n'a pas été autorisée : coche cette case dans la page Google, puis recommence.")
    if ENVOI not in accordees:
        raise EnvoiRefuse("L'envoi de mails n'a pas été autorisé : coche cette case dans la page Google, puis recommence.")
    email = flux.authorized_session().get("https://openidconnect.googleapis.com/v1/userinfo", timeout=30).json()["email"]
    coffre.ecrire("gmail", {"email": email, "client_id": acces.client_id, "client_secret": acces.client_secret,
                            "refresh_token": acces.refresh_token, "lecture": lecture})
    return email


def _session():
    from google.auth.transport.requests import AuthorizedSession
    from google.oauth2.credentials import Credentials
    a = coffre.lire("gmail")
    if not a:
        raise EnvoiRefuse("Gmail n'est pas connecté sur ton PC.")
    return AuthorizedSession(Credentials(None, refresh_token=a["refresh_token"], client_id=a["client_id"],
                                         client_secret=a["client_secret"], token_uri="https://oauth2.googleapis.com/token"),
                             max_refresh_attempts=0)


def _session_prete():
    """L'accès est renouvelé avant toute demande : une panne à ce moment-là ne laisse aucun doute."""
    from google.auth.exceptions import RefreshError, TransportError
    from google.auth.transport.requests import Request
    s = _session()
    try:
        s.credentials.refresh(Request())
    except RefreshError:
        raise EnvoiRefuse("L'autorisation Gmail a expiré. Reconnecte Gmail sur le PC : python -m emploi gmail")
    except TransportError:
        raise EnvoiRefuse("Ton PC n'arrive pas à joindre Google. Rien n'a été envoyé.")
    return s


def lire(requete: str, maximum: int = 60) -> list[bytes]:
    """Mails entiers qui répondent à la recherche, du plus récent au plus ancien."""
    s = _session_prete()
    r = s.get(API, params={"q": requete, "maxResults": maximum}, timeout=30)
    r.raise_for_status()
    mails = []
    for m in r.json().get("messages", []):
        d = s.get(f"{API}/{m['id']}", params={"format": "raw"}, timeout=30)
        d.raise_for_status()
        brut = d.json()["raw"]
        mails.append(base64.urlsafe_b64decode(brut + "=" * (-len(brut) % 4)))
    return mails


def message(destinataire: str, objet: str, texte: str, pieces: list[tuple[str, bytes]]) -> EmailMessage:
    m = EmailMessage()
    m["To"], m["Subject"] = destinataire, objet
    m.set_content(texte)
    for nom, contenu in pieces:
        m.add_attachment(contenu, maintype="application", subtype="pdf", filename=nom)
    return m


def envoyer(m: EmailMessage) -> None:
    import requests
    from google.auth.exceptions import TransportError
    s = _session_prete()
    try:
        r = s.post(f"{API}/send", timeout=90,
                   json={"raw": base64.urlsafe_b64encode(m.as_bytes()).decode()})
    except (requests.RequestException, TransportError):
        raise EnvoiIncertain
    if r.status_code >= 500:
        raise EnvoiIncertain
    if r.status_code != 200:
        try:
            detail = r.json()["error"]["message"]
        except (ValueError, KeyError, TypeError):
            detail = "sans explication"
        raise EnvoiRefuse(f"Gmail a refusé l'envoi ({r.status_code}) : {detail[:200]}")
