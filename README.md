# Consilium (ESCLD)

Simulation diplomatique : comptes, délégations, ressources, messages, débats, signature de documents.
Le site (`docs/`) est hébergé sur GitHub Pages ; les comptes et les données sont dans Supabase.

## Mise en ligne

### 1. Supabase (un projet réservé à Consilium)

Ne pas réutiliser le projet de l'espace Nova : il n'accepte que des adresses inscrites d'avance.

1. supabase.com → **New project**, région en Europe.
2. **SQL Editor** → coller tout `supabase.sql` → **Run**. Noter le `code_du_bureau` affiché.
3. **Authentication → Sign In / Providers → Email** : **laisser « Confirm email » activé**
   (sinon n'importe qui peut s'inscrire avec l'adresse d'un membre), longueur minimale du mot de passe : 10.
4. **Project Settings → API** : copier la *Project URL* et la clé *anon* / *publishable* dans `docs/config.js`.
   Jamais la clé *service_role* / *secret*.

### 2. GitHub et consilium.escld.eu

1. Envoyer le contenu de ce dossier dans le dépôt `alvnwk/consilium` (GitHub Desktop, pour garder le dossier caché `.github`).
2. **Settings → Pages** : « Deploy from a branch », branche `main`, dossier `/docs`. Le domaine est lu dans `docs/CNAME`.
3. Chez OVH, zone DNS de `escld.eu` : ajouter `consilium  CNAME  alvnwk.github.io.`
4. Une fois le certificat prêt, cocher **Enforce HTTPS**.
5. **Settings → Actions → General → Workflow permissions** : « Read and write permissions » (pour le fil d'actualité).
6. Dans Supabase, **Authentication → URL Configuration** : `https://consilium.escld.eu` dans *Site URL* et *Redirect URLs*.

Sans Supabase, l'accueil et le fil d'actualité fonctionnent déjà ; l'espace des délégations reste fermé.

### Fil d'actualité

`tools/actualites.mjs` relève le flux français d'ONU Info dans `docs/actualites.json`, une fois par heure
(`.github/workflows/actualites.yml`, déclenchable à la main depuis l'onglet Actions). GitHub peut retarder
ces relevés, et les suspend après environ 60 jours sans activité sur le dépôt. Chaque relevé qui change ajoute
un commit : faire « Pull » avant de modifier le site.

### Français et anglais

Bouton EN / FR dans la barre du haut. Les traductions sont dans `docs/i18n.js` (la clé est le texte français) :
tout nouveau texte du site passe par `t('…')`. Les textes saisis par les membres et le fil d'ONU Info ne sont pas traduits.

### Style

`docs/assets/` est copié tel quel depuis le site de l'ESCLD (`escld-site/assets`) ; ne rien y modifier,
les ajouts vont dans `docs/app.css`.

### 3. Premier démarrage

Créer son compte, confirmer son adresse, entrer le code du Bureau. Dans « Gestion » : créer les délégations,
puis inscrire l'adresse de chaque membre avec sa délégation et son rôle. Seules ces adresses peuvent entrer ;
« Retirer l'accès » coupe un accès à tout moment.

## Avant d'inviter des membres

- **E-mails** (inscription, mot de passe oublié) : l'envoi d'e-mails intégré à Supabase est très limité et ne convient pas à des membres.
  Brancher un service d'envoi (**Authentication → Emails → SMTP Settings**).
  C'est aussi **indispensable pour les confirmations d'inscription** : sans lui, Supabase n'écrit qu'aux
  adresses de l'équipe du projet.
- **Mentions légales et confidentialité** (noms, adresses, messages) : pas encore écrites.
- Sur l'offre gratuite, un projet Supabase inactif environ une semaine est mis en pause (à réveiller depuis le tableau de bord).

## Règles

Trois rôles de même rang (Conseiller politique, Conseiller diplomatique, Conseiller juridique), **mêmes droits**.

- **Signer ou refuser** un document : chaque membre vote ; deux voix identiques engagent la délégation, définitivement.
- **Prendre position** sur un dossier : un membre propose, un deuxième approuve ; la position devient publique, sans nom de membre.
- **Messages** : entre deux délégations ; le Bureau n'y a pas accès dans le site (l'administrateur Supabase, lui, peut lire la base).
- **Bureau** : ouvre les dossiers, débats et documents, crée les délégations, autorise et retire les accès.

Une délégation d'un seul membre ne peut ni signer ni prendre position.

## Essayer et vérifier en local

    npm install
    npm run preview    # http://127.0.0.1:4310, données d'exemple effacées à l'arrêt
    npm test

Comptes d'exemple : `bureau@demo.test`, `france@demo.test`… Mot de passe dans `dev/seed.mjs`.
L'aperçu imite Supabase avec le vrai `supabase.sql` ; il ne remplace pas un essai sur le vrai projet.

## Carte des décisions

La page « Carte » montre les pays représentés, les positions adoptées (public) et les signatures (membres connectés).
Le Bureau attribue un pays à chaque délégation dans « Délégations », et le pays concerné par un dossier directement sur la carte.
Après une mise à jour du site, relancez `supabase.sql` dans SQL Editor (aucune donnée n’est perdue).

Fond de carte : [Natural Earth](https://www.naturalearthdata.com/) (domaine public), allégé par `dev/carte.mjs` dans `docs/carte.json`.

## Votes, drapeaux et suppression

- « Votes » : le Bureau ouvre une question ; chaque délégation vote pour, contre ou abstention (2 voix sur 3) et l’hémicycle montre le résultat.
- Devant chaque nom : le drapeau de la délégation (d’après son pays sur la carte) puis le rôle dans la couleur du pays (réglée dans `docs/couleurs.js`), puis le nom. Sous Windows, les drapeaux s’affichent sous forme de deux lettres.
- « Délégations » permet de supprimer une délégation : ses accès, messages, votes, positions et ressources sont effacés, sans retour possible.

Lancez la nouvelle version de `supabase.sql` **avant** de publier le site.
- « Accès des membres » → « Personnaliser » : le Bureau attribue à un membre un emoji, un siège, un intitulé de rôle et une couleur.
- « Accès des membres » → « Ma place dans la simulation » : un membre du Bureau peut aussi siéger dans une délégation, en gardant ses droits.
- « Accès des membres » → « Membres du Bureau » : nommer un membre inscrit et choisir ses droits. Retirer « tous les droits » à quelqu’un change le code du Bureau.

## Dates limites, amendements, alliances, crises, journal

- Date limite facultative sur les documents, votes et crises : passé ce moment, plus personne ne vote.
- Amendements : avant toute signature, une délégation propose un texte de remplacement ; adopté s’il a plus de « pour » que de « contre ».
- Toute décision d’une délégation (amendement, alliance) demande deux membres : le premier propose, un second approuve.
- Alliances : cachées par défaut ; chaque délégation choisit d’afficher la sienne (carte et page publique).
- Crises : déclenchées par le Bureau depuis « Actualité ». Journal public des sept derniers jours.

## Alertes par e-mail

Dans GitHub : Settings → Secrets and variables → Actions → New repository secret.

- `NOTIFY_TOKEN` : affiché au Bureau dans « Accès des membres » → « Jeton des alertes e-mail ».
- `SMTP_PASSWORD` : mot de passe de la boîte contact@escld.eu.

La tâche « Alertes e-mail » envoie toutes les 15 minutes environ (GitHub peut la retarder).
