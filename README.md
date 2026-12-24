# Workflow Emploi

Application personnelle de recherche d'emploi, en français : elle rassemble des offres de plusieurs plateformes,
les note selon un profil, explique les atouts et les manques, puis aide à préparer, envoyer et suivre la candidature.

| Partie | État | Technologies |
|---|---|---|
| [`serveur/`](serveur/README.md) : export des données, réglage du score, Gmail et alertes | Facultatif ; Claude et Gmail testés sans vrai compte | Python, FastAPI, SQLite, API Claude, API Gmail |
| [`mobile/`](mobile/README.md) : l'application complète, sans serveur | Testée dans le navigateur, pas encore sur un téléphone | Expo, React Native, TypeScript, SQLite |

Le détail des choix et des étapes est dans [SPEC.md](SPEC.md).

## Données personnelles

Le profil, les CV et les candidatures restent sur le téléphone et sur le PC : ils ne sont ni dans le dépôt, ni dans l'APK.
Le dépôt contient seulement un profil fictif, `profil.exemple.json`.

## Branches

- `feat` : développement, un commit par fonctionnalité ;
- `dev` : fonctionnalités terminées et testées ;
- `main` : version stable.
