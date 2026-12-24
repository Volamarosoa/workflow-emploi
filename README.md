# Workflow Emploi

Application personnelle de recherche d'emploi, en français : elle rassemble des offres de plusieurs plateformes,
les note selon un profil, explique les atouts et les manques, puis aidera à préparer la candidature.

| Partie | État | Technologies |
|---|---|---|
| [`serveur/`](serveur/README.md) : collecte, score, API, page de contrôle | Fonctionne | Python, FastAPI, SQLite |
| [`mobile/`](mobile/README.md) : profil, listes, fiche d'offre, copie hors connexion | Testée dans le navigateur, pas encore sur un téléphone | Expo, React Native, TypeScript, SQLite |
| Mail, lettre et chat | À venir | API Claude |

Le détail des choix et des étapes est dans [SPEC.md](SPEC.md).

## Données personnelles

Le profil (`serveur/profil.json`) et la base d'offres (`serveur/donnees/`) restent sur le PC et ne sont jamais publiés.
Le dépôt contient seulement un profil fictif, `serveur/profil.exemple.json`.

## Branches

- `feat` : développement, un commit par fonctionnalité ;
- `dev` : fonctionnalités terminées et testées ;
- `main` : version stable.
