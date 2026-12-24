"""python -m emploi collecter | noter | servir [--telephone] | cle [--supprimer] | gmail <fichier.json> [--supprimer]"""
import sys
from contextlib import closing

from . import acces, base, collecte

commande = sys.argv[1] if len(sys.argv) > 1 else "servir"
if commande == "collecter":
    with closing(base.ouvrir()) as cx:
        for nom, b in collecte.collecter(cx).items():
            print(f"{nom} : {b['recues']} offres" + (f", ERREUR {b['erreur']}" if b["erreur"] else ""))
elif commande == "noter":
    with closing(base.ouvrir()) as cx:
        print(collecte.renoter(cx), "offres notées")
elif commande == "servir":
    import threading
    import uvicorn
    # Longue à charger la première fois : mieux vaut maintenant que pendant la première demande.
    threading.Thread(target=__import__, args=("anthropic",), daemon=True).start()
    # Le PC seul par défaut. Avec --telephone, les appareils du même réseau doivent donner le code.
    telephone = "--telephone" in sys.argv
    if telephone:
        print(f"\n  Adresse à saisir dans l'application : {acces.adresse_locale()}:8010\n  Code : {acces.code_acces()}\n", flush=True)
    uvicorn.run("emploi.api:app", host="0.0.0.0" if telephone else "127.0.0.1", port=8010)
elif commande in ("cle", "gmail") and "--supprimer" in sys.argv:
    from . import coffre
    coffre.supprimer("claude" if commande == "cle" else "gmail")
    print("Accès supprimé de ce PC.")
elif commande == "cle":
    from getpass import getpass
    from . import coffre
    cle = getpass("Colle ta clé API Claude (elle ne s'affiche pas), puis Entrée : ").strip()
    if not cle.startswith("sk-ant-"):
        sys.exit("Une clé Claude commence par sk-ant-. Rien n'a été enregistré.")
    coffre.ecrire("claude", {"cle": cle})
    print("Clé enregistrée dans le Gestionnaire d'identification de Windows.")
elif commande == "gmail" and len(sys.argv) > 2:
    from . import gmail
    try:
        print("Gmail connecté :", gmail.connecter(sys.argv[2]))
    except (gmail.EnvoiRefuse, OSError, ValueError) as e:
        sys.exit(str(e))
else:
    sys.exit(__doc__)
