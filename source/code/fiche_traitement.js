// 📨 FICHE DE TRAITEMENT — pour chaque mail, un compte rendu envoyé à la boîte de test, et à elle seule :
// ce que l'IA a compris, ce que les règles fixes ont décidé, ce qui a été fait (ou attend votre
// validation) dans BLG, et la réponse préparée.
// (Les fonctions de mise en page sont dans la bibliothèque, au début de ce code.)

const R = $('Réglages').first().json;
const destinataire = String(R.adresse_boite || '').trim();
if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(destinataire)) {
  throw new Error("Réglages : mettez dans « adresse_boite » l'adresse de la boîte de test. La fiche de traitement est envoyée à cette adresse, et à aucune autre.");
}

const j = $json;
const PREFIXE_FICHE = '[Fiche agent]';
const STYLES = {
  fait: { court: '✅ Fait', titre: '✅ Fait automatiquement dans BLG (simulé)', couleur: '#1e7e34', fond: '#e9f7ef' },
  attente: { court: '🕓 À valider', titre: '🕓 Prêt : en attente de votre validation', couleur: '#1a5fb4', fond: '#e8f0fe' },
  alerte: { court: '⚠️ ALERTE', titre: '⚠️ Alerte client : à vous de décider', couleur: '#b35c00', fond: '#fff4e5' },
  echec: { court: '⚠️ Échec', titre: "⚠️ Exécution impossible : rien n'a été fait", couleur: '#b3261e', fond: '#fce8e6' },
  proposition: { court: '✅ Proposition', titre: '✅ Proposition prête, à valider par un humain', couleur: '#1e7e34', fond: '#e9f7ef' },
  humain: { court: '✋ Humain', titre: "✋ Laissé à un humain : l'agent n'a rien préparé", couleur: '#5f6368', fond: '#f1f3f4' },
};
const st = STYLES[j.Statut] || STYLES.humain;

// Ce que l'IA a compris : catégorie, confiance, puis chaque information extraite (« Libellé : valeur »).
const infos = lignesDe(j["Infos extraites par l'IA"]).map((l) => {
  const i = l.indexOf(' : ');
  return i > 0 ? [l.slice(0, i), l.slice(i + 3)] : ['', l];
});
const alertes = lignesDe(j.Alertes);
const raisons = lignesDe(j.Raisons);
const actions = lignesDe(j['Actions BLG']);
const faitsBlg = lignesDe(j['Fait dans BLG']);
const commentaires = lignesDe(j['Commentaires internes BLG']);
const [coutResume, ...coutDetails] = String(j['Coût IA (estimation)'] || '—').split('\n');
const lienValider = vide(j['Validation – lien Valider']) ? '' : j['Validation – lien Valider'];
const lienRefuser = vide(j['Validation – lien Refuser']) ? '' : j['Validation – lien Refuser'];

let blocControles;
if (raisons.length) blocControles = `<b>Pourquoi le mail est laissé à un humain</b>${liste(raisons)}`;
else if (alertes.length) blocControles = paragraphe("La demande elle-même est valable, mais le client est à risque : rien n'est fait sans votre accord.", '#b35c00');
else blocControles = paragraphe('Tous les contrôles sont passés.', '#1e7e34');

// Bloc « actions » : faites, en attente (avec les boutons), ou impossibles.
let blocActions = '';
if (j.Statut === 'fait') {
  blocActions = `${titre(`🛠️ Fait dans BLG ${j['Actions BLG – état'] !== 'faites' ? `(${esc(j['Actions BLG – état'])})` : ''}`)}${liste(faitsBlg.length ? faitsBlg : actions)}`;
} else if (j.Statut === 'attente' || (j.Statut === 'alerte' && (lienValider || !vide(j['Validation – remarque'])))) {
  const boutons = lienValider
    ? `<div style="margin:12px 0 4px">${bouton('✅ Valider', lienValider, '#1e7e34')}${bouton('❌ Refuser', lienRefuser, '#5f6368')}</div>` +
      paragraphe(`Chaque bouton ouvre une page où il faut cliquer sur « Confirmer » : rien n'est fait avant. Lien valable jusqu'au ${esc(j['Validation – expire le'])}, une seule fois.`, '#5f6368')
    : paragraphe(`Pas de bouton de validation : ${esc(j['Validation – remarque'])}.`, '#5f6368');
  blocActions = `${titre('🕓 Actions préparées dans BLG : rien n’est fait avant votre validation')}${liste(actions)}${boutons}`;
} else if (j.Statut === 'echec') {
  blocActions = `${titre("🛠️ Actions prévues (non faites)")}${liste(actions)}`;
} else if (actions.length) {
  blocActions = `${titre(`🛠️ Actions BLG ${esc(j['Actions BLG – état'])}`)}${liste(actions)}`;
}

const html = `<div style="${POLICE};max-width:720px">
${bandeau(st.titre, j['Résumé'], st.couleur, st.fond)}
${j.Statut === 'echec' ? paragraphe(esc(j['Décision']), '#b3261e') : ''}

${titre('📩 Le mail reçu')}
${tableau([
  ['De', j.De],
  ['Objet', j.Objet],
  ['Reçu le', j['Reçu le']],
])}

${titre("🧠 Ce que l'IA a compris")}
${tableau([['Catégorie', j['Catégorie']], ['Confiance', j.Confiance], ...infos])}

${titre('🔒 Contrôles (règles fixes, sans IA)')}
${alertes.length ? `<div style="background:#fff4e5;border:1px solid #f0b37e;border-radius:6px;padding:8px 12px;margin:6px 0"><b style="color:#b35c00">Alertes client</b>${liste(alertes)}</div>` : ''}
${blocControles}
${tableau([
  ['Contrat', j.Contrat],
  ['Machine', j.Machine],
])}

${vide(j['Fiche client BLG']) ? '' : `${titre('🏢 Fiche client BLG (contrat cadre, prix négociés)')}${encadre(j['Fiche client BLG'], { mono: true })}`}

${blocActions}

${commentaires.length ? `${titre(`📝 Commentaires internes BLG (${esc(j['Commentaires – état'])})`)}${encadre(commentaires.join('\n'), { mono: true })}` : ''}

${vide(j['BLG simulé après traitement']) ? '' : `${titre('📒 BLG simulé après traitement')}${encadre(j['BLG simulé après traitement'], { mono: true })}`}

${titre('✉️ Réponse préparée pour le client')}
${paragraphe(esc(j['Brouillon dans la boîte mail']), '#5f6368')}
${vide(j['Brouillon de réponse']) ? '' : encadre(j['Brouillon de réponse'], { fond: '#ffffff' })}

${titre('📄 Texte du mail reçu')}
${encadre(j['Texte du mail'])}

<p style="margin:22px 0 0;font-size:12px;color:#80868b">
💶 Coût IA estimé : ${esc(coutResume)}${coutDetails.length ? `<br>${coutDetails.map(esc).join('<br>')}` : ''}<br>
Version test : BLG est simulé et aucun mail n'est envoyé au client. Cette fiche n'est envoyée qu'à la boîte de test.
</p>
</div>`;

// Objet de la fiche, sur une seule ligne (le contenu du mail reçu ne doit pas pouvoir ajouter d'en-tête).
const objetMail = String(j.Objet || '').replace(/[\r\n\t]+/g, ' ').slice(0, 150);
const objet = `${PREFIXE_FICHE} ${st.court} – ${objetMail}`;

return { json: { fiche_a: destinataire, fiche_objet: objet, fiche_html: html } };
