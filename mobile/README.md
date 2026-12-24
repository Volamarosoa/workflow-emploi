# Application mobile (offres, profil, candidatures et suivi)

Expo SDK 58, TypeScript, SQLite. Les offres viennent du [serveur](../serveur/README.md) installé sur le PC ;
le téléphone en garde une copie et reste utilisable sans réseau.

## Sur le téléphone (Android)

1. Installer **Expo Go** depuis le Play Store, et mettre le téléphone sur le même Wi-Fi que le PC.
2. Dans `serveur/` : `.venv\Scripts\python -m emploi servir --telephone`. L'adresse et le code s'affichent.
3. Dans `mobile/` : `npm install` la première fois, puis `npm start`. Scanner le QR code avec Expo Go.
4. Saisir le code dans l'application.

Si le téléphone ne trouve pas le PC, vérifier que Windows considère le Wi-Fi comme un réseau privé et que le pare-feu
autorise Python et Node sur ce type de réseau. Ne pas utiliser `--telephone` sur un Wi-Fi public : les échanges ne sont pas chiffrés.

## Commandes

| Commande | Effet |
|---|---|
| `npm start` | Serveur de développement, QR code |
| `npm run web` | Aperçu dans le navigateur du PC : http://localhost:8082, dans un seul onglet à la fois |
| `npm test` | Tests des listes, des filtres, des dates et des adresses |
| `npm run typecheck` | Vérification TypeScript |

## Organisation

- `src/app/` : écrans (Expo Router). `(tabs)` contient le menu du bas.
- `src/app/candidature/` : textes, chat et suivi d'une candidature. `src/app/envoi/` : dernier contrôle avant l'envoi.
- `src/donnees.tsx` : état partagé et synchronisation. `src/base.ts` : SQLite. `src/api.ts` : appels au PC.
- `src/format.ts` : dates, listes et filtres, sans dépendance à l'écran.
- `src/theme.ts` : couleurs et polices.
