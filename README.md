# Workflow Emploi

Application personnelle de recherche d'emploi, en français : elle rassemble des offres de plusieurs plateformes et de tes alertes mail,
les note selon un profil, explique les atouts et les manques, puis aide à préparer, envoyer et suivre la candidature.

| Partie | État | Technologies |
|---|---|---|
| [`serveur/`](serveur/README.md) : collecte, score, candidatures, API, page de contrôle | Fonctionne ; Claude et Gmail testés sans vrai compte | Python, FastAPI, SQLite, API Claude, API Gmail |
| [`mobile/`](mobile/README.md) : offres, profil, mail et lettre, chat, envoi, suivi, partage, notifications | Testée dans le navigateur, pas encore sur un téléphone | Expo, React Native, TypeScript, SQLite |

Le détail des choix et des étapes est dans [SPEC.md](SPEC.md).

## Données personnelles

Le profil (`serveur/profil.json`) et la base d'offres (`serveur/donnees/`) restent sur le PC et ne sont jamais publiés.
Le dépôt contient seulement un profil fictif, `serveur/profil.exemple.json`.

## Branches

- `feat` : développement, un commit par fonctionnalité ;
- `dev` : fonctionnalités terminées et testées ;
- `main` : version stable.
