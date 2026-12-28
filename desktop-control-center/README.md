# ASHTA UNIVERSE — Desktop

Centre de contrôle Windows 11 indépendant, ambiance vaisseau spatial.

## Prérequis
- Windows 10/11 64 bits
- Node.js 22 ou supérieur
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

## État de cette première version
- Interface desktop Electron avec navigation par secteurs.
- Résumé système local en lecture seule.
- Inventaire des volumes Windows via PowerShell (aucune modification des disques).
- Ouverture des services SMK/Twitch/Kick/Worker via destinations autorisées.
- Les cartes et interrupteurs non raccordés sont explicitement signalés comme maquettes.

## Intégrations à réaliser ensuite
1. Pont local sécurisé avec SMKcompanion pour lire les états Twitch/Kick et piloter les fonctions permises.
2. Diagnostic du Worker Cloudflare avec détails de santé.
3. Gestion réelle des missions et tâches avec persistance locale.
4. Ajout de projets et connecteurs supplémentaires.

Aucun jeton OAuth, secret ou mot de passe n'est demandé ou stocké par cette application.