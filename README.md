# Hesias Helpdesk

Application de gestion des tickets d'incident, avec les rôles USER, TECH et ADMIN.

## Installation et démonstration

Utiliser Node.js 24 LTS (ou supérieur) et npm.

```bash
npm ci
npm run demo
```

Ouvrir http://127.0.0.1:3000 (ou le port indiqué dans le terminal).

La commande de démonstration crée une base SQLite dédiée dans `data/helpdesk-demo.db`,
génère le client Prisma, applique les migrations et charge le seed. Elle crée
`.env` avec une clé aléatoire si ce fichier n'existe pas. Si `.env` existe déjà,
vérifier que `JWT_SECRET` est renseigné.

Les trois comptes ci-dessous sont exclusivement destinés à la démonstration locale.
Chaque exécution du seed rétablit leurs rôles et mots de passe.

| Rôle | Adresse | Mot de passe local |
| --- | --- | --- |
| USER | user@nodeexe.test | DemoPass123! |
| TECH | tech@nodeexe.test | DemoPass123! |
| ADMIN | admin@nodeexe.test | DemoPass123! |

Le serveur de démonstration écoute uniquement sur l'interface locale. Pour utiliser
sa propre base, configurer `.env` depuis `.env.example`, créer le dossier et le fichier
SQLite si nécessaire, puis exécuter `npx prisma generate`, `npx prisma migrate deploy`
et `npm run dev`.

## Tests

```bash
npm test
npm run typecheck
```

Les tests s'exécutent sur des bases SQLite temporaires indépendantes. Ils ne
réinitialisent jamais la base de développement ni la base de démonstration.

### Vérification manuelle du temps réel

1. Ouvrir trois sessions de navigateur indépendantes (USER, TECH et ADMIN).
2. Créer un ticket en USER et vérifier que le TECH le voit apparaître.
3. Ouvrir le ticket dans les deux sessions, le prendre en charge, commenter.
4. Résoudre, rouvrir avec l'auteur, prendre en charge à nouveau, résoudre et fermer.
5. Contrôler que le ticket fermé ne peut plus être modifié ni commenté.
6. Modifier le rôle d'un utilisateur depuis la page Comptes et vérifier que
   les droits sont actualisés. Supprimer un compte de test et vérifier son accès.

## API JSON

Connexion sur POST /login avec email et mot de passe. Le JWT est transmis
dans un cookie HttpOnly.

| Méthode | Route | Fonction |
| --- | --- | --- |
| GET | /api/tickets | Liste et filtre ?status= |
| POST | /api/tickets | Création |
| GET | /api/tickets/:publicId | Détail et commentaires |
| PATCH | /api/tickets/:publicId | Attribution ou changement de statut |
| POST | /api/tickets/:publicId/comments | Ajout d'un commentaire |

Exemples de corps JSON pour PATCH : `{"assignToMe":true}` ou
`{"status":"RESOLVED"}`. Pour commenter : `{"content":"Bonjour"}`.

## Organisation

- `src/routes` : routes Express et pages EJS
- `src/services` : règles métier et accès aux données
- `src/schemas` : validation Zod
- `src/middlewares` : authentification et erreurs
- `src/serializers` : propriétés publiques
- `src/realtime.ts` : authentification Socket.IO et notifications
- `views` : pages EJS
- `public` : JavaScript et styles
- `prisma` : schéma, migrations et seed
- `tests` : tests d'intégration

Les sockets rejoignent des salons déterminés par le serveur. Lorsqu'un ticket
change, les navigateurs concernés récupèrent les données actualisées par HTTP.
Les mêmes contrôles d'accès s'appliquent aux requêtes de rafraîchissement.
