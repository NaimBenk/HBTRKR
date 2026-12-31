# HBTRK

HBTRK est un calendrier annuel pour suivre des habitudes récurrentes et organiser les tâches de chaque journée.

## Lancer le site en local

Le projet doit être servi par un serveur local : ouvrir directement `index.html` empêche les modules JavaScript et l’authentification de fonctionner correctement.

```powershell
npm install
npm run dev
```

Ouvrir ensuite [http://127.0.0.1:4173](http://127.0.0.1:4173).

Un aperçu local sans connexion Firebase, rempli par `scripts/preview-data.mjs`, est disponible à l’adresse suivante :

```text
http://127.0.0.1:4173/?preview=1
```

## Styles et démarrage

`src/controls.css`, chargé en dernier, fixe les tailles, arrondis et états communs des boutons, champs et fenêtres. Tout nouveau contrôle doit s’y conformer. Les survols sont réservés aux souris avec `@media(hover:hover)`. L’introduction est en CSS dans `index.html` ; `src/launch.mjs` attend les données puis mène le logo à l’en-tête. Les modules importés par `app.js` sont préchargés dans `index.html`, et un test vérifie que la liste est complète.

## Vérifier la version

```powershell
npm run check
```

Cette commande valide le JavaScript, exécute les tests de synchronisation et recompile le CSS Tailwind minifié.

Elle teste aussi les rafraîchissements de l'interface : passage à minuit, reprise d'un onglet suspendu, changement d'année, bouton Aujourd'hui, propagation des séries et records aux autres dates, et regroupement des mises à jour après plusieurs coches. Ces scénarios utilisent une horloge contrôlée, sans modifier l'heure du PC ni les données Firebase.

## Données

Les habitudes, tâches, couleurs, validations, notes, emplois, pointages et créneaux sont synchronisées avec Firebase pour l’utilisateur connecté. Le menu permet aussi d’exporter ou d’importer une sauvegarde JSON HBTRK. Avant de remplacer les données, l’application résume le contenu de la sauvegarde et demande confirmation.

## Salaire et planning

À la première ouverture sur un appareil sans préférences, choisis les modes à afficher. **Continuer** montre, en petites animations, seulement ce qui concerne tes choix, avec les raccourcis moins visibles de chaque mode. **Passer** garde ta sélection ou, si tu n’as rien coché, les cinq modes. **Options → Gestes → Revoir le tutoriel** ouvre un sommaire pour revoir un seul chapitre ou le guide entier.

Sur téléphone, la molette passe en boucle par **Habitudes**, **Tâches**, **Notes**, **Planning** et **Salaire** : glisse pour changer de mode ou touche-la pour ouvrir la liste. Sur ordinateur, la barre latérale affiche tous les modes, les bilans, le calendrier et le menu ; les actions de la page sont en haut à droite. Cliquer sur le mode ouvert revient à aujourd’hui. La pastille du mode ouvert se prend et se glisse sur un autre mode, comme sur les autres sélecteurs. Le bouton en haut du volet le réduit à ses icônes ou le développe, et ce choix est mémorisé. Dans **Options → Modes et dates**, les cases et les flèches règlent la visibilité et l’ordre sur cet appareil.

Dans **Salaire**, ajoute ton premier emploi puis utilise **☰ → Mes emplois** pour ajouter ou modifier les suivants. Dès le deuxième emploi, utilise les flèches dans **Options → Modes et dates → Ordre des emplois** pour choisir leur ordre sur cet appareil. Laisse le tarif normal vide pour suivre uniquement tes horaires. Si tu renseignes seulement ce tarif, il s’applique aussi aux heures de nuit. Le tarif majoré est le montant horaire complet. Il s’applique par défaut de 21 h à minuit. Les changements de tarif concernent les nouveaux pointages. Supprimer un emploi conserve les pointages passés.

Navigue par mois dans **Salaire**. Touche une ligne dans **Tous les jours** pour saisir tes horaires, puis un pointage pour le modifier ou ajouter un autre service le même jour. Indique la pause non payée en minutes. Une sortie avant l’arrivée correspond au lendemain. Chaque service dure moins de 24 h et compte dans le mois de son arrivée. Le calcul utilise les heures locales saisies, déduit la pause des heures normales en premier et arrondit les deux sous-totaux au centime. La paye estimée ne calcule ni cotisations ni impôts. L’option **Majorer les jours fériés** multiplie les deux tarifs (×1,5, ×2…) selon la date d’arrivée, sur les nouveaux pointages. Le jour férié venu, une case du pointage permet de ne pas l’appliquer. Choisis **Tous les jours** ou **Jours travaillés** pour le mois affiché. Après la première saisie, utilise **Partager le salaire** ou **Partager les horaires**. Sur téléphone, le bouton de partage est en bas à droite, à la place de **+**. Les partages du salaire et des horaires incluent seulement les jours travaillés, quel que soit le filtre affiché. Les relevés partagés omettent le nom de l’emploi. Pour partager uniquement tes horaires même avec un tarif, ouvre **☰ → Partager le relevé**. Le document reprend les horaires et les pauses sans les salaires. Tu peux l’imprimer ou l’enregistrer en PDF. Le relevé de salaire donne le total, puis chaque jour avec ses horaires, sa pause, ses heures et son montant. Le relevé partagé donne le total du mois et les horaires, jamais le montant de chaque jour. La pause y figure, copiée comme imprimée. Dans la colonne du téléphone, un emploi ou un planning s’affiche par son emoji, sinon par deux lettres ; un nom de deux caractères y est déjà entier.

**Planning** s’ouvre sur le jour et l’heure actuels. Une ligne indique l’heure dans la colonne du jour. Clique sur le nom d’un jour pour l’isoler et clique à nouveau pour revenir à la semaine. Sur téléphone, le bouton d’agrandissement, en bas à droite à la place de **+**, réduit la taille des cases pour afficher davantage d’heures. En vue Jour, glisse vers la gauche pour avancer ou vers la droite pour revenir au jour précédent. Les flèches de date passent à la semaine ou au jour suivant et **Aujourd’hui** revient au présent.

Une tâche qui contient une heure ou une tranche horaire, comme **Travail 14h00 - 21h20**, **Dentiste à 9h30** ou **Cours de 9 à 17h**, apparaît seule dans le planning à sa date, avec une icône de liste. Une heure isolée dure une heure. Le planning lit directement le texte de la tâche : déplacer le bloc, étirer ses bords ou modifier l’heure dans sa fiche réécrit l’heure dans la tâche, et **Retirer l’heure** enlève la mention en gardant la tâche. Une durée (« Courir 2h ») n’est pas une heure. Modifier la tranche horaire de la tâche d’un service modifie aussi le service, donc le salaire.

Les services enregistrés dans **Salaire** apparaissent automatiquement dans tous les plannings aux dates travaillées. Une horloge les distingue des créneaux hebdomadaires. Un service de nuit s’affiche de part et d’autre de minuit. Touche l’un des deux blocs pour modifier la fiche d’origine. Les services enregistrés avant cette nouveauté reçoivent la leur une seule fois, à l’ouverture. Chaque service ajouté crée aussi une tâche à sa date, par exemple **Boulangerie : 12h30 - 20h00**. Elle suit le service quand il est modifié ou supprimé. Une tâche renommée garde son nom, une tâche supprimée ne revient pas, et un service saisi après coup donne une tâche déjà cochée.

Clique et glisse dans une colonne pour choisir les horaires au quart d’heure. Sur écran tactile, maintiens brièvement avant de glisser. Au clavier, utilise Tab pour atteindre la commande de création, puis Entrée. Les titres acceptent plusieurs lignes et les activités simultanées s’affichent côte à côte.

Maintiens et glisse le bord haut d’un créneau pour changer son début, ou le bord bas pour changer sa fin. Les horaires s’affichent pendant le geste, avec une durée minimale de 15 minutes. Glisse le centre pour déplacer le créneau en gardant sa durée. Si le créneau se répète plusieurs jours par semaine, seul le jour saisi change. Un appui simple ouvre la fiche pour modifier les jours et les horaires.

Dans **☰ → Mes plannings**, tu peux nommer et gérer jusqu’à trois plannings hebdomadaires indépendants. Sur téléphone, les sélecteurs de planning et d’emploi apparaissent à droite à partir du deuxième choix. Les anciens créneaux datés restent dans Planning 1 et passent en semaine type lors de leur modification dans la fiche. Le drapeau indique un jour férié national en France, hors particularités régionales.

## Notes et navigation

Un appui sur le logo HBTRK passe du jour au calendrier et inversement, même en portrait verrouillé. **Habitudes** et **Tâches** ont un calendrier ; **Notes**, **Salaire** et **Planning** s’ouvrent toujours en page. Dans la vue Jour, le bouton **+** ouvre le formulaire du mode actif. La pastille au-dessus du bouton d’ajout règle la couleur du jour.

Dans le calendrier déplié, sélectionne le numéro d’un jour pour ouvrir son détail. Les flèches du clavier parcourent les jours et les semaines du mois. Les touches **Début** et **Fin** rejoignent le premier et le dernier jour. Dans la vue Jour, le compteur à côté de l’année suit les tâches ou les habitudes terminées. Les sous-tâches comptent, les titres et les espaces sont exclus.

Pour ajouter une habitude, choisis les jours de la semaine, un intervalle en jours ou une date récurrente dans le mois. Le formulaire indique le champ à corriger si la fréquence est invalide.

Fais glisser le bouton central de la date ou utilise la molette de la souris dessus pour parcourir les jours. En mode Notes, ce geste change le mois. L’animation suit la vitesse du geste et respecte la réduction des animations du système.

Dans **Options → Gestes**, désactive **Tutoriel** pour masquer les conseils de navigation et de saisie. Ce choix est mémorisé sur ce navigateur. Les messages d’erreur et les pistes de réflexion des bilans restent visibles.

Dans **Notes**, choisis entre les carnets **Mensuel**, **Permanent** et **Temporaire**. Les flèches du clavier permettent de changer de carnet. Les deux derniers carnets sont indépendants du mois et restent hors des bilans et présentations. **Tout effacer** demande confirmation et vide uniquement le carnet temporaire. Ses notes restent enregistrées et synchronisées jusqu’à leur suppression.

Touche une note pour la modifier. Toucher un titre replie ou déplie les notes indentées dessous ; pour le modifier, maintiens-le puis choisis le crayon. Touche un séparateur dans les notes ou les tâches pour lui donner un titre. Enregistre le titre vide pour retrouver le séparateur. Enregistrer une tâche ou une note sans texte la supprime. Pour une habitude, vider le nom la supprime à partir du jour choisi et préserve le passé.

La flèche à gauche d’une tâche ou d’une note principale replie ses enfants. Un nouvel appui les réaffiche. Le repli est conservé pendant la navigation dans cet onglet. Il ne modifie ni les données ni les compteurs. Au clavier, utilise **Entrée** ou **Espace** sur la flèche.

Saisir une note par ligne, commencer un titre par `.` et une sous-note par `-`. Une ligne vide insère un espace. Le sélecteur **Réflexion** conserve un texte multiligne en un seul bloc. Un appui long ou **Maj + Espace** ouvre la sélection des notes, tâches et habitudes. Une ligne sélectionnée est cerclée, les autres s’estompent. En la glissant, une étiquette dit où elle arrive : **Dans** ou **Hors de** tel titre. Elle garde son niveau ; aller vers la droite ou la gauche le change, et la poser au centre d’un titre la range dedans. Les flèches du menu, qui gardent la sélection ouverte, ou **Alt + ↑ / ↓** permettent aussi de les déplacer. Glisser vers la gauche marque une note sans déplacer sa ligne. Glisser une note vers la droite la supprime immédiatement. Utiliser **Annuler** ou **Ctrl/Cmd + Z** pour la restaurer. Dans le calendrier sur téléphone, faire glisser une ligne pour déclencher l’action choisie dans les options. Faire glisser le fond de la grille pour se déplacer entre les jours.

## Mises à jour automatiques

La construction Netlify inscrit le même identifiant de commit dans la page et dans `release.json`. Chaque onglet visible vérifie ce fichier toutes les dix minutes et lors du retour au premier plan ou en ligne. Une mise à jour attend la fin de la saisie, de la sélection, d'un export et de toute synchronisation en cours. Les modifications locales sont inscrites dans le journal avant envoi. Un onglet antérieur au déploiement du mécanisme doit être rouvert une fois.

## Ouverture hors ligne

`sw.js` garde une copie complète de l’application par version publiée. La page s’ouvre depuis cette copie, sans attendre le réseau. Quand `release.json` annonce une nouvelle version, sa copie est installée en entier puis la page se recharge toute seule, dès que rien n’est en cours : juste après une publication, l’ancienne version peut donc apparaître quelques secondes. Tout fichier ajouté dans `src/` doit figurer dans la liste `SHELL` (un test le vérifie). La copie n’existe que sur le site publié, là où la construction inscrit l’identifiant du commit.

Sur un appareil déjà connecté, le calendrier s’affiche depuis ses données locales avant la réponse de Firebase. Les modifications sont écrites dans le journal local et ne partent qu’une fois la session confirmée. Si le serveur ne répond pas, la connexion est retentée toute seule. La déconnexion oublie le compte.

## Objectifs et bilans

La vue Habitudes affiche les objectifs du mois. Leur bilan s’ouvre à la première visite après la fin du mois. Un objectif peut être reconduit et rejoint **Réussites** après trois mois consécutifs réussis. Les objectifs de l’année cochés y figurent aussi. La croix d’une réussite la retire de la liste sans toucher à l’objectif ; **Retirées** permet de la remettre. L’apparence, la langue et les couleurs de statut sont propres à ce navigateur.

**☰ → Heures de prière** affiche les cinq prières sur le planning : l’heure dans la marge et un seul fil sur toute la semaine. Cherche ta commune par nom ou code postal (liste officielle geo.api.gouv.fr) ou utilise ta position. Les heures sont calculées sur l’appareil d’après le soleil, avec un angle de 12°, 15° ou 18° pour Fajr et Isha, et chaque prière s’ajuste à la minute pour suivre ta mosquée. Ces réglages restent sur cet appareil. L’API de Mawaqit est privée : l’application n’en reprend aucune donnée.

Dans le bilan de l’année, l’onglet **Notes** s’ouvre sur **Les moments de l’année** : les notes du mois marquées d’un drapeau, que la présentation reprend toutes. Dans un bilan, **Y répondre** ajoute la question et ta réponse aux notes du mois. Les flèches passent au mois ou à l’année d’avant.

Maintiens une ligne pour la sélectionner avec tout ce qui dépend d’elle. Touche-la à nouveau pour ne garder qu’elle. Pour un intervalle, maintiens une deuxième ligne, ou utilise Maj + clic sur ordinateur. Ctrl + clic ajoute une ligne, Ctrl + A prend tout, Suppr supprime et Échap annule. La flèche d’un titre replie uniquement ce qui est indenté dessous ; une ligne non indentée n’en fait pas partie et s’en écarte légèrement.

**☰ → Objectifs de l’année** ouvre une page qui se manie comme les notes, avec les coches des tâches. Touche un objectif pour le valider. Un appui long le sélectionne et affiche les options : modifier, copier, déplacer, indenter, marquer ou supprimer. Un titre ne se marque pas. Fais glisser une ligne sélectionnée pour la déplacer, comme dans les notes, sur deux niveaux. Les balayages suivent tes réglages **Options → Gestes**. Un objectif qui en contient d’autres devient un titre, sans coche et hors du total. **+** ajoute un objectif par ligne, avec `-` et `--` pour les niveaux. La molette des dates change d’année. La même liste, cochable, apparaît dans l’onglet **Détail** du bilan annuel et de celui de décembre.

Le menu **Options** regroupe le thème, huit palettes sombres et huit claires, douze polices, quatre tailles de texte, la langue et les couleurs. La taille s’applique à toute l’application sauf à la présentation, et reste propre à l’appareil. La couleur de réussite s’applique aussi aux boutons principaux et aux graphiques. La dernière pastille ouvre un sélecteur de couleur libre, commun aux jours, aux accents et au studio ; une couleur trop sombre ou trop claire pour être lue est ajustée. Les couleurs choisies pour les jours, les repères dorés et les alertes restent indépendants.

**☰ → Studio OBS** prépare l’habillage de l’émission. Cinq modèles, choisis sur leur miniature et mémorisés sur l’appareil : **Cadre**, **Duo** (grande caméra), **Plein cadre** (le bilan au plus grand), **Flottant** (le bilan posé sur la caméra) et **Agenda** (caméra ronde et liste des mois). Chacun a ses deux scènes, avec le bilan ou caméra seule, exportées en PNG transparents. **Placement dans OBS** donne les positions du modèle choisi (`src/studio-templates.mjs`).

Clique sur le titre du mois ou de l’année pour ouvrir le bilan ; sur téléphone, **☰ → Bilan du mois** l’ouvre aussi, et le bouton Retour ferme la fenêtre ouverte. **Télécharger PNG** enregistre le bilan complet sans les notes. En vue normale, touche les barres ou utilise les flèches du clavier pour consulter les valeurs. **Piste de réflexion** part de ce que montrent les chiffres (`src/insights.mjs`), puis pose deux questions ouvertes qui changent chaque mois, ou quatre pour l’année. La réponse rejoint les notes du mois et la question laisse sa place à la suivante.

**Présentation**, dans le bilan du mois, prépare l’émission. Son déroulé : comment je vais, le plan du mois dernier (la leçon retenue et les objectifs réussis ou ratés), la synthèse, les habitudes, les chiffres, les notes, les photos, ce qui a marché ou non, les réflexions, puis le mois prochain. Rien n’est obligatoire, une page sans donnée est absente, et les tâches n’y figurent jamais. L’épisode de décembre se termine toujours par l’année : la page **Objectifs** montre ceux qui sont accomplis et ceux qui ne le sont pas, avec les objectifs du mois cochés, ou non cochés, trois mois de suite. La page **Avec le recul** montre ce qui est accompli sans avoir été prévu. Quand les lignes sont longues, une page de plus est ajoutée. Les réussites imprévues s’ajoutent à la main dans le formulaire, vingt au plus. En décembre, un seul **brouillon** remplace les trois champs du recul : il aide à préparer ce qui sera dit et ne s’affiche jamais. **Présentation**, dans le bilan annuel, montre directement cette fin d’épisode, sans rien redemander. Les habitudes de l’année ont une barre et un taux par mois, à la même échelle. Les notes marquées comme importantes deviennent **Les moments de l’année**, trois par mois au plus. Les pages s’adaptent à l’écran et les commandes se masquent. Utilise les flèches, les touches Page précédente et Page suivante ou un balayage horizontal pour tourner les pages. Bouge la souris, touche la page ou appuie sur **H** pour afficher les commandes. **Échap** revient au bilan.

Les photos, six par mois au plus, sont réduites à 1600 pixels et restent dans le navigateur (`src/photos.mjs`, IndexedDB) : elles ne sont ni synchronisées ni incluses dans la sauvegarde. Ajoute-les sur l’appareil qui présente l’émission. Le bilan de l’année reprend la première photo de chaque mois.

Pour présenter des anecdotes, sélectionne **Notes** puis **Présenter les notes**, ou ouvre l’onglet **Notes** pendant la présentation. Les notes restent séparées du parcours des statistiques. Chaque réflexion commence sur une nouvelle page. En présentation, **PNG de cette page** exporte uniquement la page visible, y compris si elle contient des notes. Le fichier mesure 1 920 × 1 080 pixels en paysage ou 1 080 × 1 920 en portrait.

- La synthèse compte les validations sur les occurrences prévues, jusqu’à aujourd’hui inclus. Pour une période en cours, la comparaison s’arrête au même jour de la période précédente, ou à son dernier jour si elle est plus courte. Le trait pointillé donne le taux global de cette période précédente.
- Un jour complet comporte au moins une habitude planifiée et toutes ses habitudes sont cochées. Les jours de repos ne cassent pas la série. Les progressions et reculs mis en avant portent sur les habitudes planifiées au moins trois fois dans chaque période comparée.
- Dans l’émission, le mois est comparé au dernier mois renseigné. Tant qu’il n’est pas terminé, l’ancien total est affiché sans écart et les pas sont comparés par jour. Le solde apparaît dès que revenus et dépenses sont remplis.
- La régularité présente les résultats par jour de la semaine. Le trait pointillé indique la moyenne de la période affichée. Après un écart, la reprise correspond à une validation de la même habitude dès l’occurrence prévue suivante. Les deux dates doivent être dans la période et déjà atteintes.
- Chaque tâche et sous-tâche compte une fois. Les titres et séparations sont exclus. Les objectifs en attente sont séparés des objectifs évalués. Un tiret indique qu’aucun taux ne peut être calculé.

Ouvrir `?diagnostic=firebase` depuis un navigateur déjà connecté à HBTRK mesure cinq lectures Firestore du document du compte. Cette page affiche les durées et fonctionne en lecture seule.

## Synchronisation v3

Le document v3 conserve son chemin. Les écritures portent désormais `_writerVersion: 4`. Publier le site **avant** les règles de ce dépôt pour que les nouvelles sessions puissent continuer à écrire. Une fois les règles publiées, chaque nouvelle écriture doit conserver les clés existantes et incrémenter la révision de 1. Les anciens clients restent en lecture seule sur le calendrier. Les opérations hors ligne des anciens onglets sont reprises avec les mêmes contrôles de concurrence lors du passage à la nouvelle application. Le nouveau cache local et les opérations en attente sont distincts de ceux des anciennes pages.


La sauvegarde précédente envoyait l'intégralité de l'état local avec `setDoc`. Une page en retard pouvait donc remplacer les ajouts/validations d'un autre appareil. Les snapshots distants étaient aussi ignorés pendant certaines sauvegardes locales. Il ne suffisait pas de raccourcir le délai d'envoi.

Le nouveau système enregistre immédiatement chaque modification dans un journal local, puis la fusionne avec la version serveur **dans une transaction Firestore**. Chaque champ est comparé à la valeur que l'utilisateur avait réellement vue. Les changements indépendants sont conservés ; les changements concurrents incompatibles ne remplacent pas silencieusement la valeur serveur. Les derniers conflits sont conservés localement et exportables en cliquant sur l'indicateur « À vérifier » (le fichier de récupération décrit les modifications ; ce n'est pas un import HBTRK standard).

- Les opérations non confirmées survivent à la fermeture/reconnexion du navigateur et restent séparées par utilisateur. Ne pas effacer les données du site en présence de changements non sauvegardés.
- Un accusé de réception par flux empêche de rejouer deux fois une opération après une coupure. Les reçus ne doivent pas être supprimés arbitrairement : un appareil peut revenir après une longue période hors ligne.
- Les changements distants sont reçus en temps réel et les opérations locales encore en attente sont réappliquées par-dessus.
- Les habitudes ont désormais un identifiant stable : leur renommage n'efface pas des validations réalisées ailleurs.
- Le menu de sélection peut dupliquer les tâches au lendemain. Les copies commencent au statut « À faire » et les sous-tâches suivent leur tâche parente lorsque celle-ci est sélectionnée.
- Les simples confirmations de sauvegarde ne reconstruisent pas toute la vue.

### Stockage et synchronisation

Le calendrier reste dans `fourpill-v3` avec le contrat d’écriture v4. Aucune réimportation ni publication de règles supplémentaire n’est nécessaire pour un compte déjà en v4. La première modification effective compacte les tâches et les habitudes. Les sauvegardes JSON et le journal hors ligne conservent le format complet.

- `src/firestore-storage.mjs` retire les valeurs par défaut que les lecteurs v4 savent rétablir. Il garde les périodes historiques et les liens imbriqués dans les champs de compatibilité. Les identifiants de report existants restent explicites.
- `src/sync-model.mjs` lit le calendrier et le reçu en parallèle dans la même transaction. Il envoie la révision et les champs modifiés. Une coche met à jour la journée, une note mensuelle son mois, un pointage son enregistrement. Les listes de tâches et d’habitudes restent des tableaux, donc une modification de leur contenu réécrit le tableau concerné. Les suppressions du dernier élément vident explicitement le champ. Un remplacement complet du champ est utilisé pour les clés complexes et les modifications de plus de 64 entrées.
- `src/sync-client.mjs` vérifie la taille avant d’ajouter une opération au journal. Le seuil prudent de 1 000 000 octets s’appuie sur le [calcul de taille Firestore](https://firebase.google.com/docs/firestore/storage-size). Réduire les données reste possible au-dessus du seuil. Si un autre appareil a rempli le document entre-temps, la transaction conserve la version serveur et le lot refusé est récupérable via « À vérifier ».
- Le reçu et le calendrier restent atomiques. Le retour de transaction et l’écoute temps réel peuvent confirmer la même révision dans les deux ordres. Une révision v4 déjà confirmée ne déclenche pas une seconde écriture du cache.

Le test `node --test scripts/sync.test.mjs` fournit une mesure reproductible sur 2 000 tâches synthétiques. Il compare la taille estimée des champs avant et après compactage et la taille JSON du correctif transmis au SDK. Ces chiffres excluent les index, le protocole réseau et le reçu. Les lectures continuent à charger le document entier et le nombre d’opérations facturables par transaction reste inchangé.

### Consommation Firestore

Chaque envoi coûte deux lectures, deux écritures et une lecture d’écoute, quel que soit le nombre de coches. Les coches sont donc regroupées : l’envoi part 1,5 s après la dernière, au plus tard 6 s après la première, et immédiatement si la page est masquée ou fermée. Le journal local reste écrit à chaque geste. Une page masquée depuis 5 minutes arrête son écoute et la reprend au retour. En cas de quota épuisé ou de droits refusés, les nouvelles tentatives s’espacent de 1 à 15 minutes. Un second onglet ouvert n’envoie qu’en secours, 6 s plus tard.

L’application lit un document par son chemin et ne fait aucune requête. Les index automatiques sont donc inutiles, et Firestore limite un document à 40 000 entrées. `docs/firestore.indexes.json` les désactive. Le publier une fois, avec un compte autorisé : `npm run deploy:indexes`. Les données ne changent pas.

**Options → Données → Stockage estimé** montre la place occupée. Dès qu’il existe des tâches antérieures à l’année dernière, **Archiver** exporte une sauvegarde complète puis, une fois le fichier vérifié par toi, les retire du calendrier.

### Emplacements Firestore et droits d'accès

Tous les documents restent sous `users/{uid}/data/` et ne doivent être accessibles qu'à l'utilisateur authentifié dont `request.auth.uid == uid` :

| Document | Utilisation |
| --- | --- |
| `fourpill` | Ancienne version, lue uniquement lors de la migration ; le nouveau code ne la modifie pas. |
| `fourpill-v3` | Données courantes, lecture et écriture transactionnelle. |
| `sync-v3-migration` | Marqueur de migration, lecture et création transactionnelle. |
| `sync-v3-{identifiant}` | Reçu d'opérations, lecture et écriture transactionnelle. |

Le [fichier complet de règles HBTRK](docs/firestore-hbtrk.rules) remplace les anciennes règles du projet **`habit-8d57f`**. Il contient déjà `rules_version`, `service cloud.firestore` et tous les blocs nécessaires : copier **tout le fichier**, sans l'insérer dans les anciennes règles. Il autorise uniquement le propriétaire des documents, jamais un autre utilisateur ni un visiteur non connecté.

La cause du blocage à la connexion a été confirmée avec les bonnes règles : la condition `docId == "fourpill"` refuse la lecture de `fourpill-v3` et empêche la transaction de migration, ainsi que les reçus nécessaires aux sauvegardes. La configuration fournie correspond au bon projet. Changer la clé API, installer un SDK plus récent ou recharger automatiquement la page ne corrige pas ce refus d'accès.

### Publier les règles (nécessaire pour rétablir la synchronisation)

Dans Firebase → projet `habit-8d57f` → Firestore Database → Règles, remplacer le contenu par le fichier complet puis **Publier**. Le fichier `firebase.json` permet aussi un déploiement limité aux règles, sans modifier l'hébergement Netlify :

```powershell
firebase login:add
npm run deploy:rules -- --account upsylone.gravit@gmail.com
```

Utiliser un compte disposant des droits de publication sur `habit-8d57f` ; l'adresse ci-dessus est celle associée au projet dans la configuration fournie, mais ce paramètre public ne garantit pas ses droits administrateur. Le compte CLI `naim.benkherouf@gmail.com` a reçu un refus HTTP 403. Les fichiers du dépôt ne changent pas les règles en ligne à eux seuls : un `acp` / déploiement Netlify **ne publie pas les règles Firestore**.

Après publication, utiliser « Réessayer » dans HBTRK, ou recharger les pages PC et téléphone **sans effacer les données du site**. Les tentatives de reconnexion automatiques utilisent les nouvelles règles dès leur propagation. Le premier accès migre les données serveur existantes vers v3, sans remplacer le document historique par un cache local.

Une erreur de permission conserve le journal local et affiche maintenant une explication visible avec un bouton Réessayer. Elle ne déclenche jamais de retour à une sauvegarde complète non protégée. Sans première lecture réussie ni cache vérifié, Home/Day restent sur un état de connexion explicite et l'ajout/import/export sont désactivés, plutôt que d'afficher ou exporter un faux calendrier vide. Une copie locale existante reste utilisable et exportable.

La migration lit la version serveur dans une transaction, une seule fois, et conserve l'ancien document. Une migration déjà effectuée n'est pas rejouée si le nouveau document disparaît. Les nouvelles règles interdisent aussi les écritures sur l'ancien `fourpill` pour qu'une vieille page ne puisse plus écraser la source de migration. Les anciennes pages encore ouvertes doivent donc être rechargées. Leurs changements restés uniquement dans l'ancien cache ne sont **pas** fusionnés automatiquement.

Avant cette première mise à jour, exporter une sauvegarde depuis chaque appareil contenant des changements à garder. L'ancien cache IndexedDB n'est ni effacé ni rejoué automatiquement, car il pourrait contenir des écritures complètes périmées. Les données déjà écrasées avant le correctif ne sont récupérables que depuis un export, une autre copie intacte ou une sauvegarde serveur existante. Revenir à un ancien déploiement ne constitue pas un rollback des données v3.

### Indicateur et annulation

« Sauvegardé » signifie que le serveur a confirmé les opérations. « Sauvegarde… » signifie qu'elles sont conservées localement mais encore en attente du serveur. « Hors ligne » / « Erreur sync » signalent un envoi non confirmé ; l'envoi est retenté automatiquement. Si le stockage local est indisponible ou plein, l'application refuse le changement et l'indique, plutôt que de prétendre l'avoir sauvegardé.

Le bouton ↶ du header (ou Ctrl/Cmd + Z hors des champs de saisie) annule la dernière action locale. L'historique reste sur l'appareil, limité à 20 actions et environ 250 000 caractères JSON ; les gros imports peuvent dépasser ce budget et ne pas être annulables. Il restaure uniquement les éléments concernés, jamais une ancienne copie complète qui écraserait les changements d'un autre appareil. Un conflit d'annulation est signalé et conservé pour récupération.

### Validation

`npm run test:ui` rejoue dans un navigateur Chromium installé (Chrome, Edge ou Brave, sans fenêtre et avec un profil temporaire) les gestes qu’un test unitaire ne voit pas : retour, présentation dans les deux sens, colonne de droite, balayages, tutoriel.

`npm test` couvre les transactions concurrentes, un téléphone en retard, les modifications hors ligne, les fermetures/réouvertures, les accusés perdus, plusieurs onglets, les conflits, les reports, l'archivage, les imports/exports et l'annulation. Le banc de tests simule les réessais de transaction avec le même code de fusion que l'application ; ce n'est pas un test de l'émulateur ni du projet Firebase réel.

Pour vérifier réellement la compilation et l'application des règles avec l'émulateur officiel Firestore (Java 21+ et Firebase CLI nécessaires) :

```powershell
npm run test:rules
```

Ces tests utilisent exclusivement `127.0.0.1` et le projet fictif `demo-hbtrk`, sans compte Firebase ni données réelles. Ils reproduisent le refus des anciennes règles, vérifient la migration avec les fonctions de production, puis les modifications PC/téléphone, les reçus anti-rejeu, les nouveaux comptes, la protection de l'ancien document et le refus des accès non autorisés. Le test ne peut pas cibler le serveur de production.

Après validation des règles et déploiement, vérifier avec un compte de test sur deux appareils : laisser le téléphone ouvert, ajouter/cocher sur PC, modifier un autre élément sur téléphone ; les deux résultats doivent rester présents. Refaire avec le téléphone hors ligne puis reconnecté, et avec un onglet fermé juste après une modification. Attendre « Sauvegardé » et recharger les deux côtés pour confirmer la persistance serveur.

Références : [transactions Firestore](https://firebase.google.com/docs/firestore/manage-data/transactions), [cache hors ligne et dernière écriture gagnante](https://firebase.google.com/docs/firestore/manage-data/enable-offline).

## Fichiers volumineux

L’ancien APK Android et la source PSD sont conservés dans le commit `9821868`. Le site s’installe désormais depuis le navigateur (`manifest.webmanifest`), sans APK. L’icône et le manifeste aux couleurs du thème viennent de `netlify/functions/icon.mjs` (`/icons/theme/…`), que `scripts/serve.mjs` sert aussi en local. Sur iPhone, l’icône est celle du thème au moment de l’ajout. Pour limiter le poids d’un nouveau clone sans récupérer les anciennes versions, utilise `git clone --depth 1 https://github.com/NaimBenk/HBTRKR.git`.
