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
- SMKcompanion — accès à l'application existante.
- GAYCHA CLub — projet ajouté, adresse et connecteurs à configurer.
- Terra Nova — projet ajouté, adresse et connecteurs à configurer.
- Cloudflare — accès au Worker connu; diagnostic API à raccorder.
- Poste Windows — résumé système et inventaire des volumes en lecture seule.

## Console d'instructions
L'utilisateur choisit un projet, rédige une directive et génère un brief contextualisé copié dans le presse-papiers Windows. Cette fonction est un dispatch préparatoire : elle ne prétend pas envoyer ou exécuter des actions dans un service distant tant que le connecteur du projet n'est pas configuré.

## Sécurité
- Aucun jeton OAuth, secret ou mot de passe n'est demandé ou stocké.
- Aucun accès en écriture ou formatage aux disques.
- Le pont Electron expose uniquement des actions explicitement autorisées.
- Les projets non connectés sont signalés comme tels; aucune fausse télémétrie n'est affichée.

## Prochaines intégrations
1. Relier les dépôts, sites et outils de GAYCHA CLub et Terra Nova.
2. Ajouter un adaptateur d'instructions par projet (API, agent, dépôt ou workflow).
3. Ajouter une file de tâches, leur état, les retours et les journaux.
4. Relier SMKcompanion à ses états réels et commandes autorisées.
5. Ajouter le diagnostic Cloudflare via une connexion autorisée.