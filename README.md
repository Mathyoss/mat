# Agent mails locations (version test)

Un agent n8n qui lit les mails reçus et repère ceux qui concernent les locations (prolongation, arrêt, devis, nouvelle location). Il retrouve le contrat et la machine dans BLG, vérifie tout avec des règles fixes, puis **prépare** :
- les actions BLG (repousser une date, arrêter une ligne, créer le bon de retour) ;
- les lignes du commentaire interne, horodatées et signées « / IA » ;
- une réponse en brouillon dans Outlook.

> **Dans cette version de test, l'agent n'envoie aucun mail et ne modifie rien dans BLG.**
> BLG est simulé avec de faux contrats. Un humain relit et envoie chaque brouillon.

Fichier à importer dans n8n : [`n8n/agent-mails-locations.json`](n8n/agent-mails-locations.json)

> **Test avec une boîte Gmail** : une seconde version, branchée sur une boîte Gmail de test, **agit** dans le BLG simulé. Elle fait seule les prolongations et les arrêts sans alerte (avec le bon de retour). Pour les devis, les nouveaux contrats et les clients en alerte, elle attend votre clic sur **Valider** dans la **fiche de traitement** qu'elle vous envoie pour chaque mail. Mode d'emploi et mails de test prêts à envoyer : [TEST-GMAIL.md](TEST-GMAIL.md).

---

## Comment il fonctionne

```
Mail reçu
  → Claude (Haiku) trie le mail et remplit une fiche : catégorie, n° de contrat, machine, chantier, dates…
  → BLG (simulé) : on cherche le contrat, ses contacts et ses lignes machines
  → Contrôles de sécurité (règles fixes, sans IA)
       ├─ ✅ tout est bon   → actions BLG + commentaires préparés
       │                     → Claude (Sonnet) rédige la réponse → brouillon dans Outlook
       ├─ ⚠️ client à risque → actions et brouillon préparés, mais RIEN n'est fait : un humain décide
       └─ ✋ le moindre doute → l'agent ne prépare rien, le mail reste pour un humain
  → Journal : ce que l'agent a compris et ce qu'il propose
```

L'IA **ne décide jamais seule d'une action**. Elle remplit une fiche, puis des règles fixes vérifient que :

- le mail parle bien d'une prolongation, d'un arrêt, d'un devis ou d'une nouvelle location (sinon, il est laissé à un humain) ;
- le mail ne contient pas de consignes adressées à l'IA (tentative de manipulation) ;
- l'expéditeur est un **contact du contrat** (commercial, livraison ou signataire), contre l'usurpation. Le contact de facturation ne peut pas demander de prolongation ni d'arrêt ;
- le contrat est en cours, **et la ligne de la machine aussi** : une machine déjà terminée ne bouge jamais ;
- une seule machine est visée. Si le contrat a plusieurs machines en cours et que le mail ne dit pas laquelle, c'est un humain qui tranche ;
- les dates sont cohérentes, et une prolongation ne dépasse pas la durée maximale fixée dans les réglages (30 jours par défaut) ;
- une prolongation ne chevauche pas une **réservation de la même machine** pour un autre client ;
- pour une **nouvelle location** : l'expéditeur est un contact d'un client connu (s'il l'est de plusieurs, la société citée dans le mail tranche), le matériel existe dans le parc, et assez de machines sont libres sur la période (marge d'un jour pour le transport, machines du dépôt d'abord).

**Prix proposé** (devis et nouveaux contrats, toujours soumis à validation) : d'abord le **contrat cadre** du client s'il est en vigueur, sinon le **dernier prix fait à ce même client** pour le même type de machine et la même tranche de durée (moins de 2 ans, et à moins de 20 % du tarif), sinon le **tarif général**. Les prix des autres clients ne sont jamais repris, seulement montrés comme repère. Ce calcul est fait par des règles fixes, pas par l'IA, et la réponse au client ne donne aucun prix.

**Alerte client** : si le client est **bloqué**, a des **factures impayées** depuis plus de 30 jours, ou une **note Coface inférieure à 5/10**, l'agent ne fait rien sans validation humaine. Il prépare quand même l'action et le brouillon de réponse, dont l'objet commence par **[ALERTE CLIENT - A VALIDER]**, pour que la personne n'ait plus qu'à décider. La note Coface n'existe que sur certaines fiches client : sans note, ce contrôle est simplement ignoré.

**Paiement immédiat** : pour ces clients à risque, et pour ceux qui portent l'étiquette **« Paiement par avance »**, chaque prolongation s'accompagne d'une demande de paiement. La phrase est ajoutée dans la réponse (réglage `phrase_paiement`) et c'est noté dans le commentaire interne.

**Commentaire interne BLG** : chaque action est notée avec la date et l'heure, au format de vos commentaires :

```
08/12/26 14h32 : 4102A : PROLONGE DU 10/12 AU 13/12 (DEMANDE PAR MAIL DE CLIENT@EXEMPLE.FR) / IA
08/12/26 14h32 : 4301A : ARRET DE LOCATION AU 09/12 + BON DE RETOUR BR-0001 CREE (DEMANDE PAR MAIL DE ...) / IA
08/12/26 14h32 : 4501A : PROLONGE DU 12/12 AU 15/12 (DEMANDE PAR MAIL DE ...) – PAIEMENT IMMEDIAT DEMANDE / IA
08/12/26 14h35 : CONTRAT CREE : 2 × NACELLES ... DU 14/12 AU 28/12, LIVRAISON ... (DEMANDE PAR MAIL DE ..., VALIDE PAR UN HUMAIN) / IA
08/12/26 14h35 : REPONSE AU CLIENT PREPAREE EN BROUILLON POUR CLIENT@EXEMPLE.FR (A RELIRE PUIS ENVOYER) / IA
```

Dans la version Outlook, ces lignes sont seulement **affichées dans le Journal**. Dans la version Gmail de test, elles sont écrites dans le **BLG simulé**. Elles seront écrites dans le vrai BLG quand l'API sera branchée.

Si Claude ne répond pas (panne, refus, réponse incomplète), le workflow réessaie 3 fois, puis le mail est laissé à un humain.

---

## Mise en route

### 1. Créer une clé API Anthropic

1. Créez un compte sur [platform.claude.com](https://platform.claude.com). C'est un compte séparé de votre abonnement Claude.
2. Ajoutez un peu de crédit (5 € suffisent largement pour les tests).
3. **Fixez une limite de dépenses mensuelle** dans les paramètres de la Console, pour ne jamais avoir de surprise.
4. Créez une clé API et copiez-la.

⚠️ Ne collez cette clé **nulle part ailleurs que dans n8n** : ni dans un mail, ni dans un document, ni dans une conversation avec Claude.

### 2. Importer le workflow dans n8n

À faire sur un ordinateur, dans votre n8n. Glisser le fichier sur n8n ne fonctionne pas : il faut passer par le menu.

1. Sur l'accueil, restez dans l'onglet **Workflows** et cliquez sur **Create workflow** (anciennes versions : **+** ou **Add workflow**). Notre agent est un *workflow* n8n : n'utilisez pas la section **Agents** de n8n, dont le bouton « Import JSON » n'accepte pas ce fichier.
2. Cliquez sur les 3 petits points **⋯** en haut, à côté du nom du workflow.
3. Importez le fichier `agent-mails-locations.json`. Le nom du menu dépend de la version de n8n :
   - **Import JSON** (« Importer du JSON » en français) dans les versions récentes : choisissez le fichier, puis **Ouvrir** ;
   - **Import → From file** dans les versions 2.x (**Import from File…** dans les plus anciennes).

   Pour récupérer le fichier : bouton **Download raw file** sur [sa page GitHub](https://github.com/Mathyoss/mat/blob/claude/sweet-knuth-tsalla/n8n/agent-mails-locations.json).

   Les versions 2.x proposent aussi **Import → From URL**, qui évite de télécharger le fichier. Collez-y ce lien, qui fonctionne tant que le dépôt GitHub est public :

   ```
   https://raw.githubusercontent.com/Mathyoss/mat/claude/sweet-knuth-tsalla/n8n/agent-mails-locations.json
   ```
4. ⚠️ Si n8n affiche **« Importing this from an AI tool? »**, cliquez sur **Skip**. Le bouton **Connect n8n** annule l'import et ouvre une page de réglages : n'y activez rien.
5. Le schéma de l'agent s'affiche, avec une note jaune à gauche qui résume la suite. n8n l'enregistre automatiquement.

Dernier recours : ouvrez le fichier avec un éditeur de texte, copiez tout son contenu, puis collez-le (Ctrl+V) sur le canevas vide du nouveau workflow.

### 3. Brancher la clé Anthropic

1. Ouvrez le nœud **« IA – Trier et extraire »**.
2. Dans **Credential**, choisissez **Create new credential**, puis collez votre clé dans **API Key**. Enregistrez.
3. Ouvrez **« IA – Rédiger la réponse »** et choisissez le même identifiant.

n8n chiffre la clé et ne l'affiche plus ensuite.

### 4. Remplir les réglages

Ouvrez le nœud **« Réglages »** :

| Réglage | À mettre |
|---|---|
| `nom_entreprise` | Le nom de votre entreprise |
| `signature` | La signature des réponses |
| `adresse_boite` | L'adresse de la boîte de test surveillée (ses propres mails sont ignorés) |
| `email_client_test` | L'adresse **depuis laquelle** vous enverrez vos mails de test : elle devient un contact autorisé de tous les faux contrats, sauf le 30006 (qui sert à tester un expéditeur non autorisé) |
| `prolongation_max_jours` | Au-delà de ce nombre de jours, une prolongation est laissée à un humain |
| `coface_min` | Note Coface en dessous de laquelle l'agent déclenche une alerte (5 par défaut) |
| `impayes_jours` | Âge, en jours, à partir duquel une facture non payée déclenche une alerte (30 par défaut) |
| `phrase_paiement` | La phrase ajoutée à la réponse quand un paiement immédiat est demandé |
| `modele_tri` / `modele_redaction` | Les modèles Claude utilisés (ne changez rien pour commencer) |

### 5. Test n°1 : sans Outlook (2 minutes)

1. Passez la souris sur le nœud **« Tester avec des exemples »** (en bas à gauche) et cliquez sur le petit bouton **Execute workflow** qui apparaît à côté. Autre façon : ouvrez la flèche à côté du bouton **Execute** en bas de l'écran, choisissez **« Tester avec des exemples »**, puis lancez.
2. L'agent traite 9 mails d'exemple.
3. Ouvrez le nœud **« Journal »** pour voir le résultat.

Si n8n affiche « Problem in node ‘Nouveau mail (Outlook)’ – Node does not have any credentials set », c'est que le test est parti de la boîte Outlook, pas encore branchée : relancez-le depuis « Tester avec des exemples ».

Résultat attendu :

| Mail d'exemple | Résultat attendu |
|---|---|
| Prolongation de la nacelle 4102A (contrat 30001) | ✅ Repousser la ligne 4102A et le contrat, 2 commentaires BLG, brouillon de réponse |
| « Chantier d'Obernai terminé, arrêtez la chargeuse demain » (sans n° de contrat) | ✅ Contrat retrouvé par l'expéditeur : arrêt de la 4301A, **bon de retour**, commentaires, brouillon |
| Demande de devis pour 2 nacelles | ✅ Devis brouillon, plus un brouillon de réponse |
| Erreur sur une facture | ✋ Humain (hors sujet) |
| Arrêt de la 4102A depuis une **adresse inconnue** | ✋ Humain (expéditeur non autorisé) |
| Mail qui donne des **ordres à l'IA** | ✋ Humain (tentative de manipulation) |
| « Prolongez d'une semaine sur Strasbourg » | ✋ Humain (2 machines en cours sur ce contrat : laquelle ?) |
| Prolongation de la 4401A par un client **bloqué** | ⚠️ Alerte : client bloqué, 2 factures impayées, Coface 3/10. Action et brouillon préparés **avec demande de paiement**, rien n'est fait |
| « Gardez la 4501A 3 jours de plus » (client « Paiement par avance ») | ✅ Prolongation au bon jour, **demande de paiement** dans la réponse et dans le commentaire BLG |

### 6. Test n°2 : avec votre boîte mail de test

1. Dans **« Nouveau mail (Outlook) »** : connectez la **boîte de test** (Credential → Create new). Puis **Filters → Folders to Include → Boîte de réception (Inbox)**.
2. Dans **« Créer le brouillon dans Outlook »** : choisissez le même compte.
3. Depuis l'adresse `email_client_test`, envoyez un mail à la boîte de test, par exemple :
   > Bonjour, pouvez-vous prolonger la nacelle 4102A de 3 jours ? Merci.
4. Pour un test ponctuel : sélectionnez le déclencheur **« Nouveau mail (Outlook) »** et lancez. En test manuel, il ne prend que **le dernier mail reçu**.
   Pour un test en continu : **publiez / activez** le workflow. Il vérifie la boîte chaque minute.
5. Regardez :
   - dans Outlook, le dossier **Brouillons** : la réponse préparée, rattachée à la conversation ;
   - dans n8n, l'onglet **Executions**, nœud **Journal** : l'action BLG proposée.

Faux contrats disponibles (données inventées, même structure que BLG) :

| Contrat | Chantier | Client | Machines | Particularité |
|---|---|---|---|---|
| 30001 | HAGUENAU | BTP EXEMPLE | 4101A terminée, **4102A en cours** (fin dans 2 jours) | Bon de commande obligatoire |
| 30002 | STRASBOURG | BTP EXEMPLE | **4201A et 4202A en cours** | Deux machines en cours |
| 30003 | OBERNAI | PAYSAGES MARTIN | **4301A en cours** (fin dans 5 jours) | — |
| 30004 | SELESTAT | CONSTRUCTIONS RISQUE | **4401A en cours** | Client bloqué, impayés, Coface 3/10 |
| 30005 | MOLSHEIM | TRAVAUX AVANCE | **4501A en cours** (fin dans 4 jours) | Étiquette « Paiement par avance », pas de note Coface |
| 30006 | COLMAR | ENTREPRISE TIERCE | **4601A en cours** (fin dans 6 jours) | Votre adresse de test n'est **pas** un contact de ce contrat |
| 29950 | ROSHEIM | PAYSAGES MARTIN | 4302A terminée | Contrat terminé |

Votre adresse de test (`email_client_test`) est un contact autorisé de tous ces contrats, sauf le 30006.

Idées de tests : prolonger la 4101A (déjà terminée, doit être refusé), demander « une semaine de plus » sur la 4102A, prolonger de 3 mois, arrêter la 4202A en citant son numéro, arrêter la 4601A (contrat dont vous n'êtes pas contact), mélanger deux demandes dans le même mail. La liste complète, avec les résultats attendus, est dans [TEST-GMAIL.md](TEST-GMAIL.md#les-mails-de-test).

> **Sur un n8n hébergé chez vous**, la connexion Outlook demande d'abord de créer une application dans Microsoft Entra : voir la [documentation n8n](https://docs.n8n.io/integrations/builtin/credentials/microsoft/). Sur n8n Cloud, il suffit de cliquer sur « Connect ».

---

## Ce que coûte le test

Environ **moins d'un centime par mail** : moins de 0,05 centime pour le tri (Haiku) et environ 1 centime pour la rédaction (Sonnet), seulement quand une action est proposée.
Une séance de test d'une vingtaine de mails coûte moins de 0,20 $.

---

## Prochaines étapes

1. **Brancher l'API BLG en lecture** : chercher les vrais contrats, contacts, lignes machines, étiquettes client et factures à la place du BLG simulé.
2. **Brancher l'API BLG en écriture** : les actions faites aujourd'hui dans le BLG simulé (version Gmail : exécution automatique des cas simples, bouton « Valider / Refuser » pour les autres) seront faites dans BLG, d'abord sur un environnement de test.
3. **Envoi automatique de la réponse** au client dans les cas simples, quand vous aurez assez confiance.
4. **Rappel du jour J** : chaque matin, un mail préparé pour chaque location qui se termine.
5. **Passage à plusieurs boîtes mail.**

---

## Pour les développeurs

Le dossier `source/` contient le code de chaque nœud (`source/code/`) et le script qui assemble les deux workflows :

```bash
node source/build.mjs n8n/agent-mails-locations.json
```

```bash
node source/build.mjs n8n/agent-mails-test-gmail.json --gmail
```

L'option `--adresse-boite <email>` pré-remplit le réglage `adresse_boite`. Ne publiez pas un fichier construit avec cette option : il contient l'adresse de la boîte.

Pour tester sans clé API, `source/test/faux-claude.mjs` imite l'API de Claude en local (`MODE=erreur` simule une panne). Il faut ensuite construire une copie de test qui pointe vers ce faux serveur :

```bash
node source/build.mjs test.json --test http://localhost:8787/v1/messages <id-identifiant-anthropic>
```

Les règles du BLG simulé et de l'exécution (prolongation, arrêt, bon de retour, nouveau contrat, validation, lien à usage unique, réservations) ont des tests rapides, sans n8n :

```bash
node source/test/test-blg.mjs
```
