# ASHTA UNIVERSE — Desktop

Application Windows autonome, indépendante à l'exécution de SMKcompanion. Elle sert de poste de commandement central pour plusieurs projets, dans une interface science-fiction.

## Compatibilité
- Windows 10 64 bits (version maintenue avec les mises à jour de sécurité et composants système requis)
- Windows 11 64 bits
- Node.js 22 ou supérieur pour le développement
- npm

## Lancer en développement
```powershell
cd desktop-control-center
npm install
npm start
```

## Construire l'installateur Windows
```powershell
npm run dist:win
```
L'installateur NSIS est produit dans `release/`.

## Projets répertoriés
- SMKcompanion — compagnon Twitch/Kick.
- GAYCHA Club — jeu de cartes à collectionner, boosters, échanges, énigmes et catalogue de lieux LGBTQ+ (Supabase).
- TERRA NOVA — jeu de grande stratégie historique et simulation mondiale.
- Voyage Madrid — carnet de voyage web/PWA, carte hors ligne et sauvegardes locales.
- Cloudflare — accès au Worker connu; diagnostic API à raccorder.
- Poste Windows 10 — résumé système et inventaire des volumes en lecture seule.

## Console d'instructions
L'utilisateur choisit un projet, rédige une directive et génère un brief contextualisé copié dans le presse-papiers Windows. Cette fonction est un dispatch préparatoire : elle ne prétend pas envoyer ou exécuter des actions dans un service distant tant que le connecteur du projet n'est pas configuré.

## Sécurité
- Aucun jeton OAuth, secret ou mot de passe n'est demandé ou stocké.
- Aucun accès en écriture ou formatage aux disques.
- Le pont Electron expose uniquement des actions explicitement autorisées.
- Les projets non connectés sont signalés comme tels; aucune fausse télémétrie n'est affichée.

## Équipes et revues de projets
Le tableau de bord présente des cellules spécialisées pour GAYCHA Club, TERRA NOVA, SMKcompanion et Voyage Madrid, ainsi qu'une cellule transverse qualité/sécurité. Une revue multi-projets récurrente est planifiée dans ChatGPT chaque lundi vers 09:00 (Europe/Paris). Elle examine le code, la documentation, les PR, les issues et la CI, puis propose un backlog priorisé. Les petits correctifs sûrs peuvent être préparés sur des branches dédiées et proposés par PR.

Les équipes ne fusionnent jamais une PR, ne déploient pas, ne publient pas de contenu et ne modifient pas les données de production sans accord explicite. Les règles propres à chaque dépôt restent applicables.

## Prochaines intégrations
1. Ajouter des connecteurs d'état et d'exécution par projet.
2. Ajouter une file locale persistante de tâches, retours et journaux.
3. Relier SMKcompanion à ses états réels et commandes autorisées.
4. Ajouter le diagnostic Cloudflare via une connexion autorisée.