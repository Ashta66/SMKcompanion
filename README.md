# SMKcompanion

Compagnon web du jeu communautaire de Yotoycarred, pour Twitch et Kick.

Application : https://ashta66.github.io/SMKcompanion/chat.html

## Fonctions présentes

- Connexion Twitch par OAuth PKCE et lecture du chat via EventSub WebSocket.
- Connexion Kick par OAuth PKCE, réception du chat par webhook et lecture du flux stocké par le Worker.
- Envoi de commandes de chat sur les plateformes autorisées.
- Panneaux de récolte séparés Twitch/Kick, commande libre et séquences personnalisables.
- Détection des événements et des annonces de Barbe Noire.
- Défense personnelle automatique activable et défense générale soumise à confirmation.
- Arrêt d'urgence global persistant : arrêt des récoltes et séquences, maintien de la surveillance, puis reprise manuelle sans relancer les séquences précédentes.
- Capture et stockage local des inventaires Twitch et Kick, séparément.
- Encyclopédie de commandes et observations du jeu.
- Notifications, historique d'événements et sauvegardes locales / synchronisation chiffrée.

## Règles de sécurité du jeu

- !buisson est protégé par un délai minimal de **10 minutes par plateforme**. Le délai est conservé dans le navigateur.
- !dodo récolte des plumes.
- !danse récolte du charbon.
- Les priorités de récolte restent définies par le joueur.
- Les séquences proposées ne sont pas activées sans confirmation.
- La défense Barbe Noire utilise les objets disponibles dans l'inventaire de la plateforme concernée. Si les données d'inventaire ne permettent pas de déterminer les quantités, la séquence standard est conservée.
- Les inventaires Twitch et Kick ne sont jamais fusionnés.
- Les erreurs d'envoi ne doivent pas être interprétées comme une confirmation d'action en jeu.

## Architecture

- chat.html : interface web et logique cliente.
- worker/kick-auth.js : OAuth Kick, envoi des commandes, webhooks et lecture du flux Kick.
- wrangler.toml : configuration du Worker et de ses liaisons Cloudflare.
- scripts/validate.mjs : vérification syntaxique et tests d'invariants.
- .github/workflows/validate.yml : validation automatique sur les branches et pull requests.

## Développement et validation

La validation locale nécessite Node.js 22 :

    node scripts/validate.mjs

Le contrôle vérifie la syntaxe JavaScript des scripts de chat.html et du Worker, ainsi que plusieurs garde-fous importants (commandes de défense Kick, permissions, délai de !buisson et défense adaptative).

## Sécurité et limites

- Ne jamais commiter de jeton OAuth, Client Secret, mot de passe ou clé privée.
- Le Client Secret Kick reste exclusivement dans les secrets Cloudflare.
- Les jetons utilisateur restent dans le stockage de session du navigateur.
- Les automatisations clientes nécessitent que la page reste ouverte.
- La réception de messages dans l'application ne signifie pas que ChatGPT surveille les chats en arrière-plan.
- Les réparations automatiques du code ne sont pas encore activées : les modifications de code passent par une branche et une validation avant publication.


### Récolte — ordre de priorité personnel

Le centre de récolte permet de réordonner les neuf commandes avec les boutons Monter/Descendre. L'ordre est sauvegardé localement et utilisé lors de l'activation groupée des automatisations Twitch ou Kick : chaque commande est lancée dans cet ordre, avec 15 secondes entre les démarrages. Ensuite, chaque automatisme conserve son intervalle individuel. Cet ordre ne modifie pas les séquences personnalisées.
