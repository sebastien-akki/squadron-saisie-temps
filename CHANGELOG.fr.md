## 0.9.1 · 2026-12-29

- Un seul clic suffit de nouveau : après une saisie dans un champ, le premier clic sur un bouton, une case à cocher, une liste ou un autre champ était perdu.
- Dans Réglages, un champ ne perd plus le curseur après le premier caractère.
- Ce que vous tapez dans une case n’est plus effacé quand le panneau s’actualise au même moment.

## 0.9.0 · 2026-12-15

- Sur la semaine en cours, l’encart Réunions propose deux boutons : Aujourd’hui ne charge que les réunions du jour, Semaine charge toute la semaine. Après Aujourd’hui, Toute la semaine ajoute le reste de la semaine sans perdre les temps déjà modifiés.
- Dans À imputer, la ligne d’un projet Squadron sans projet timesheet s’ignore avec sa croix : elle ne revient que si vos agents repassent du temps sur ce projet, avec seulement le nouveau temps.

## 0.8.0 · 2026-12-14

- Le total de chaque jour se colore dès que la journée est entamée : cuivre sous 1, plus foncé à mesure qu’il manque du temps ; vert à 1 ; rouge au-delà de 1, plus foncé à mesure qu’il dépasse. Les mêmes couleurs apparaissent dans la vue Mois.
- Les totaux ressortent davantage : totaux des jours et de la semaine dans la colonne de gauche, colonne Σ et sous-totaux par projet du tableau de la semaine, bien séparés des cases de saisie.
- Les réunions chargées arrivent avec un projet proposé : celui sur lequel vous avez déjà imputé cette même réunion, sinon le client ou le projet cité dans le libellé, ou la société des participants. Quand un client a plusieurs lignes, sa ligne TMA est privilégiée.

## 0.7.0 · 2026-12-14

- Dans À imputer, les jours d’une ligne d’agent se modifient avant de l’ajouter, en heures ou en jours. La nouvelle croix ignore une ligne : elle ne revient que si vos agents y repassent du temps.
- Une fois chargées, les réunions restent dans l’encart Réunions à gauche : choisissez un projet, ajustez le temps si besoin, puis Ajouter, ou ignorez-la avec la croix. Une réunion ajoutée ou ignorée n’est plus proposée pour cette semaine.

## 0.6.1 · 2026-12-11

- Le menu du clic droit sur une ligne s’ouvre de nouveau quand la liste de la semaine ou la colonne de gauche est défilée ; avant, il se refermait aussitôt ouvert.

## 0.6.0 · 2026-12-11

- Un clic droit sur une ligne ouvre ses actions : dupliquer, même sujet avec jours vides, déplacer vers un projet, supprimer. Il agit sur les lignes sélectionnées, et sélectionne d’abord la ligne cliquée si elle ne l’était pas.
- Les réunions ont leur propre encart dans la colonne de gauche, sur tous les onglets ; les réunions chargées passent en tête de À imputer.
- Les champs de projet et de chiffrage, la barre Ajouter du temps et les colonnes de droite s’élargissent avec la fenêtre : les noms de projet longs ne sont plus coupés.
- Le jeton d’accès Google reste désormais lui aussi dans le trousseau du système. Squadron vous demande d’autoriser le compte Google à joindre sheets.googleapis.com et www.googleapis.com.

## 0.5.0 · 2026-12-09

- Une nouvelle mise en page : des onglets en haut (Semaine, Mois, Export, Import, Réglages), le chrono et les cinq jours à gauche, la semaine regroupée par projet au centre, ce qui attend d’être imputé à droite.
- La semaine est une grille que vous remplissez au clavier : flèches, Entrée, Ctrl D pour dupliquer, Ctrl Suppr pour supprimer puis Annuler. Sélectionnez des lignes pour les dupliquer, les déplacer ou les supprimer ensemble.
- À imputer réunit le temps de vos agents et vos réunions avec leur répartition par jour ; Tout ajouter les prend en un clic.
- Un jour pas à 1, un chrono oublié et une semaine non envoyée s’affichent en cuivre, sans fenêtre qui s’ouvre par-dessus la page.
- L’export montre les cinq dernières semaines et ce qui est parti, puis une seule table de ce qui part avec son aperçu ; Tout envoyer écrit, publie et envoie après une seule confirmation.
- La connexion à Google ouvre votre navigateur et Squadron reçoit la réponse : plus rien à coller. L’accès Google reste désormais dans le trousseau du système : reconnectez-vous une fois à Google après la mise à jour.
- Le panneau et les notifications suivent la langue de Squadron. Nécessite Squadron 0.86.0.

## 0.4.0 · 2026-12-03

- Vos agents peuvent lire une semaine de votre saisie et, quand vous le leur demandez, y ajouter du temps : un jour de semaine, un projet, un sujet et une valeur aux mêmes formats que le panneau.
- Une ligne modifiée dans le panneau n’écrit plus que les cellules changées : le temps ajouté entre-temps par un agent, le chrono ou une suggestion est conservé.

## 0.3.0 · 2026-11-30

- Une page Saisie de temps dans le menu Extensions de l’en-tête : toute la saisie sans ouvrir d’agent, ou dans sa propre fenêtre avec le bouton Fenêtre de la page. Nécessite Squadron 0.71.0.

## 0.2.0 · 2026-11-24

- Export hebdomadaire › Jira envoie le temps de la semaine passé sur des tickets Jira en worklogs, un par ticket et par jour ; un nouvel envoi les met à jour ou les supprime.
- Les sites Jira sont des comptes dans les réglages de l’extension, à côté du client Google, dont le serveur est désormais `oauth2.googleapis.com`.

## 0.1.0 · 2026-11-20

- Première version dans Squadron : la saisie de la semaine, le chrono, l’export et l’import de la timesheet Google Sheets, et le rapport Slack, comme dans l’application de bureau.
- Le temps passé par vos agents Squadron sur chaque sujet est proposé pour la semaine ; rien n’est imputé avant votre clic sur Ajouter.
- Vos réunions Google Agenda de la semaine, à imputer en un clic.
- Un jour accepte `1h30`, `45min` ou `9h-10h30` en plus d’une fraction de journée.
- Une page Mois : le calendrier de vos totaux par jour et la synthèse du mois par projet et par sujet.
- Export de la timesheet chaque vendredi à l’heure choisie, en option.
- Reprend les données de l’application de bureau depuis ses fichiers.
- Le panneau, ses messages et les notifications suivent la langue du système : anglais ou français.
