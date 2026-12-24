"""python -m emploi collecter | noter | servir [--telephone]"""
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
    import uvicorn
    # Le PC seul par défaut. Avec --telephone, les appareils du même réseau doivent donner le code.
    telephone = "--telephone" in sys.argv
    if telephone:
        print(f"\n  Adresse à saisir dans l'application : {acces.adresse_locale()}:8010\n  Code : {acces.code_acces()}\n", flush=True)
    uvicorn.run("emploi.api:app", host="0.0.0.0" if telephone else "127.0.0.1", port=8010)
else:
    sys.exit(__doc__)
