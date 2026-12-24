# Application mobile

Expo SDK 58, TypeScript, SQLite. L'application fonctionne seule : le téléphone interroge les sites d'offres, calcule les
scores et garde le profil, les notes et les candidatures. Le PC et le [serveur](../serveur/README.md) ne sont pas nécessaires.

## Installer sur Android

1. GitHub fabrique l'APK à chaque changement de `version` dans `app.json` : onglet Actions du dépôt, « APK Android », fichier
   `workflow-emploi-apk`. Aucun compte Expo n'est nécessaire.
2. Mettre l'APK sur le téléphone, par exemple avec Google Drive, puis l'ouvrir. Android demande d'autoriser l'installation
   depuis cette application.
3. Au premier démarrage, choisir le fichier `mes-donnees-emploi.json`, ou commencer avec le profil d'exemple.

Un nouvel APK s'installe par-dessus l'ancien et garde les données.

## Les données

`mes-donnees-emploi.json` contient le profil, les CV, les offres, les notes et les candidatures. Il est privé : ni le dépôt
ni l'APK ne le contiennent. Deux façons de le créer :

- depuis l'application : Mon profil, « Sauvegarder mes données » ;
- depuis le PC, dans `serveur/` : `.venv\Scripts\python -m emploi sauvegarde`.

Tout est gardé sur le téléphone seulement : désinstaller l'application efface les données. Faire une sauvegarde de temps en temps.

## Ce que fait le téléphone

- **Recherche** : Himalayas, Jobicy, Remotive et Remote OK, à l'ouverture si la dernière recherche a plus de 12 heures.
  LinkedIn, Indeed, Asako et France Travail n'autorisent pas la recherche automatique : utiliser « Partager » ou « Ajouter ».
- **Notifications**, à activer dans Mon profil : relances et échéances à 9 h ; nouvelles offres à 75 ou plus, cherchées
  environ deux fois par jour, au moment choisi par Android.
- **Chat et rédaction** : avec une clé de la [console Claude](https://platform.claude.com/keys/api-keys), l'application parle
  directement à l'API Claude. La clé est chiffrée par le téléphone, hors de la base et des sauvegardes. L'application
  s'arrête à 5 $ par mois (`PLAFOND` dans `src/local/claude.ts`). Les abonnements Max, Ultra et Team
  [incluent des crédits API](https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers) ; Pro non.
- **Sans clé** : l'application prépare la demande, à coller dans l'application Claude, puis lit la réponse collée.
- Dans les deux cas, la demande contient l'annonce, les compétences et le CV, sans mail ni téléphone.
- **Envoi** : le mail s'ouvre dans l'application mail du téléphone avec le CV et la lettre en PDF. C'est toi qui l'envoies.

## Commandes

| Commande | Effet |
|---|---|
| `npm run web` | Aperçu dans le navigateur : http://localhost:8082, dans un seul onglet à la fois. Himalayas y refuse les navigateurs |
| `npm test` | Tests du moteur, des listes, des partages et des rappels |
| `npm run typecheck` | Vérification TypeScript |

## Organisation

- `src/local/` : le moteur, sans écran. `sources.ts` : sites. `score.ts`, `competences.ts`, `texte.ts` : notation.
  `claude.ts` : appel à l'API et plafond. `moteur.ts` : base, listes, profil, sauvegarde. `candidature.ts`, `redaction.ts` : textes et suivi.
- `src/app/` : écrans (Expo Router). `(tabs)` contient le menu du bas.
- `src/donnees.tsx` : état partagé. `src/base.ts` : ouverture de SQLite.
- `src/cle.ts` : clé Claude chiffrée. `src/claude.ts` : lien entre les écrans et Claude.
- `src/fichiers.ts` : PDF, mail et partage. `src/notifications.ts` : rappels. Les fichiers `.web.ts` servent à l'aperçu.
- `src/app/+native-intent.ts` : réception d'un partage.
