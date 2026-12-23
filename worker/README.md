# Worker OAuth et passerelle Kick — SMKcompanion

Le Worker smk-kick-auth protège le Client Secret Kick et assure les échanges OAuth, l'envoi des commandes et la réception du chat.

## Configuration

La configuration versionnée est à la racine dans wrangler.toml. Depuis la racine du dépôt :

    npx wrangler deploy

Le secret KICK_CLIENT_SECRET doit être configuré comme secret Cloudflare, jamais dans GitHub ou dans le navigateur. Les variables non secrètes comprennent KICK_CLIENT_ID, KICK_REDIRECT_URI et ALLOWED_ORIGIN.

## Liaisons Cloudflare

- KICK_CHAT_DB : D1, stockage principal des messages Kick reçus et déduplication.
- KICK_CHAT_KV : liaison KV conservée pour compatibilité avec les anciennes versions ; le chemin actuel d'ingestion des webhooks utilise D1 pour éviter les limites quotidiennes de KV.

Ne retire aucune liaison sans avoir vérifié le code et la configuration déployés.

## OAuth et autorisations

L'application Kick demande les scopes user:read, events:subscribe et chat:write. Le Worker échange le code PKCE sur /kick/token, renouvelle la session sur /kick/refresh, crée ou vérifie l'abonnement webhook sur /kick/subscribe, lit les messages sur /kick/messages et transmet les commandes sur /kick/send.

Les commandes de défense Barbe Noire autorisées sont !fouet barbe et !etoileninja barbe, en plus des commandes de récolte et d'inventaire explicitement listées dans le Worker.

## Observabilité et sécurité

- Les secrets et jetons ne doivent jamais être journalisés.
- Les erreurs de l'API Kick sont renvoyées avec des diagnostics expurgés des jetons.
- Les logs Worker sont activés à 100 % ; les traces sont échantillonnées à 5 %.
- Les query strings sont masquées dans les logs et traces pour éviter l'exposition de paramètres OAuth.
- Ne pas déployer le Worker depuis l'éditeur rapide sans ses bindings.
