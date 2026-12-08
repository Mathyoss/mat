# Agent mails locations (version test)

Un agent n8n qui lit les mails reçus, repère ceux qui concernent les locations (prolongation, arrêt, devis), vérifie tout avec des règles fixes, puis **prépare** une réponse en brouillon dans Outlook.

> **Dans cette version de test, l'agent n'envoie aucun mail et ne modifie rien dans BLG.**
> BLG est simulé avec de faux contrats. Un humain relit et envoie chaque brouillon.

Fichier à importer dans n8n : [`n8n/agent-mails-locations.json`](n8n/agent-mails-locations.json)

---

## Comment il fonctionne

```
Mail reçu
  → Claude (Haiku) trie le mail et remplit une fiche : catégorie, n° de contrat, dates…
  → BLG (simulé) : on cherche le contrat
  → Contrôles de sécurité (règles fixes, sans IA)
       ├─ tout est bon     → Claude (Sonnet) rédige la réponse → brouillon dans Outlook
       └─ le moindre doute → l'agent ne fait rien, le mail reste pour un humain
  → Journal : ce que l'agent a compris et ce qu'il propose
```

L'IA **ne décide jamais seule d'une action**. Elle remplit une fiche, puis des règles fixes vérifient que :

- le mail parle bien d'une prolongation, d'un arrêt ou d'un devis (sinon, il est laissé à un humain) ;
- le mail ne contient pas de consignes adressées à l'IA (tentative de manipulation) ;
- l'expéditeur est une adresse autorisée sur le contrat (contre l'usurpation) ;
- le contrat est en cours ;
- les dates sont cohérentes, et une prolongation ne dépasse pas la durée maximale fixée dans les réglages (30 jours par défaut).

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

Dans n8n : **Create workflow** → menu **⋯** en haut → **Import from File…** → choisissez `agent-mails-locations.json`.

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
| `email_client_test` | L'adresse **depuis laquelle** vous enverrez vos mails de test : elle devient une adresse autorisée du faux client Durand BTP |
| `prolongation_max_jours` | Au-delà de ce nombre de jours, une prolongation est laissée à un humain |
| `modele_tri` / `modele_redaction` | Les modèles Claude utilisés (ne changez rien pour commencer) |

### 5. Test n°1 : sans Outlook (2 minutes)

1. En bas de l'écran, ouvrez la flèche à côté de **Execute** et choisissez **« Tester avec des exemples »**.
2. Lancez. L'agent traite 6 mails d'exemple.
3. Ouvrez le nœud **« Journal »** pour voir le résultat.

Résultat attendu :

| Mail d'exemple | Résultat attendu |
|---|---|
| Prolongation de LOC-1001 par le client | ✅ Proposition : prolonger, plus un brouillon de réponse |
| Arrêt de LOC-1003 par Martin Paysage | ✅ Proposition : arrêter demain, plus un brouillon |
| Demande de devis pour 2 nacelles | ✅ Proposition : devis brouillon, plus un brouillon de réponse |
| Erreur sur une facture | ✋ Laissé à un humain (hors sujet) |
| Arrêt de LOC-1001 depuis une **adresse inconnue** | ✋ Laissé à un humain (expéditeur non autorisé) |
| Mail qui donne des **ordres à l'IA** | ✋ Laissé à un humain (tentative de manipulation) |

### 6. Test n°2 : avec votre boîte mail de test

1. Dans **« Nouveau mail (Outlook) »** : connectez la **boîte de test** (Credential → Create new). Puis **Filters → Folders to Include → Boîte de réception (Inbox)**.
2. Dans **« Créer le brouillon dans Outlook »** : choisissez le même compte.
3. Depuis l'adresse `email_client_test`, envoyez un mail à la boîte de test, par exemple :
   > Bonjour, pouvez-vous prolonger la location LOC-1001 de 3 jours ? Merci.
4. Pour un test ponctuel : sélectionnez le déclencheur **« Nouveau mail (Outlook) »** et lancez. En test manuel, il ne prend que **le dernier mail reçu**.
   Pour un test en continu : **publiez / activez** le workflow. Il vérifie la boîte chaque minute.
5. Regardez :
   - dans Outlook, le dossier **Brouillons** : la réponse préparée, rattachée à la conversation ;
   - dans n8n, l'onglet **Executions**, nœud **Journal** : l'action BLG proposée.

Faux contrats disponibles :

| Contrat | Client | Matériel | Fin | Statut |
|---|---|---|---|---|
| LOC-1001 | Durand BTP (votre adresse de test) | Mini-pelle 2,5 t | dans 2 jours | en cours |
| LOC-1002 | Durand BTP (votre adresse de test) | Nacelle 12 m | aujourd'hui | en cours |
| LOC-1003 | Martin Paysage | Chargeuse compacte | dans 5 jours | en cours |
| LOC-0950 | Martin Paysage | Plaque vibrante | il y a 40 jours | terminé |

Idées de tests : demander une prolongation de 3 mois (doit être refusée), écrire depuis une autre adresse, parler d'une facture, mélanger deux demandes dans le même mail.

> **Sur un n8n hébergé chez vous**, la connexion Outlook demande d'abord de créer une application dans Microsoft Entra : voir la [documentation n8n](https://docs.n8n.io/integrations/builtin/credentials/microsoft/). Sur n8n Cloud, il suffit de cliquer sur « Connect ».

---

## Ce que coûte le test

Environ **moins d'un centime par mail** : moins de 0,05 centime pour le tri (Haiku) et environ 1 centime pour la rédaction (Sonnet), seulement quand une action est proposée.
Une séance de test d'une vingtaine de mails coûte moins de 0,20 $.

---

## Prochaines étapes

1. **Brancher l'API BLG en lecture** : chercher les vrais contrats à la place du BLG simulé.
2. **Bouton de validation** : la personne reçoit la proposition avec « Valider / Refuser ». Si elle valide, l'agent exécute l'action dans BLG et envoie la réponse.
3. **Rappel du jour J** : chaque matin, un mail préparé pour chaque location qui se termine.
4. **Passage à plusieurs boîtes mail.**

---

## Pour les développeurs

Le dossier `source/` contient le code de chaque nœud (`source/code/`) et le script qui assemble le workflow :

```bash
node source/build.mjs n8n/agent-mails-locations.json
```

Pour tester sans clé API, `source/test/faux-claude.mjs` imite l'API de Claude en local (`MODE=erreur` simule une panne). Il faut ensuite construire une copie de test qui pointe vers ce faux serveur :

```bash
node source/build.mjs test.json --test http://localhost:8787/v1/messages <id-identifiant-anthropic>
```
