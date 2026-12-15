// Assemble le workflow n8n à partir des fichiers de code.
// Usage : node build.mjs <sortie.json> [--gmail] [--adresse-boite <email>]
//                        [--test <url_api_simulee> <id_identifiant_anthropic> [<id_identifiant_gmail>]]
//   --gmail          : version « boîte Gmail de test » (sinon : version Outlook)
//   --adresse-boite  : pré-remplit le réglage adresse_boite (pour une copie personnelle, à ne pas publier)
//   --test           : copie de test locale qui appelle un faux serveur Claude
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ici = dirname(fileURLToPath(import.meta.url));
const code = (f) => readFileSync(join(ici, 'code', f), 'utf8');
const uuid = (s) => {
  const h = createHash('sha256').update(s).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

const args = process.argv.slice(2);
const sortie = args[0];
const gmail = args.includes('--gmail');
const iAdresse = args.indexOf('--adresse-boite');
const adresseBoite = iAdresse !== -1 ? args[iAdresse + 1] : '';
const iTest = args.indexOf('--test');
const modeTest = iTest !== -1;
const [urlTest, idCredTest, idCredGmailTest] = modeTest ? args.slice(iTest + 1, iTest + 4) : [];
if (!sortie || sortie.startsWith('--') || (modeTest && (!urlTest || !idCredTest))) {
  console.error('Usage : node build.mjs <sortie.json> [--gmail] [--adresse-boite <email>] [--test <url> <id_anthropic> [<id_gmail>]]');
  process.exit(1);
}

const CHEMIN_FORMULAIRE = 'validation-agent-mails';
const credAnthropic = modeTest ? { anthropicApi: { id: idCredTest, name: 'Anthropic (test local)' } } : undefined;
const credGmail = modeTest && idCredGmailTest ? { gmailOAuth2: { id: idCredGmailTest, name: 'Gmail (test local)' } } : undefined;

// Un nœud Code peut réunir plusieurs fichiers (les bibliothèques d'abord) et des constantes
// fixées à la construction (par exemple : cette version exécute-t-elle les actions BLG ?).
function noeudCode(nom, fichiers, position, parItem = false, constantes = {}) {
  const entete = Object.entries(constantes).map(([k, v]) => `const ${k} = ${JSON.stringify(v)}; // fixé à la construction du workflow\n`).join('');
  const source = entete + [].concat(fichiers).map(code).join('\n');
  return {
    parameters: { ...(parItem ? { mode: 'runOnceForEachItem' } : {}), jsCode: source },
    id: uuid(nom),
    name: nom,
    type: 'n8n-nodes-base.code',
    typeVersion: 2,
    position,
  };
}

function noeudClaude(nom, position) {
  const n = {
    parameters: {
      method: 'POST',
      url: "={{ $('Réglages').first().json.api_url }}",
      authentication: 'predefinedCredentialType',
      nodeCredentialType: 'anthropicApi',
      sendHeaders: true,
      specifyHeaders: 'json',
      jsonHeaders: '={{ JSON.stringify($json.entetes) }}',
      sendBody: true,
      specifyBody: 'json',
      jsonBody: '={{ JSON.stringify($json.requete_ia) }}',
      options: { timeout: 120000 },
    },
    id: uuid(nom),
    name: nom,
    type: 'n8n-nodes-base.httpRequest',
    typeVersion: 4.2,
    position,
    retryOnFail: true,
    maxTries: 3,
    waitBetweenTries: 5000,
    onError: 'continueRegularOutput',
  };
  if (credAnthropic) n.credentials = credAnthropic;
  return n;
}

function noeudSi(nom, gauche, operateur, droite, position) {
  const condition = { id: uuid(nom + '-condition'), leftValue: gauche, operator: operateur };
  if (droite !== undefined) condition.rightValue = droite;
  return {
    parameters: {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
        conditions: [condition],
        combinator: 'and',
      },
      options: {},
    },
    id: uuid(nom),
    name: nom,
    type: 'n8n-nodes-base.if',
    typeVersion: 2.2,
    position,
  };
}

function note(nom, contenu, position, largeur, hauteur, couleur) {
  return {
    parameters: { content: contenu, width: largeur, height: hauteur, ...(couleur ? { color: couleur } : {}) },
    id: uuid(nom),
    name: nom,
    type: 'n8n-nodes-base.stickyNote',
    typeVersion: 1,
    position,
  };
}

const reglage = (name, value, type = 'string') => ({ id: uuid('reglage-' + name), name, value, type });

// ───────────────────────── Notes affichées sur le canevas ─────────────────────────

const noteModeEmploi = gmail
  ? `## 🤖 Agent mails locations — TEST AVEC UNE BOÎTE GMAIL

**Ce qu'il fait** : surveille la boîte Gmail de test. Pour chaque mail reçu, il le trie (prolongation / arrêt / devis / nouvelle location / autre), retrouve le contrat dans le **BLG simulé**, vérifie tout avec des règles fixes, prépare la réponse en **brouillon** dans la conversation, puis :
- **prolongation ou arrêt sans alerte** : le fait tout de suite dans le BLG simulé ;
- **devis, nouveau contrat, client en alerte** : attend votre clic sur **Valider** dans la fiche.

Il envoie une **fiche de traitement** « [Fiche agent] » à la boîte de test.

**Ce qu'il ne fait JAMAIS** : envoyer un mail au client, ou toucher au vrai BLG.

### Mise en route
1. **Réglages** : \`adresse_boite\` = l'adresse Gmail de test ; \`email_client_test\` = l'adresse depuis laquelle vous écrirez.
2. Les 2 nœuds « IA » : choisir l'identifiant **Anthropic**.
3. Les 4 nœuds Gmail : identifiant Gmail → **Sign in with Google**, avec la boîte de test.
4. **Test rapide** : *Execute workflow* depuis « Tester avec des exemples ». 10 fiches arrivent dans Gmail.
5. **Test réel** : **Publier** le workflow, puis écrire à la boîte de test **depuis une autre adresse**. Elle est vérifiée chaque minute.`
  : `## 🤖 Agent mails locations — VERSION TEST

**Ce qu'il fait** : lit chaque mail reçu, le trie (prolongation / arrêt / devis / autre), retrouve le contrat et la machine, vérifie tout avec des règles fixes, puis **prépare** les actions BLG, les commentaires internes et une réponse en brouillon dans Outlook.

**Ce qu'il ne fait JAMAIS dans cette version** : envoyer un mail, ou modifier BLG (BLG est simulé).

### Mise en route
1. Ouvrir **Réglages** et remplir les champs.
2. Créer l'identifiant **Anthropic** (votre clé API) et le choisir dans les 2 nœuds « IA ».
3. **Test sans Outlook** : *Execute workflow* depuis « Tester avec des exemples ». Le résultat est dans **Journal**.
4. **Test avec Outlook** : connecter la boîte de test dans « Nouveau mail (Outlook) » et « Créer le brouillon dans Outlook », choisir le dossier *Boîte de réception* dans les filtres du déclencheur, puis activer le workflow.`;

const noteBlg = `### ⚠️ BLG simulé${gmail ? ' (gardé en mémoire)' : ''}
Données inventées, même structure que BLG (contrat → lignes machines) :
- **30001** HAGUENAU (BTP EXEMPLE) : 4101A terminée, **4102A en cours**
- **30002** STRASBOURG (BTP EXEMPLE) : **4201A + 4202A en cours**
- **30003** OBERNAI (PAYSAGES MARTIN) : **4301A en cours**
- **30004** SELESTAT (client **bloqué**, impayés, Coface 3/10) : **4401A en cours**
- **30005** MOLSHEIM (client « **Paiement par avance** ») : **4501A en cours**
- **30006** COLMAR (ENTREPRISE TIERCE) : **4601A en cours**
- **29950** ROSHEIM : contrat terminé
- Machines libres : nacelles 4101A, 4103A, 4104A ; chargeuse 4303A ; plaques 4302A, 4304A ; mini-pelles 4701A, 4702A
- Fiches clients : **BTP EXEMPLE** a un contrat cadre (CC-2026-014, prix négociés nacelles) ; celui de **TRAVAUX AVANCE** est expiré
- Anciens contrats terminés (29900, 29870, 29910, 28800, 29950) : l'historique des prix

L'adresse \`email_client_test\` est contact de tous ces contrats, **sauf le 30006** (pour tester un expéditeur non autorisé).
${gmail ? `
Ce que fait l'agent (prolongations, arrêts, bons de retour, devis, nouveaux contrats) est **gardé** d'un mail à l'autre quand le workflow est publié. Pour tout remettre à zéro : changez \`blg_simule_jeu\` dans Réglages (1 → 2).
` : ''}
Sera remplacé par l'**API BLG**.`;

const noteControles = `### 🔒 Règles fixes (sans IA)
Une action n'est préparée que si :
- le mail est une prolongation, un arrêt, un devis ou une nouvelle location
- aucune consigne suspecte n'y figure
- l'expéditeur est un contact autorisé (du contrat, ou du client pour une nouvelle location)
- le contrat et la **ligne machine** sont en cours, une seule machine est visée
- les dates sont cohérentes, et des machines sont libres pour une nouvelle location

⚠️ **Alerte** (un humain décide) si le client est bloqué, a des impayés ou une note Coface < 5/10.

💶 **Paiement immédiat demandé** pour ces clients et pour l'étiquette « Paiement par avance ».

🏷️ **Prix proposé** (devis, nouveau contrat) : contrat cadre, sinon dernier prix du même client (même machine, même durée, < 2 ans, ±20 % du tarif), sinon tarif général. Jamais le prix d'un autre client.${gmail ? `

### ⚙️ Exécution
- Prolongation ou arrêt **sans alerte** : fait tout seul (réglage \`execution_auto\` = oui).
- Devis, nouveau contrat, alerte : **bouton Valider** dans la fiche.` : ''}`;

const noteFiche = `### 📨 Fiche de traitement
Envoyée **uniquement** à \`adresse_boite\`, pour chaque mail traité, même hors sujet :
- ce que l'IA a compris (catégorie, contrat, machine, dates…)
- les contrôles et les alertes
- ce qui a été **fait** dans le BLG simulé, ou les boutons **Valider / Refuser**
- les commentaires internes « / IA », la réponse préparée et le coût IA estimé

Les fiches, et tout mail envoyé par la boîte elle-même, sont ignorés par l'agent.`;

const noteValidation = `### ✅ Validation en un clic
Les boutons **Valider / Refuser** de la fiche ouvrent ce formulaire. Il faut encore cliquer sur **Confirmer** : ouvrir le lien ne fait rien.

Chaque lien ne sert qu'**une fois** et expire après \`validation_jours\` jours.

Après la validation : l'action est faite dans le BLG simulé, les commentaires « / IA » sont ajoutés, et un mail de confirmation part vers la boîte de test.

Ne fonctionne que si le workflow est **publié**.`;

// ───────────────────────── Nœuds ─────────────────────────

const declencheurOutlook = {
  parameters: {
    pollTimes: { item: [{ mode: 'everyMinute' }] },
    output: 'fields',
    fields: ['id', 'conversationId', 'subject', 'body', 'from', 'receivedDateTime', 'isDraft'],
    filters: {},
    options: {},
  },
  id: uuid('Nouveau mail (Outlook)'),
  name: 'Nouveau mail (Outlook)',
  type: 'n8n-nodes-base.microsoftOutlookTrigger',
  typeVersion: 1,
  position: [-80, 0],
};

// Boîte de réception seulement, lus et non lus, sans les mails envoyés par la boîte elle-même.
const declencheurGmail = {
  parameters: {
    pollTimes: { item: [{ mode: 'everyMinute' }] },
    simple: false,
    filters: { labelIds: ['INBOX'], q: '-from:me', readStatus: 'both' },
    options: {},
  },
  id: uuid('Nouveau mail (Gmail)'),
  name: 'Nouveau mail (Gmail)',
  type: 'n8n-nodes-base.gmailTrigger',
  typeVersion: 1.3,
  position: [-80, 0],
};

const noteReglages = gmail
  ? "adresse_boite : l'adresse Gmail de test. La fiche de traitement y est envoyée ; les mails qu'elle envoie elle-même sont ignorés.\nemail_client_test : l'adresse depuis laquelle vous enverrez vos mails de test (elle devient un contact autorisé de tous les faux contrats, sauf le 30006).\nexecution_auto : « oui » = prolongations et arrêts sans alerte faits tout seuls dans le BLG simulé ; « non » = tout attend votre clic sur Valider.\nvalidation_jours : durée de validité des liens Valider / Refuser.\nblg_simule_jeu : changez ce numéro pour remettre le BLG simulé à zéro.\nurl_n8n : à laisser vide (l'adresse de n8n est trouvée toute seule)."
  : "adresse_boite : l'adresse de la boîte surveillée (ses propres mails sont ignorés).\nemail_client_test : l'adresse depuis laquelle vous enverrez vos mails de test (elle devient un contact autorisé de tous les faux contrats, sauf le 30006).";

const reglages = {
  parameters: {
    mode: 'manual',
    assignments: {
      assignments: [
        reglage('nom_entreprise', 'Votre entreprise'),
        reglage('signature', "Cordialement,\nL'équipe location\nVotre entreprise"),
        reglage('adresse_boite', adresseBoite),
        reglage('email_client_test', ''),
        reglage('prolongation_max_jours', 30, 'number'),
        reglage('coface_min', 5, 'number'),
        reglage('impayes_jours', 30, 'number'),
        reglage('phrase_paiement', 'Merci de bien vouloir procéder au règlement de cette prolongation dès réception de notre facture.'),
        reglage('modele_tri', 'claude-haiku-5-5'),
        reglage('modele_redaction', 'claude-sonnet-5-5'),
        reglage('api_url', modeTest ? urlTest : 'https://api.anthropic.com/v1/messages'),
        ...(gmail
          ? [reglage('execution_auto', 'oui'), reglage('validation_jours', 7, 'number'), reglage('blg_simule_jeu', '1'), reglage('url_n8n', '')]
          : []),
      ],
    },
    includeOtherFields: true,
    options: {},
  },
  id: uuid('Réglages'),
  name: 'Réglages',
  type: 'n8n-nodes-base.set',
  typeVersion: 3.4,
  position: [360, 120],
  notes: noteReglages,
  notesInFlow: false,
};

const brouillonOutlook = {
  parameters: {
    resource: 'message',
    operation: 'reply',
    messageId: { __rl: true, mode: 'id', value: '={{ $json.mail.id }}' },
    replyToSenderOnly: true,
    message: '={{ $json.brouillon }}',
    additionalFields: {
      bodyContentType: 'Text',
      subject: '={{ $json.objet_reponse }}',
    },
    options: { saveAsDraft: true },
  },
  id: uuid('Créer le brouillon dans Outlook'),
  name: 'Créer le brouillon dans Outlook',
  type: 'n8n-nodes-base.microsoftOutlook',
  typeVersion: 2,
  position: [3100, -100],
  onError: 'continueRegularOutput',
};

// Brouillon (jamais envoyé) rattaché à la conversation du mail, adressé à l'expéditeur.
const brouillonGmail = {
  parameters: {
    resource: 'draft',
    operation: 'create',
    subject: '={{ $json.objet_reponse }}',
    emailType: 'text',
    message: '={{ $json.brouillon }}',
    options: {
      threadId: '={{ $json.mail.fil }}',
      sendTo: '={{ $json.mail.de }}',
    },
  },
  id: uuid('Créer le brouillon de réponse (Gmail)'),
  name: 'Créer le brouillon de réponse (Gmail)',
  type: 'n8n-nodes-base.gmail',
  typeVersion: 2.1,
  position: [3100, -100],
  retryOnFail: true,
  maxTries: 2,
  waitBetweenTries: 5000,
  onError: 'continueRegularOutput',
};

// La fiche part vers adresse_boite (réglage), jamais vers l'expéditeur du mail.
const envoiGmail = (nom, champ, position, enContinuant = false) => ({
  parameters: {
    resource: 'message',
    operation: 'send',
    sendTo: `={{ $json.${champ}_a }}`,
    subject: `={{ $json.${champ}_objet }}`,
    emailType: 'html',
    message: `={{ $json.${champ}_html }}`,
    options: { appendAttribution: false, senderName: 'Agent mails - TEST' },
  },
  id: uuid(nom),
  name: nom,
  type: 'n8n-nodes-base.gmail',
  typeVersion: 2.1,
  position,
  retryOnFail: true,
  maxTries: 3,
  waitBetweenTries: 5000,
  ...(enContinuant ? { onError: 'continueRegularOutput' } : {}),
});
const envoiFiche = envoiGmail('Envoyer la fiche (Gmail)', 'fiche', [4000, 140]);
// Le mail de confirmation après une validation part aussi vers adresse_boite (gardée avec la demande).
const envoiConfirmation = envoiGmail('Envoyer la confirmation (Gmail)', 'confirmation', [660, 540], true);

// Formulaire ouvert par les boutons Valider / Refuser de la fiche. La référence (jeton) arrive
// dans l'adresse du lien ; rien n'est fait tant qu'on n'a pas cliqué sur « Confirmer ».
const formulaireValidation = {
  parameters: {
    formTitle: 'Validation – Agent mails locations (TEST)',
    formDescription: "Vous allez valider ou refuser une action préparée par l'agent dans le BLG simulé. Vérifiez d'abord la fiche reçue par mail.",
    formFields: {
      values: [
        { fieldType: 'hiddenField', fieldName: 'reference' },
        {
          fieldLabel: 'Décision', fieldName: 'decision', fieldType: 'dropdown', requiredField: true,
          fieldOptions: { values: [{ option: 'Valider' }, { option: 'Refuser' }] },
        },
        { fieldLabel: 'Remarque à ajouter au commentaire interne (facultatif)', fieldName: 'commentaire', fieldType: 'textarea' },
      ],
    },
    options: { path: CHEMIN_FORMULAIRE, appendAttribution: false, buttonLabel: 'Confirmer' },
  },
  id: uuid('Validation (formulaire)'),
  name: 'Validation (formulaire)',
  type: 'n8n-nodes-base.formTrigger',
  typeVersion: 2.4,
  position: [-80, 620],
  webhookId: uuid('webhook-validation-formulaire'),
};
const pageConfirmation = {
  parameters: {
    operation: 'completion',
    respondWith: 'text',
    completionTitle: "={{ $('Appliquer la validation').item.json.page_titre }}",
    completionMessage: "={{ $('Appliquer la validation').item.json.page_message }}",
    options: {},
  },
  id: uuid('Page de confirmation'),
  name: 'Page de confirmation',
  type: 'n8n-nodes-base.form',
  typeVersion: 2.4,
  position: [900, 620],
  webhookId: uuid('webhook-page-de-confirmation'),
};

if (credGmail) {
  for (const n of [declencheurGmail, brouillonGmail, envoiFiche, envoiConfirmation]) n.credentials = credGmail;
}

const nomDeclencheur = gmail ? 'Nouveau mail (Gmail)' : 'Nouveau mail (Outlook)';
const nomSiBrouillon = gmail ? 'Mail Gmail avec brouillon ?' : 'Mail Outlook avec brouillon ?';
const nomBrouillon = gmail ? 'Créer le brouillon de réponse (Gmail)' : 'Créer le brouillon dans Outlook';
const nomExecuter = 'BLG (simulé) – Exécuter ou mettre en attente';
// Dans la version Gmail, tout passe par l'exécution avant le Journal ; dans la version Outlook, rien n'est exécuté.
const apresBrouillon = gmail ? nomExecuter : 'Journal';

const nodes = [
  note('Note – Mode d’emploi', noteModeEmploi, [-760, -440], 600, gmail ? 700 : 620),
  note('Note – BLG simulé', noteBlg, [1340, -400], 380, gmail ? 560 : 500, 5),
  note('Note – Contrôles', noteControles, [1740, -400], 360, gmail ? 560 : 480, 4),
  ...(gmail
    ? [
        note('Note – Fiche de traitement', noteFiche, [3700, -300], 420, 380, 6),
        note('Note – Validation', noteValidation, [1100, 440], 420, 340, 7),
      ]
    : []),
  gmail ? declencheurGmail : declencheurOutlook,
  {
    parameters: {},
    id: uuid('Tester avec des exemples'),
    name: 'Tester avec des exemples',
    type: 'n8n-nodes-base.manualTrigger',
    typeVersion: 1,
    position: [-80, 260],
  },
  noeudCode("Mails d'exemple", 'mails_exemple.js', [140, 260]),
  reglages,
  noeudCode('Préparer le mail', 'preparer_mail.js', [580, 120]),
  noeudCode('Préparer la demande de tri', 'demande_tri.js', [800, 120], true),
  noeudClaude('IA – Trier et extraire', [1020, 120]),
  noeudCode('Lire la décision IA', 'lire_tri.js', [1240, 120], true),
  noeudCode('BLG (simulé) – Trouver le contrat', ['lib_blg.js', 'blg_simule.js'], [1460, 120], true),
  noeudCode('Contrôles de sécurité', ['lib_blg.js', 'controles.js'], [1780, 120], true),
  noeudSi('Réponse à préparer ?', '={{ $json.decision.statut }}', { type: 'string', operation: 'notEquals' }, 'humain', [2000, 120]),
  noeudCode('Préparer la demande de réponse', 'demande_redaction.js', [2220, 0], true),
  noeudClaude('IA – Rédiger la réponse', [2440, 0]),
  noeudCode('Lire le brouillon', 'lire_brouillon.js', [2660, 0], true, { EXECUTION_BLG: gmail }),
  noeudSi(
    nomSiBrouillon,
    `={{ $json.mail.source === '${gmail ? 'gmail' : 'outlook'}' && $json.brouillon !== '' }}`,
    { type: 'boolean', operation: 'true', singleValue: true },
    undefined,
    [2880, 0],
  ),
  gmail ? brouillonGmail : brouillonOutlook,
  ...(gmail ? [noeudCode(nomExecuter, ['lib_blg.js', 'executer.js'], [3340, 140], true, { CHEMIN_FORMULAIRE })] : []),
  noeudCode('Journal', 'journal.js', gmail ? [3560, 140] : [3340, 140], true),
  ...(gmail
    ? [
        noeudCode('Préparer la fiche de traitement', ['lib_html.js', 'fiche_traitement.js'], [3780, 140], true),
        envoiFiche,
        formulaireValidation,
        noeudCode('Appliquer la validation', ['lib_blg.js', 'lib_html.js', 'appliquer_validation.js'], [180, 620], true),
        noeudSi('Confirmation à envoyer ?', '={{ Boolean($json.confirmation_a) }}', { type: 'boolean', operation: 'true', singleValue: true }, undefined, [420, 620]),
        envoiConfirmation,
        pageConfirmation,
      ]
    : []),
];

const lien = (vers, index = 0) => ({ node: vers, type: 'main', index });
const connections = {
  [nomDeclencheur]: { main: [[lien('Réglages')]] },
  'Tester avec des exemples': { main: [[lien("Mails d'exemple")]] },
  "Mails d'exemple": { main: [[lien('Réglages')]] },
  'Réglages': { main: [[lien('Préparer le mail')]] },
  'Préparer le mail': { main: [[lien('Préparer la demande de tri')]] },
  'Préparer la demande de tri': { main: [[lien('IA – Trier et extraire')]] },
  'IA – Trier et extraire': { main: [[lien('Lire la décision IA')]] },
  'Lire la décision IA': { main: [[lien('BLG (simulé) – Trouver le contrat')]] },
  'BLG (simulé) – Trouver le contrat': { main: [[lien('Contrôles de sécurité')]] },
  'Contrôles de sécurité': { main: [[lien('Réponse à préparer ?')]] },
  'Réponse à préparer ?': { main: [[lien('Préparer la demande de réponse')], [lien(apresBrouillon)]] },
  'Préparer la demande de réponse': { main: [[lien('IA – Rédiger la réponse')]] },
  'IA – Rédiger la réponse': { main: [[lien('Lire le brouillon')]] },
  'Lire le brouillon': { main: [[lien(nomSiBrouillon)]] },
  [nomSiBrouillon]: { main: [[lien(nomBrouillon)], [lien(apresBrouillon)]] },
  [nomBrouillon]: { main: [[lien(apresBrouillon)]] },
  ...(gmail
    ? {
        [nomExecuter]: { main: [[lien('Journal')]] },
        'Journal': { main: [[lien('Préparer la fiche de traitement')]] },
        'Préparer la fiche de traitement': { main: [[lien('Envoyer la fiche (Gmail)')]] },
        'Validation (formulaire)': { main: [[lien('Appliquer la validation')]] },
        'Appliquer la validation': { main: [[lien('Confirmation à envoyer ?')]] },
        'Confirmation à envoyer ?': { main: [[lien('Envoyer la confirmation (Gmail)')], [lien('Page de confirmation')]] },
        'Envoyer la confirmation (Gmail)': { main: [[lien('Page de confirmation')]] },
      }
    : {}),
};

const nomWorkflow = gmail ? 'Agent mails locations (TEST boîte Gmail)' : 'Agent mails locations (TEST)';
const workflow = {
  name: modeTest ? `${nomWorkflow} – LOCAL` : nomWorkflow,
  nodes,
  connections,
  settings: { executionOrder: 'v1', saveManualExecutions: true },
  pinData: {},
  active: false,
  ...(modeTest ? { id: gmail ? 'agentGmailLoca01' : 'agentTestLocal01' } : {}),
};

writeFileSync(sortie, JSON.stringify(workflow, null, 2) + '\n');
console.log(`Écrit : ${sortie} (${nodes.length} nœuds)`);
