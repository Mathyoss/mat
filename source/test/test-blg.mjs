// Tests rapides du BLG simulé et des règles d'exécution, sans n8n.
// Les fichiers de code sont exécutés comme dans un nœud Code n8n, avec des imitations de $json, $(), etc.
// Usage : node source/test/test-blg.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const ici = dirname(fileURLToPath(import.meta.url));
const code = (...fichiers) => fichiers.map((f) => readFileSync(join(ici, '..', 'code', f), 'utf8')).join('\n');

const memoire = { global: {} };
const R = {
  email_client_test: 'testeur@exemple.org', adresse_boite: 'boite@test.example', prolongation_max_jours: 30, coface_min: 5,
  impayes_jours: 30, phrase_paiement: 'Merci de régler.', execution_auto: 'oui', validation_jours: 7, blg_simule_jeu: '1', url_n8n: '',
};
let numeroExecution = 0;
// Exécute un nœud Code « pour chaque élément » : renvoie son résultat (le .json).
async function noeud(source, entree, autres = {}, constantes = {}) {
  numeroExecution += 1;
  const $ = (nom) => {
    if (nom === 'Réglages') return { first: () => ({ json: R }) };
    if (autres[nom]) return { item: { json: autres[nom] }, first: () => ({ json: autres[nom] }) };
    throw new Error(`nœud ${nom} non exécuté`);
  };
  const $execution = { id: String(numeroExecution), mode: 'production', resumeUrl: `http://n8n.test/webhook-waiting/${numeroExecution}?signature=0123456789abcdef0123456789abcdef` };
  const entete = Object.entries(constantes).map(([k, v]) => `const ${k} = ${JSON.stringify(v)};`).join('\n');
  const f = new Function('$json', '$', '$execution', '$getWorkflowStaticData', `return (async () => {\n${entete}\n${source}\n})();`);
  const res = await f(entree, $, $execution, (t) => memoire[t]);
  return res.json;
}
const J = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
const mail = (texte = '') => ({ id: `m${numeroExecution}`, fil: 't', de: 'testeur@exemple.org', nom: 'Testeur', objet: 'Test', texte, recu_le: new Date().toISOString(), source: 'gmail' });
const analyse = (a) => ({ categorie: 'autre', confiance: 'haute', tentative_manipulation: false, resume: '', nom_contact: '', numero_contrat: '', numero_machine: '', chantier: '', nouvelle_date_fin: '', prolongation_jours: '', date_arret: '', devis: { materiel: '', quantite: '', date_debut: '', date_fin: '', lieu: '', societe: '', telephone: '' }, ...a });

// Chaîne de traitement d'un mail : lecture BLG → contrôles → exécution (sans IA ni Gmail).
async function traiter(a, { brouillon = true } = {}) {
  const m = mail();
  const lu = await noeud(code('lib_blg.js', 'blg_simule.js'), { mail: m, analyse: analyse(a) });
  const controle = await noeud(code('lib_blg.js', 'controles.js'), lu);
  const ctx = { ...controle, brouillon: brouillon ? 'Bonjour…' : '', objet_reponse: 'Re: Test' };
  // Comme dans n8n : l'élément arrive du nœud brouillon (réponse Gmail) quand un brouillon a été créé.
  const entree = controle.decision.statut !== 'humain' && brouillon ? { id: 'brouillon1' } : ctx;
  const fin = await noeud(code('lib_blg.js', 'executer.js'), entree, { 'Lire le brouillon': ctx }, { CHEMIN_FORMULAIRE: 'validation-agent-mails' });
  return fin;
}
async function valider(lien, choix = 'Valider', commentaire = '') {
  const reference = new URL(lien).searchParams.get('reference');
  return noeud(code('lib_blg.js', 'lib_html.js', 'appliquer_validation.js'), { reference, decision: choix, commentaire });
}
const blg = () => memoire.global.blg;
const ligneDe = (contrat, parc) => blg().contrats.find((c) => c.numero === contrat).lignes.find((l) => l.machine.parc === parc);

let ok = 0;
async function test(nom, f) {
  await f();
  ok += 1;
  console.log(`✔ ${nom}`);
}

await test('prolongation simple : faite seule, commentaire « / IA » horodaté', async () => {
  const r = await traiter({ categorie: 'prolongation', numero_machine: '4102A', prolongation_jours: '3' });
  assert.equal(r.execution.mode, 'fait');
  assert.equal(ligneDe('30001', '4102A').entree, J(5));
  assert.match(blg().contrats[0].commentaires[0], /^\d\d\/\d\d\/\d\d \d\dh\d\d : 4102A : PROLONGE DU .* \/ IA$/);
});

await test('arrêt : ligne arrêtée, bon de retour créé, contrat arrêté (dernière machine)', async () => {
  const r = await traiter({ categorie: 'arret', chantier: 'OBERNAI', date_arret: J(1) });
  assert.equal(r.execution.mode, 'fait');
  assert.equal(ligneDe('30003', '4301A').statut, 'Arrêté');
  assert.equal(blg().bons_retour[0].numero, 'BR-0001');
  assert.equal(blg().contrats.find((c) => c.numero === '30003').statut, 'Contrat arrêté (retours à faire)');
});

let lienContrat;
await test('nouvelle location : en attente, machines du dépôt proposées, lien de validation', async () => {
  const r = await traiter({ categorie: 'location', devis: { materiel: 'nacelle 12 m', quantite: '2', date_debut: J(6), date_fin: J(20), lieu: '12 rue des Vosges, Haguenau', societe: 'BTP Exemple', telephone: '' } });
  assert.equal(r.decision.statut, 'proposition');
  assert.equal(r.execution.mode, 'attente');
  assert.match(r.execution.lien_valider, /^http:\/\/n8n\.test\/form\/validation-agent-mails\?reference=[a-z0-9]{20,}&decision=Valider$/);
  // Machines au dépôt (la 4101A est rendue), jamais la 4102A encore louée.
  assert.match(r.decision.actions[1], /4101A.*4103A/);
  // Prix du contrat cadre de BTP EXEMPLE, tranche « 5 à 19 jours ».
  assert.equal(r.decision.plan[0].prix_jour, 88);
  assert.match(r.decision.actions.join(' '), /88 € HT\/jour par machine \(contrat cadre CC-2026-014.*14 jours × 2 machines ≈ 2\s?464 € HT/);
  assert.match(r.decision.fiche_client, /Contrat cadre CC-2026-014 : valable/);
  lienContrat = r.execution.lien_valider;
});

await test('validation : contrat créé avec les machines du dépôt, remarque dans le commentaire', async () => {
  const v = await valider(lienContrat, 'Valider', 'Livraison le matin');
  assert.match(v.page_titre, /C'est fait/);
  const c = blg().contrats.find((x) => x.numero === '30007');
  assert.deepEqual(c.lignes.map((l) => l.statut), ['Réservé', 'Réservé']);
  assert.deepEqual(c.lignes.map((l) => l.machine.parc), ['4101A', '4103A']);
  assert.match(c.commentaires[0], /VALIDE PAR UN HUMAIN\) – REMARQUE : LIVRAISON LE MATIN \/ IA$/);
  assert.match(c.commentaires[0], /88 € HT\/J \(CONTRAT CADRE\)/);
  assert.deepEqual(c.lignes.map((l) => l.prix_jour_ht), [88, 88]);
  assert.equal(v.confirmation_a, 'boite@test.example');
});

await test('un lien ne sert qu’une fois, un jeton inventé ne fait rien', async () => {
  assert.match((await valider(lienContrat)).page_titre, /déjà utilisé/);
  assert.match((await valider('http://x/form/v?reference=inventé')).page_titre, /déjà utilisé/);
});

await test('prolongation impossible si la machine est réservée ensuite sur un autre contrat', async () => {
  // La 4102A est réservée pour un autre client 2 jours après sa fin actuelle.
  const finActuelle = ligneDe('30001', '4102A').entree;
  blg().contrats.push({
    numero: '39999', titre: 'TEST', type: 'x', statut: 'Contrat en cours', client: 'CL0002', livraison: { adresse: 'A', gps: '' },
    contacts: [], etiquettes: [], date_debut: ajouter(finActuelle, 2), date_fin_prevue: ajouter(finActuelle, 9), factures_non_payees: [], commentaires: [],
    lignes: [{ machine: { parc: '4102A', serie: 's', modele: '340AJ' }, categorie: 'Nacelles articulées Diesel ARD 12', statut: 'Réservé', sortie: ajouter(finActuelle, 2), entree: ajouter(finActuelle, 9), arrete_au: null }],
  });
  const bloquee = await traiter({ categorie: 'prolongation', numero_machine: '4102A', prolongation_jours: '3' });
  assert.equal(bloquee.decision.statut, 'humain');
  assert.match(bloquee.decision.raisons[0], /déjà réservée sur le contrat 39999/);
  // Une prolongation d'un seul jour reste possible (rendue la veille de la livraison suivante).
  blg().contrats.pop();
});

await test('alerte client : jamais exécutée seule, refus tracé dans les commentaires', async () => {
  const r = await traiter({ categorie: 'prolongation', numero_machine: '4401A', prolongation_jours: '7' });
  assert.equal(r.decision.statut, 'alerte');
  assert.equal(r.execution.mode, 'attente');
  const avant = ligneDe('30004', '4401A').entree;
  const v = await valider(r.execution.lien_refuser, 'Refuser');
  assert.match(v.page_titre, /Refusé/);
  assert.equal(ligneDe('30004', '4401A').entree, avant);
  assert.match(blg().contrats.find((c) => c.numero === '30004').commentaires.at(-1), /REFUSEE A LA VALIDATION – RIEN N'A ETE FAIT \/ IA$/);
});

await test('validation impossible si la situation a changé entre-temps (rien n’est modifié)', async () => {
  const r = await traiter({ categorie: 'prolongation', numero_machine: '4401A', prolongation_jours: '2' });
  ligneDe('30004', '4401A').entree = J(9); // quelqu'un a changé la fin dans BLG
  const v = await valider(r.execution.lien_valider);
  assert.match(v.page_titre, /Rien n'a été fait/);
  assert.equal(ligneDe('30004', '4401A').entree, J(9));
});

await test('exécution automatique coupée : une prolongation simple attend aussi un clic', async () => {
  R.execution_auto = 'non';
  const r = await traiter({ categorie: 'prolongation', numero_machine: '4501A', prolongation_jours: '1' });
  R.execution_auto = 'oui';
  assert.equal(r.execution.mode, 'attente');
  assert.match(r.execution.raison, /coupée/);
});

await test('nouvelle location : client inconnu ou ambigu laissé à un humain', async () => {
  const sansSociete = await traiter({ categorie: 'location', devis: { materiel: 'mini-pelle', quantite: '1', date_debut: J(3), date_fin: J(5), lieu: 'Colmar', societe: '', telephone: '' } });
  assert.equal(sansSociete.decision.statut, 'humain');
  assert.match(sansSociete.decision.raisons[0], /plusieurs clients/);
  const autreHauteur = await traiter({ categorie: 'location', devis: { materiel: 'nacelle 20 m', quantite: '1', date_debut: J(3), date_fin: J(5), lieu: 'Colmar', societe: 'BTP Exemple', telephone: '' } });
  assert.match(autreHauteur.decision.raisons[0], /20 m/);
});

const devis = (materiel, societe, debut, fin) =>
  traiter({ categorie: 'devis', devis: { materiel, quantite: '1', date_debut: debut, date_fin: fin, lieu: 'Haguenau', societe, telephone: '' } });

await test('prix : sans prix négocié pour la catégorie, le dernier prix du client est repris (moins de 2 ans)', async () => {
  const r = await devis('mini-pelle', 'BTP Exemple', J(10), J(17));
  assert.equal(r.decision.plan[0].prix_jour, 108); // contrat 29900 ; le 28800 (70 €, il y a plus de 2 ans) est ignoré
  assert.match(r.decision.actions.join(' '), /dernier prix pratiqué pour ce client : contrat 29900/);
  assert.match(r.decision.actions.join(' '), /sans prix négocié pour « Mini-pelles 1,5 t »/);
});

await test('prix : un ancien prix trop éloigné du tarif n’est pas repris', async () => {
  const r = await devis('plaque vibrante', 'Paysages Martin', J(10), J(40));
  assert.equal(r.decision.plan[0].prix_jour, 20); // tarif « 20 jours et plus » ; l'ancien prix de 15 € est à -25 %
  assert.match(r.decision.actions.join(' '), /Ancien prix de 15 € HT\/jour \(contrat 29950\) à -25 % du tarif : pas repris/);
});

await test('prix : contrat cadre expiré signalé, tarif général appliqué', async () => {
  const r = await devis('nacelle 12 m', 'Travaux Avance', J(10), J(13));
  assert.equal(r.decision.plan[0].prix_jour, 120);
  assert.match(r.decision.actions.join(' '), /Contrat cadre CC-2025-031 expiré/);
  assert.match(r.decision.fiche_client, /EXPIRÉ/);
});

await test('prix : un prospect inconnu a le tarif général, jamais les prix d’un autre client', async () => {
  const r = await traiter({ categorie: 'devis', devis: { materiel: 'nacelle 12 m', quantite: '2', date_debut: J(10), date_fin: J(24), lieu: 'Colmar', societe: 'Bati Plus', telephone: '' } });
  assert.equal(r.decision.plan[0].client, null);
  assert.equal(r.decision.plan[0].prix_jour, 100);
  assert.match(r.decision.actions.join(' '), /tarif général, 5 à 19 jours/);
  assert.match(r.decision.actions.join(' '), /Repère : prix médian pratiqué tous clients/);
});

function ajouter(iso, n) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
console.log(`\n${ok} tests réussis`);
