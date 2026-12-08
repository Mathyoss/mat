// Assemble le workflow n8n à partir des fichiers de code.
// Usage : node build.mjs <sortie.json> [--test <url_api_simulee> <id_identifiant_anthropic>]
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

const [, , sortie, drapeau, urlTest, idCredTest] = process.argv;
const modeTest = drapeau === '--test';

const credAnthropic = modeTest ? { anthropicApi: { id: idCredTest, name: 'Anthropic (test local)' } } : undefined;

function noeudCode(nom, fichier, position, parItem = false) {
  return {
    parameters: { ...(parItem ? { mode: 'runOnceForEachItem' } : {}), jsCode: code(fichier) },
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

const nodes = [
  note(
    'Note – Mode d’emploi',
    `## 🤖 Agent mails locations — VERSION TEST

**Ce qu'il fait** : lit chaque mail reçu, le trie (prolongation / arrêt / devis / autre), retrouve le contrat et la machine, vérifie tout avec des règles fixes, puis **prépare** les actions BLG, les commentaires internes et une réponse en brouillon dans Outlook.

**Ce qu'il ne fait JAMAIS dans cette version** : envoyer un mail, ou modifier BLG (BLG est simulé).

### Mise en route
1. Ouvrir **Réglages** et remplir les champs.
2. Créer l'identifiant **Anthropic** (votre clé API) et le choisir dans les 2 nœuds « IA ».
3. **Test sans Outlook** : *Execute workflow* depuis « Tester avec des exemples ». Le résultat est dans **Journal**.
4. **Test avec Outlook** : connecter la boîte de test dans « Nouveau mail (Outlook) » et « Créer le brouillon dans Outlook », choisir le dossier *Boîte de réception* dans les filtres du déclencheur, puis activer le workflow.`,
    [-760, -440],
    600,
    620,
  ),
  note(
    'Note – BLG simulé',
    `### ⚠️ BLG simulé
Données inventées, même structure que BLG (contrat → lignes machines) :
- **30001** HAGUENAU (BTP EXEMPLE) : 4101A terminée, **4102A en cours**
- **30002** STRASBOURG (BTP EXEMPLE) : **4201A + 4202A en cours**
- **30003** OBERNAI (PAYSAGES MARTIN) : **4301A en cours**
- **30004** SELESTAT (client **bloqué**, impayés, Coface 3/10) : **4401A en cours**
- **30005** MOLSHEIM (client « **Paiement par avance** ») : **4501A en cours**
- **29950** ROSHEIM : contrat terminé

Sera remplacé par des **lectures** dans l'API BLG.`,
    [1340, -320],
    380,
    400,
    5,
  ),
  note(
    'Note – Contrôles',
    `### 🔒 Règles fixes (sans IA)
Une action n'est préparée que si :
- le mail concerne une prolongation, un arrêt ou un devis
- aucune consigne suspecte n'y figure
- l'expéditeur est un contact autorisé du contrat
- le contrat et la **ligne machine** sont en cours
- une seule machine est visée sans ambiguïté
- les dates sont cohérentes

⚠️ **Alerte** (un humain décide) si le client est bloqué, a des impayés ou une note Coface < 5/10.

💶 **Paiement immédiat demandé** à la prolongation pour ces clients et pour l'étiquette « Paiement par avance ».`,
    [1740, -320],
    360,
    400,
    4,
  ),
  {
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
  },
  {
    parameters: {},
    id: uuid('Tester avec des exemples'),
    name: 'Tester avec des exemples',
    type: 'n8n-nodes-base.manualTrigger',
    typeVersion: 1,
    position: [-80, 260],
  },
  noeudCode("Mails d'exemple", 'mails_exemple.js', [140, 260]),
  {
    parameters: {
      mode: 'manual',
      assignments: {
        assignments: [
          reglage('nom_entreprise', 'Votre entreprise'),
          reglage('signature', "Cordialement,\nL'équipe location\nVotre entreprise"),
          reglage('adresse_boite', ''),
          reglage('email_client_test', ''),
          reglage('prolongation_max_jours', 30, 'number'),
          reglage('coface_min', 5, 'number'),
          reglage('impayes_jours', 30, 'number'),
          reglage('phrase_paiement', 'Merci de bien vouloir procéder au règlement de cette prolongation dès réception de notre facture.'),
          reglage('modele_tri', 'claude-haiku-5-5'),
          reglage('modele_redaction', 'claude-sonnet-5-5'),
          reglage('api_url', modeTest ? urlTest : 'https://api.anthropic.com/v1/messages'),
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
    notes:
      "adresse_boite : l'adresse de la boîte surveillée (ses propres mails sont ignorés).\nemail_client_test : l'adresse depuis laquelle vous enverrez vos mails de test (elle est ajoutée aux contacts du faux client BTP EXEMPLE).",
    notesInFlow: false,
  },
  noeudCode('Préparer le mail', 'preparer_mail.js', [580, 120]),
  noeudCode('Préparer la demande de tri', 'demande_tri.js', [800, 120], true),
  noeudClaude('IA – Trier et extraire', [1020, 120]),
  noeudCode('Lire la décision IA', 'lire_tri.js', [1240, 120], true),
  noeudCode('BLG (simulé) – Trouver le contrat', 'blg_simule.js', [1460, 120], true),
  noeudCode('Contrôles de sécurité', 'controles.js', [1780, 120], true),
  noeudSi('Réponse à préparer ?', '={{ $json.decision.statut }}', { type: 'string', operation: 'notEquals' }, 'humain', [2000, 120]),
  noeudCode('Préparer la demande de réponse', 'demande_redaction.js', [2220, 0], true),
  noeudClaude('IA – Rédiger la réponse', [2440, 0]),
  noeudCode('Lire le brouillon', 'lire_brouillon.js', [2660, 0], true),
  noeudSi(
    'Mail Outlook avec brouillon ?',
    "={{ $json.mail.source === 'outlook' && $json.brouillon !== '' }}",
    { type: 'boolean', operation: 'true', singleValue: true },
    undefined,
    [2880, 0],
  ),
  {
    parameters: {
      resource: 'message',
      operation: 'reply',
      messageId: { __rl: true, mode: 'id', value: '={{ $json.mail.id }}' },
      replyToSenderOnly: true,
      message: '={{ $json.brouillon }}',
      additionalFields: {
        bodyContentType: 'Text',
        subject: "={{ ($json.decision.statut === 'alerte' ? '[ALERTE CLIENT - A VALIDER] ' : '') + 'RE: ' + $json.mail.objet }}",
      },
      options: { saveAsDraft: true },
    },
    id: uuid('Créer le brouillon dans Outlook'),
    name: 'Créer le brouillon dans Outlook',
    type: 'n8n-nodes-base.microsoftOutlook',
    typeVersion: 2,
    position: [3100, -100],
    onError: 'continueRegularOutput',
  },
  noeudCode('Journal', 'journal.js', [3340, 140], true),
];

const lien = (vers, index = 0) => ({ node: vers, type: 'main', index });
const connections = {
  'Nouveau mail (Outlook)': { main: [[lien('Réglages')]] },
  'Tester avec des exemples': { main: [[lien("Mails d'exemple")]] },
  "Mails d'exemple": { main: [[lien('Réglages')]] },
  'Réglages': { main: [[lien('Préparer le mail')]] },
  'Préparer le mail': { main: [[lien('Préparer la demande de tri')]] },
  'Préparer la demande de tri': { main: [[lien('IA – Trier et extraire')]] },
  'IA – Trier et extraire': { main: [[lien('Lire la décision IA')]] },
  'Lire la décision IA': { main: [[lien('BLG (simulé) – Trouver le contrat')]] },
  'BLG (simulé) – Trouver le contrat': { main: [[lien('Contrôles de sécurité')]] },
  'Contrôles de sécurité': { main: [[lien('Réponse à préparer ?')]] },
  'Réponse à préparer ?': { main: [[lien('Préparer la demande de réponse')], [lien('Journal')]] },
  'Préparer la demande de réponse': { main: [[lien('IA – Rédiger la réponse')]] },
  'IA – Rédiger la réponse': { main: [[lien('Lire le brouillon')]] },
  'Lire le brouillon': { main: [[lien('Mail Outlook avec brouillon ?')]] },
  'Mail Outlook avec brouillon ?': { main: [[lien('Créer le brouillon dans Outlook')], [lien('Journal')]] },
  'Créer le brouillon dans Outlook': { main: [[lien('Journal')]] },
};

const workflow = {
  name: modeTest ? 'Agent mails locations (TEST LOCAL)' : 'Agent mails locations (TEST)',
  nodes,
  connections,
  settings: { executionOrder: 'v1', saveManualExecutions: true },
  pinData: {},
  active: false,
  ...(modeTest ? { id: 'agentTestLocal01' } : {}),
};

writeFileSync(sortie, JSON.stringify(workflow, null, 2) + '\n');
console.log(`Écrit : ${sortie} (${nodes.length} nœuds)`);
