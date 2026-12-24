"""python -m emploi collecter | noter | servir"""
import sys
from contextlib import closing

from . import base, collecte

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
    uvicorn.run("emploi.api:app", host="127.0.0.1", port=8010)
else:
    sys.exit(__doc__)
