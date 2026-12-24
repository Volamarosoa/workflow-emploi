"""Envoi par Gmail. L'autorisation permet d'envoyer, pas de lire la boîte."""
import base64
import re
from email.message import EmailMessage

from . import coffre

ENVOI = "https://www.googleapis.com/auth/gmail.send"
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


def connecter(fichier: str) -> str:
    """Ouvre la page Google dans le navigateur du PC, puis garde l'autorisation."""
    from google_auth_oauthlib.flow import InstalledAppFlow
    flux = InstalledAppFlow.from_client_secrets_file(fichier, AUTORISATIONS)
    acces = flux.run_local_server(port=0, prompt="consent", authorization_prompt_message="Autorise l'envoi dans la page Google qui s'ouvre.",
                                  success_message="C'est fait. Tu peux fermer cet onglet.")
    if ENVOI not in (acces.granted_scopes or acces.scopes):
        raise EnvoiRefuse("L'envoi de mails n'a pas été autorisé : coche cette case dans la page Google, puis recommence.")
    email = flux.authorized_session().get("https://openidconnect.googleapis.com/v1/userinfo", timeout=30).json()["email"]
    coffre.ecrire("gmail", {"email": email, "client_id": acces.client_id, "client_secret": acces.client_secret,
                            "refresh_token": acces.refresh_token})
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


def message(destinataire: str, objet: str, texte: str, pieces: list[tuple[str, bytes]]) -> EmailMessage:
    m = EmailMessage()
    m["To"], m["Subject"] = destinataire, objet
    m.set_content(texte)
    for nom, contenu in pieces:
        m.add_attachment(contenu, maintype="application", subtype="pdf", filename=nom)
    return m


def envoyer(m: EmailMessage) -> None:
    import requests
    from google.auth.exceptions import RefreshError, TransportError
    from google.auth.transport.requests import Request
    s = _session()
    # L'accès est renouvelé avant l'envoi : une panne à ce moment-là ne laisse aucun doute.
    try:
        s.credentials.refresh(Request())
    except RefreshError:
        raise EnvoiRefuse("L'autorisation Gmail a expiré. Reconnecte Gmail sur le PC : python -m emploi gmail")
    except TransportError:
        raise EnvoiRefuse("Ton PC n'arrive pas à joindre Google. Le mail n'est pas parti.")
    try:
        r = s.post("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", timeout=90,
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
