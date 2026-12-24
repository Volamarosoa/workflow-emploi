# Serveur (étape 1 : collecte et score)

Depuis ce dossier, dans PowerShell :

```powershell
.venv\Scripts\python -m emploi servir      # page de contrôle : http://localhost:8010
.venv\Scripts\python -m emploi collecter   # récupère les offres (un peu plus d'une minute)
.venv\Scripts\python -m emploi noter       # recalcule les scores après une modification de profil.json
.venv\Scripts\python -m pytest -q          # tests
```

- `profil.json` : ton profil et les preuves de chaque compétence, hors du dépôt. Sans lui, `profil.exemple.json` est utilisé.
- `donnees/emploi.db` : la base SQLite. Pour la sauvegarder, copier ce fichier quand le serveur est arrêté.
- Installation sur un autre PC : `python -m venv .venv`, puis `.venv\Scripts\pip install -r requirements.txt`.

Sources automatiques : Himalayas, Jobicy, Remotive, Remote OK. Ne pas lancer plus de 4 collectes par jour
(limite conseillée par Remotive). Asako et LinkedIn interdisent les robots : utiliser l'ajout manuel.
