# Serveur : collecte, score et API

Depuis ce dossier, dans PowerShell :

```powershell
.venv\Scripts\python -m emploi servir      # page de contrôle : http://localhost:8010
.venv\Scripts\python -m emploi servir --telephone   # ouvre l'accès au téléphone, avec un code
.venv\Scripts\python -m emploi collecter   # récupère les offres (un peu plus d'une minute)
.venv\Scripts\python -m emploi noter       # recalcule les scores après une modification de profil.json
.venv\Scripts\python -m emploi cle        # enregistre ta clé Claude (saisie masquée)
.venv\Scripts\python -m emploi gmail client.json   # connecte Gmail
.venv\Scripts\python -m pytest -q          # tests
```

- `profil.json` : ton profil et les preuves de chaque compétence, hors du dépôt. Sans lui, `profil.exemple.json` est utilisé.
- `donnees/emploi.db` : la base SQLite. Pour la sauvegarder, copier ce fichier quand le serveur est arrêté.
- `donnees/code.txt` : le code d'accès du téléphone. Supprimer ce fichier pour en changer.
- `donnees/profils/` : anciennes versions du profil, gardées à chaque modification depuis l'application.
- `profil.json` contient aussi `identite` (signature des mails et des lettres) et `dossier_cv` (dossier des CV, relatif à
  `serveur/`). Le CV joint est toujours le fichier de ce dossier : le remplacer suffit pour envoyer le nouveau.
- Installation sur un autre PC : `python -m venv .venv`, puis `.venv\Scripts\pip install -r requirements.txt`.

Sources automatiques : Himalayas, Jobicy, Remotive, Remote OK. Ne pas lancer plus de 4 collectes par jour
(limite conseillée par Remotive). Asako et LinkedIn interdisent les robots : utiliser l'ajout manuel.

## Candidatures

**Claude.** Avec une clé API ([console Claude](https://platform.claude.com)), l'application rédige, discute et relit. Le CV
(sans mail ni téléphone), les compétences et l'annonce sont envoyés à l'API Claude, payée à l'usage ; Claude Opus 5.6
impose une conservation de 30 jours chez Anthropic. L'application s'arrête à 5 $ par mois : changer ce plafond avec la
variable `EMPLOI_PLAFOND_DOLLARS`. Une connexion faite avec `ant auth login` fonctionne aussi, à la place de la clé.
Sans clé, l'application copie la demande à coller dans l'application Claude, puis relit la réponse collée.

**Gmail.** À faire une fois, avec le compte Google qui enverra les candidatures :

1. Dans la [console Google Cloud](https://console.cloud.google.com), créer un projet et activer l'API Gmail.
2. Configurer l'écran de consentement. Un projet en mode « Testing » oblige à reconnecter Gmail tous les 7 jours.
3. Créer un identifiant OAuth de type « Application de bureau » et télécharger son fichier JSON.
4. Lancer `python -m emploi gmail chemin\vers\le\fichier.json`, puis accepter dans la page Google.

L'autorisation demandée permet d'envoyer, pas de lire la boîte. La clé et l'accès Gmail sont gardés par le Gestionnaire
d'identification de Windows, jamais dans un fichier ; `python -m emploi cle --supprimer` et
`python -m emploi gmail --supprimer` les effacent.

**Garde-fous.** Un mail ne part que depuis l'écran d'envoi, avec la version affichée. Une candidature envoyée ne peut pas
partir une seconde fois. Si Gmail ne répond pas, l'application demande de vérifier les messages envoyés. Les chiffres et les
compétences absents du CV joint, du profil et de l'annonce sont signalés, comme les phrases sans preuve lors de la relecture.

La lettre en PDF se consulte sur le PC : `http://localhost:8010/api/candidatures/NUMERO/lettre.pdf`.
