# Workflow Emploi : spécification v0.4

Date : 24 décembre 2026. Statut : étape 1 codée, objectif atteint sur les 10 premières offres (12 notées sur 50) ; étape 2 codée, à essayer sur le téléphone ; étape 3 codée, à essayer avec une vraie clé Claude et un vrai compte Gmail ; étape 4 codée, à essayer avec de vraies alertes et sur le téléphone. L'import de CV dans l'application et la connexion Google sont reportés : ils demandent la clé API Claude et un projet Google. La proximité des missions utilise pour l'instant des mots-clés, pas encore le modèle d'embeddings.

**Changement du 24 décembre 2026 : l'application fonctionne sans PC.** Le téléphone cherche les offres, calcule les scores et garde toutes les données ; l'application s'installe avec un APK. Le chat et la rédaction appellent l'API Claude depuis le téléphone, avec une clé que tu saisis, ou passent par ton application Claude en copier-coller. Les mails partent de ton application mail. Restent sur le serveur, devenu facultatif : l'envoi direct par Gmail, la lecture des alertes mail et la relecture par l'API Claude. Ces points remplacent ce que disent les sections 6, 7, 8 et 11 pour la V1.

## 1. Objectif

Une application mobile en français qui :

1. comprend ton profil à partir de tes CV, de ton LinkedIn et de ton portfolio ;
2. rassemble les offres de plusieurs plateformes et retire les doublons ;
3. garde les offres qui te correspondent, publiées depuis 7 jours au plus ou proches de leur échéance ;
4. explique chaque correspondance : score, atouts, manques ;
5. prépare le mail et la lettre de motivation, que tu relis avant tout envoi ;
6. te laisse les améliorer en discutant avec Claude.

**Limite à accepter dès le départ.** Aucune application ne peut lister toutes les offres de toutes les plateformes. LinkedIn interdit la collecte automatisée, et d'autres sites restreignent l'accès à leur moteur de recherche. L'application vise la meilleure couverture possible par des voies autorisées, et affiche toujours quelles sources ont répondu.

## 2. Sources d'offres

J'ai interrogé les sources marquées « testé » le 24 décembre 2026.

| Source | Ce qu'elle couvre | Accès | Date de publication | Échéance | Version |
|---|---|---|---|---|---|
| Asako.mg | Madagascar | **Collecte automatique interdite par ses conditions d'utilisation.** Ajout manuel par toi, ou accord écrit d'Asako | Oui | Oui | V1, manuel |
| Himalayas | Télétravail mondial, filtre par pays (dont Madagascar) | Testé : API publique | Oui | Oui | V1 |
| Jobicy | Télétravail | Testé : API publique | Oui | Oui | V1 |
| Remotive, Remote OK | Télétravail | Testé : API publiques | Oui | Non | V1 |
| France Travail | France | **API interdite pour cet usage** : elle exclut la « recherche d'emploi personnelle » et le « tableau de bord privé ». Alertes mail ou partage | Selon le mail | Rarement | V1, par mail |
| Alertes LinkedIn, Indeed, etc. | Ce que tu configures dans ces sites | Lecture des mails d'alerte dans ton Gmail | Selon le mail | Rarement | V1 |
| Partage manuel | N'importe quelle offre | Bouton « Partager » du téléphone vers l'application | Selon l'offre | Selon l'offre | V1 |
| JSearch (Google for Jobs) | Agrège notamment LinkedIn, Indeed, Glassdoor | API tierce, environ 200 requêtes gratuites par mois, à confirmer | À vérifier | À vérifier | V2 |
| Sites carrières (Greenhouse, Lever, Ashby) | Entreprises que tu cibles | Greenhouse testé ; les autres à tester | Oui | Greenhouse : champ présent, souvent vide | V2 |
| Adzuna | France et autres pays | API avec clé, quotas à confirmer | À vérifier | À vérifier | V2 |
| PortalJob Madagascar | Madagascar | Non testé : certificat du site expiré | ? | ? | À revoir |

**LinkedIn et Indeed passent par tes alertes mail.** Tu crées une alerte dans chaque site, le mail arrive dans ta boîte, l'application en extrait les offres. C'est autorisé et cela ne met pas ton compte LinkedIn en danger.

Règles communes :

- lien vers l'annonce d'origine et nom de la source toujours visibles (exigé par plusieurs API) ;
- pas de republication des offres ailleurs ;
- lecture limitée et espacée, respect de `robots.txt`, conditions d'utilisation relues avant d'activer une source ;
- une source en panne n'arrête pas les autres.

## 3. Ce que le test montre sur ton profil

- **Le pays d'éligibilité est le filtre le plus important.** Pour « full stack developer », Himalayas annonce 3 115 résultats, mais 53 ouverts à Madagascar. Pour « QA engineer » : 1 401 contre 15.
- **La recherche par mots-clés est bruyante.** « data engineer » ramène aussi un consultant SAP et un stage en robotique. Un vrai score est indispensable.
- **Asako est une source majeure pour toi** : au moins 10 annonces data ou développement en ligne ce jour. La collecte automatique y est interdite, d'où l'ajout manuel et la demande d'accord.
- **L'échéance affichée est souvent automatique.** Sur Asako, toutes les annonces lues expirent exactement 30 jours après publication. L'application distinguera donc « date limite de candidature » (écrite dans le texte) et « fin de l'annonce » (date du site).

## 4. Fonctionnalités

### V1 : le parcours complet

**F1. Inscription et profil**
- Connexion avec Google.
- Import d'un ou plusieurs CV (PDF, DOCX), du profil LinkedIn exporté en PDF, de l'adresse du portfolio et du compte GitHub.
- L'API de connexion LinkedIn ne donne que le nom, l'adresse mail et la photo : le PDF est donc nécessaire pour les expériences.
- L'IA produit un profil structuré : expériences, compétences avec preuves, formations, langues.
- Les contradictions entre documents sont signalées. **Tu valides le profil avant toute recherche.**
- Plusieurs cibles par personne. Pour toi : Data Engineer, Full Stack, QA.
- Préférences : pays, télétravail, déménagement, contrat, salaire, entreprises à exclure.

**F2. Collecte**
- Automatique, deux fois par jour, plus un bouton « Actualiser ».
- Une offre présente sur trois sites donne une seule fiche avec trois liens.

**F3. Listes d'offres**
- **Nouvelles** : publiées depuis 7 jours au plus.
- **Expirent bientôt** : échéance dans 7 jours au plus, quelle que soit la date de publication.
- **À vérifier** : offres pertinentes sans date fiable. L'application n'invente jamais une date.
- Filtres : cible, score, pays, télétravail, contrat, source.

**F4. Fiche d'une offre**
- Score sur 100 et détail par critère.
- **Tes atouts**, chacun relié à une preuve de ton profil. Exemple : « dbt demandé → 173 modèles en production ».
- **Tes manques**, classés en obligatoire et souhaité, avec une façon honnête d'en parler.
- CV conseillé parmi les tiens.
- Alertes : langue, pays non éligible, annonce suspecte (demande d'argent, entreprise introuvable).

**F5. Candidature**
- Mail et lettre générés dans la langue de l'offre, avec choix du ton et de la longueur.
- **Règle stricte : uniquement des faits présents dans ton profil validé.** Une phrase sans preuve est signalée avant l'envoi.
- Si l'offre donne une adresse : envoi par Gmail avec le CV joint, après un écran de confirmation.
- Si l'offre passe par un formulaire : texte prêt à copier et ouverture du site.
- Aucun envoi automatique.

**F6. Chat dans l'application**
- « Plus court », « insiste sur Spark », « traduis en anglais ».
- Chaque modification s'affiche avant/après ; tu acceptes ou refuses, et les versions sont conservées.

**F7. Suivi**
- États : à postuler, envoyée, relance, entretien, refus, acceptée.
- Notification pour une offre très proche de ton profil, une échéance ou une relance.

### V2 : l'apprentissage et ton compte Claude

- **F8.** Connecteur vers ton compte Claude (section 6).
- **F9.** Classement personnalisé appris de tes choix (section 5).
- **F10.** Détection des réponses de recruteurs dans Gmail et mise à jour du suivi.
- **F11.** Préparation d'entretien : questions probables et réponses fondées sur tes projets.
- **F12.** Statistiques : compétences les plus demandées, manques fréquents, taux de réponse par cible et par source.

### Hors périmètre

- Collecte sur LinkedIn par robot, ou avec ton mot de passe.
- Candidature envoyée sans ta validation.
- Promesse d'une « probabilité d'être recruté » : le score mesure une correspondance, rien de plus.

## 5. Score, IA et ML

**Étape 1. Filtres éliminatoires**, sans IA : pays non éligible, offre expirée, contrat refusé.

**Étape 2. Score sur 100**, avec des poids de départ à ajuster :

| Critère | Points | Méthode |
|---|---|---|
| Compétences obligatoires et souhaitées | 40 | Extraction par IA, puis comparaison à ton profil |
| Proximité des missions | 20 | Modèle d'embeddings multilingue |
| Expérience et niveau | 15 | Règles |
| Lieu, télétravail, contrat | 15 | Règles |
| Langue | 10 | Règles |

**Étape 3. Explication** : l'IA rédige atouts et manques à partir du détail du score. Elle ne choisit pas le score, qui reste reproductible.

**Étape 4. ML personnalisé (V2)** : un modèle simple (régression logistique, puis LightGBM si les données le justifient) apprend de tes actions : ouvrir, garder, ignorer, postuler. Il réordonne la liste à partir d'une centaine de retours environ ; avant, il n'aurait pas assez de données.

**Première évaluation provisoire** (24 décembre 2026, avis de Claude et non le tien, 50 offres lues sans voir
les scores) : 7 offres pertinentes sur les 10 premières, puis 8 après ajustement. Les règles ont été ajustées sur ces mêmes
offres, le résultat réel peut donc être un peu plus bas. 43 missions à la tâche pour entraîner des IA, présentées comme
des postes de développement, sont maintenant signalées et plafonnées à 45.

**Mesure** : tu notes 50 offres réelles « pertinente » ou « non ». Objectif : au moins 7 offres pertinentes sur les 10 premières. Ces 50 offres sont fixées une fois pour toutes, présentées dans le désordre et sans leur score, pour ne pas influencer tes réponses. Chaque changement de poids ou de modèle est comparé à ce jeu.

**Premier résultat** (24 décembre 2026, tes réponses) : 9 offres pertinentes sur les 10 premières. 12 offres sur 50 sont notées, presque toutes en haut du classement : on ne sait pas encore si de bonnes offres sont classées trop bas.

## 6. Le chat avec Claude et ton compte

Anthropic n'autorise pas une application tierce à proposer la connexion claude.ai, ni à faire passer les demandes de ses utilisateurs par leur abonnement. Un chat intégré « connecté à ton compte claude.ai » n'est donc pas possible tel quel. Deux voies autorisées couvrent ton besoin :

| | A. Chat dans l'application | B. Connecteur dans Claude |
|---|---|---|
| Où tu écris | Dans l'application | Dans l'application Claude, avec ton compte |
| Exemple | « Raccourcis cette lettre » | « Améliore ma lettre pour l'offre Data Engineer d'Asako » |
| Retour | Modification proposée sur place | Claude lit l'offre et le brouillon, puis enregistre une nouvelle version dans l'application |
| Paiement | Clé API, à l'usage | Ton abonnement Claude |
| Technique | API Claude | Serveur MCP exposé par notre backend |
| Condition | Une clé API | Un backend accessible en HTTPS sur Internet |

**Proposition : A en V1, B en V2.** Les deux travaillent sur les mêmes brouillons. Le connecteur s'ajoute une fois depuis le web ou l'ordinateur, puis s'utilise sur mobile. Il ne pourra pas envoyer de mail : l'envoi reste dans l'application.

**Modèles et coût estimé**

| Usage | Modèle | Estimation |
|---|---|---|
| Lettres, mails, chat | Claude Opus 5.6 | environ 0,08 $ par lettre |
| Analyse des offres en volume | Claude Haiku 5.5 | environ 1 $ par mois pour 40 offres par jour |

Hypothèses : 6 000 jetons lus et 3 000 écrits par lettre ; 4 000 lus et 1 000 écrits par offre. La même analyse en volume avec Opus 5.6 coûterait environ 43 $ par mois. Opus 5.6 impose une conservation des données de 30 jours chez Anthropic. Les abonnements Max, Ultra et Team incluent des crédits API mensuels.

## 7. Gmail

| Besoin | Autorisation Google | Niveau |
|---|---|---|
| Envoyer une candidature | `gmail.send` | Sensible |
| Lire les alertes et les réponses | `gmail.readonly` | Restreint |

- **Pour ton seul compte Google** : le mode « Personal » de Google évite la vérification. Ce choix est définitif pour le projet Google concerné.
- **Pour un petit groupe (moins de 100 personnes)** : possible sans vérification, avec un écran d'avertissement. Un projet laissé en statut « Testing » oblige à se reconnecter tous les 7 jours.
- **Pour le public** : la lecture des mails exige une vérification Google et un audit de sécurité annuel payant. On proposerait alors l'envoi seul.

L'application ne lit que les expéditeurs que tu choisis (LinkedIn, Indeed, etc.).

## 8. Technologies proposées

| Partie | Choix | Raison |
|---|---|---|
| Mobile | **Expo / React Native, TypeScript** | Tu connais React et ton portfolio utilise déjà Expo ; Android et iPhone avec le même code |
| Backend | **Python, FastAPI** | Un seul langage pour l'API, la collecte et le ML ; proche de Flask, que tu connais |
| Base du serveur | **SQLite** (un fichier) | Une seule personne, quelques milliers d'offres : rien à installer ni à administrer |
| Base du téléphone | **SQLite** (copie locale) | Offres et brouillons consultables hors connexion |
| Tâches planifiées | **Le serveur lui-même** | Deux collectes par jour tant qu'il tourne, sans rien installer |
| ML | **scikit-learn, modèle d'embeddings multilingue local** | Gratuit à l'usage, sans GPU |
| IA | **API Claude, SDK Python officiel** | Sorties structurées, chat en continu |
| Hébergement | **Ton PC** en V1, petit serveur en V2 | Gratuit au départ ; le connecteur Claude de la V2 demande une adresse HTTPS publique |
| Notifications | **Expo Notifications** | Intégré à Expo |

**Alternatives écartées**
- *Flutter* : parfaitement capable et compatible avec SQLite. Il demande d'apprendre Dart et d'installer Flutter et les outils Android, absents du PC au 24 décembre 2026. À choisir si apprendre Flutter est un objectif en soi ; le serveur et la base ne changeraient pas.
- *PostgreSQL + pgvector* : utile seulement avec plusieurs utilisateurs. La similarité se calcule en Python (NumPy) pour ce volume.
- *Tout dans le téléphone, sans serveur* : d'abord écarté, puis retenu le 24 décembre 2026. La clé API, facultative, est saisie sur le téléphone et chiffrée par lui ; en contrepartie, Android choisit le moment des recherches en arrière-plan, et le ML demandera un autre outil que Python.
- *NestJS pour l'API* : tu le connais, mais il faudrait un second service Python pour le ML.
- *Airflow et dbt dès la V1* : trop lourds pour ce volume. En revanche, une V3 avec Airflow et dbt sur l'historique des offres ferait un bon projet de portfolio Data Engineer.

```
Téléphone (Expo + SQLite) ───> API FastAPI ──> SQLite (serveur)
                               │   │              ▲
Application Claude ──MCP (V2)──┘   ├──> API Claude │
                                   └──> Gmail      │
              Worker : collecte → doublons → score ┘
                 ▲
   Himalayas, Jobicy, Remotive, Remote OK, alertes mail, partage, ajout manuel
```

**Fonctionnement de SQLite**
- La base du serveur fait référence ; le téléphone en garde une copie et se synchronise à l'ouverture.
- En V1, le PC doit être allumé pour collecter et synchroniser, avec le téléphone sur le même Wi-Fi. Au démarrage, il rattrape la collecte manquée.
- Une sauvegarde est une copie du fichier, faite chaque jour.

## 9. Écrans

1. **Inscription** : Google → documents → vérification du profil → cibles et préférences.
2. **Offres** : menu fixe en bas (Offres, Expirent, Ajouter, Suivi, À noter), avec icônes et compteurs. « À vérifier » est un filtre de l'onglet Offres.
3. **Fiche** : score, atouts, manques, annonce, bouton « Préparer ma candidature ».
4. **Atelier** : mail et lettre, chat, versions, envoi.
5. **Suivi** : candidatures par état.
6. **Profil** : documents, cibles, sources, comptes connectés, suppression des données.

Dans l'application, le profil s'ouvre par l'icône en haut à droite de chaque onglet.

**Charte graphique** : celle du portfolio. Fond blanc, encre prune et rose foncé du portfolio (`#8e4b62`, `#f7e9ec` en fond) pour tout ce qui est mis en valeur, les
actions et les liens ; brun ambré pour les seuls avertissements ; DM Sans partout, sans italique (demande de lisibilité). Fond blanc même
quand le téléphone est en thème sombre.

## 10. Données principales

`utilisateur`, `document`, `profil`, `preuve`, `cible`, `source`, `offre`, `offre_source`, `score`, `retour`, `candidature`, `brouillon_version`, `message_chat`.

## 11. Sécurité et vie privée

- Clé API et jetons Gmail sur le serveur seulement, jamais dans l'application ; jetons chiffrés.
- CV et offres sont envoyés à l'API Claude pour analyse : c'est annoncé à l'inscription.
- Export et suppression complète des données depuis le profil.
- Le texte d'une offre est traité comme une donnée. Une annonce contenant des instructions cachées ne peut déclencher aucune action.

## 12. Étapes

| Étape | Contenu | Terminée quand |
|---|---|---|
| 1. Collecte et score | Himalayas, Jobicy, Remotive, Remote OK, ajout manuel, tes deux CV, score, sans application mobile | 7 offres pertinentes sur les 10 premières, mesuré sur 50 offres notées par toi |
| 2. Application | Profil, listes, fiche | Tu consultes tes offres du jour sur ton téléphone |
| 3. Candidature | Mail, lettre, chat, envoi Gmail, suivi | Une vraie candidature envoyée, sans aucun fait inventé |
| 4. Couverture | Autres sources, alertes mail, partage, notifications | Les offres LinkedIn de tes alertes apparaissent |
| 5. V2 | Connecteur Claude, ML personnalisé, statistiques | Une lettre modifiée depuis l'application Claude |

L'étape 1 passe en premier parce que c'est le vrai risque : si le tri n'est pas bon, le reste ne sert à rien.

## 13. Décisions à prendre

1. **Utilisateurs** : décidé, usage personnel uniquement.
   **Base de données** : décidé, SQLite.
   **Mobile** : décidé, Expo.
2. **Téléphone** : décidé, Android.
3. **Lieux** : Madagascar et télétravail (proposé), ou aussi un déménagement en France ?
4. **Clé API Claude** : d'accord pour un paiement à l'usage, avec un plafond mensuel ?

## 14. Points à vérifier avant de coder

- Asako : ses [conditions d'utilisation](https://www.asako.mg/conditions-utilisation) interdisent « l'accès au site […] au moyen d'un robot, d'un script ». Demander un accord écrit avant toute collecte automatique.
- France Travail : vérifié le 24 décembre 2026, ses [conditions](https://francetravail.io/produits-partages/catalogue/offres-emploi) excluent l'usage personnel.
- JSearch et Adzuna : quotas et champs réels.
- Durée des autorisations Gmail en mode « Personal ».

## Références

- Claude : [authentification et abonnements](https://code.claude.com/docs/en/legal-and-compliance), [abonnement et crédits API](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-plan), [connecteurs](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)
- Google : [autorisations Gmail](https://developers.google.com/workspace/gmail/api/auth/scopes), [cas sans vérification](https://support.google.com/cloud/answer/13464323), [durée des jetons](https://developers.google.com/identity/protocols/oauth2), [vérification et audit](https://support.google.com/cloud/answer/13463817)
- LinkedIn : [activité automatisée](https://www.linkedin.com/help/linkedin/answer/a1341387), [connexion et champs fournis](https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/sign-in-with-linkedin-v2)
- Offres : [Himalayas](https://himalayas.app/api), [Remotive](https://remotive.com/remote-jobs/api), [France Travail](https://www.data.gouv.fr/dataservices/api-offres-demploi), [JSearch](https://www.openwebninja.com/blog/best-job-data-apis-2026), [Adzuna](https://developer.adzuna.com/overview)
