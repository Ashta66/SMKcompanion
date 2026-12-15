# SMK Companion

Assistant web compagnon pour le jeu communautaire de Yotoycarred (Twitch / Kick).

## Objectif

Centraliser les connaissances du jeu pour :
- suivre les quêtes et leur progression ;
- cataloguer les commandes de chat et leur niveau de vérification ;
- consigner les réponses observées et les tests ;
- analyser les VOD et captures d'écran ;
- préparer, dans une phase ultérieure, une connexion aux chats Twitch et Kick.

## État du projet

Prototype initial en cours de préparation.

### Règles de fiabilité
- Une commande n'est **confirmée** que si son effet est observé en jeu.
- Les hypothèses restent explicitement marquées comme telles.
- Une absence de réponse ne prouve pas qu'une commande est invalide.
- Aucun message n'est envoyé automatiquement dans Twitch ou Kick à ce stade.

## Démarrage

L'application sera conçue pour fonctionner comme une application web statique, sans serveur ni clé API pour les fonctions locales.

## Sécurité
Ne jamais ajouter de jeton OAuth, clé API, mot de passe ou secret dans le dépôt. Les intégrations de chat seront ajoutées séparément, avec authentification et limites de débit adaptées.
