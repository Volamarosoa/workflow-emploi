# Serveur : collecte, score et API

L'application mobile fonctionne sans ce serveur depuis le 24 décembre 2026. Il reste utile pour exporter ses données, régler
le score sur le PC et reprendre plus tard l'envoi par Gmail, la lecture des alertes ou le ML. Ses données et celles du
téléphone ne se synchronisent plus. Une règle de score modifiée ici doit l'être aussi dans `mobile/src/local/`.

Depuis ce dossier, dans PowerShell :

```powershell
.venv\Scripts\python -m emploi servir      # page de contrôle : http://localhost:8010
.venv\Scripts\python -m emploi collecter   # récupère les offres (un peu plus d'une minute)
.venv\Scripts\python -m emploi noter       # recalcule les scores après une modification de profil.json
.venv\Scripts\python -m emploi cle        # enregistre ta clé Claude (saisie masquée)
.venv\Scripts\python -m emploi gmail client.json   # connecte Gmail (ajouter --alertes pour lire les alertes)
.venv\Scripts\python -m emploi alertes    # montre les offres comprises dans les alertes, sans rien enregistrer
.venv\Scripts\python -m emploi sauvegarde  # crée le fichier à importer dans l'application
.venv\Scripts\python -m pytest -q          # tests
```

- `profil.json` : ton profil et les preuves de chaque compétence, hors du dépôt. Sans lui, `profil.exemple.json` est utilisé.
- `donnees/emploi.db` : la base SQLite. Pour la sauvegarder, copier ce fichier quand le serveur est arrêté.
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
2. Configurer l'écran de consentement. Pour un usage personnel, Google propose le [mode « Personal »](https://support.google.com/cloud/answer/13464323) :
   réservé à ton compte et sans vérification, mais définitif pour ce projet. Un projet en mode « Testing » oblige à
   reconnecter Gmail tous les 7 jours.
3. Créer un identifiant OAuth de type « Application de bureau » et télécharger son fichier JSON.
4. Lancer `python -m emploi gmail chemin\vers\le\fichier.json`, puis accepter dans la page Google.

Sans l'option `--alertes`, l'autorisation permet d'envoyer, pas de lire la boîte. La clé et l'accès Gmail sont gardés par le Gestionnaire
d'identification de Windows, jamais dans un fichier ; `python -m emploi cle --supprimer` et
`python -m emploi gmail --supprimer` les effacent.

**Garde-fous.** Un mail ne part que depuis l'écran d'envoi, avec la version affichée. Une candidature envoyée ne peut pas
partir une seconde fois. Si Gmail ne répond pas, l'application demande de vérifier les messages envoyés. Les chiffres et les
compétences absents du CV joint, du profil et de l'annonce sont signalés, comme les phrases sans preuve lors de la relecture.

La lettre en PDF se consulte sur le PC : `http://localhost:8010/api/candidatures/NUMERO/lettre.pdf`.

## Alertes mail

LinkedIn et Indeed interdisent la collecte automatique, et l'API de France Travail exclut la recherche d'emploi
personnelle. Leurs offres passent donc par les alertes que tu crées toi-même sur ces sites, envoyées à ton adresse Gmail.

1. Créer les alertes sur chaque site, en choisissant l'envoi par mail.
2. Connecter Gmail avec la lecture : `python -m emploi gmail client.json --alertes`.
3. Contrôler avec `python -m emploi alertes`.

Google n'a pas d'autorisation limitée à certains expéditeurs : celle-ci permet techniquement de lire toute la boîte.
L'application, elle, ne demande que les mails des adresses d'alerte de LinkedIn, d'Indeed et de France Travail, sur
8 jours. Elle n'ouvre aucun lien et ne garde que le poste, l'entreprise, le lieu et l'adresse de l'annonce.

Le mail ne contient pas l'annonce : l'offre arrive dans « À vérifier », sans score, jusqu'à ce que tu colles son texte.
Sans cela, elle disparaît après 3 semaines.

Tant que le serveur tourne, il cherche de nouvelles offres deux fois par jour.
