// 📨 FICHE DE TRAITEMENT — pour chaque mail, un compte rendu envoyé à la boîte de test, et à elle seule :
// ce que l'IA a compris, ce que les règles fixes ont décidé, ce qui est proposé dans BLG et la réponse préparée.
// Le contenu du mail reçu est toujours « échappé » : il s'affiche comme du texte, jamais comme du code.

const R = $('Réglages').first().json;
const destinataire = String(R.adresse_boite || '').trim();
if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(destinataire)) {
  throw new Error("Réglages : mettez dans « adresse_boite » l'adresse de la boîte de test. La fiche de traitement est envoyée à cette adresse, et à aucune autre.");
}

const j = $json;
const PREFIXE_FICHE = '[Fiche agent]';
const STYLES = {
  proposition: { court: '✅ Proposition', titre: '✅ Proposition prête, à valider par un humain', couleur: '#1e7e34', fond: '#e9f7ef' },
  alerte: { court: '⚠️ ALERTE', titre: '⚠️ Alerte client : un humain doit décider', couleur: '#b35c00', fond: '#fff4e5' },
  humain: { court: '✋ Humain', titre: "✋ Laissé à un humain : l'agent n'a rien préparé", couleur: '#5f6368', fond: '#f1f3f4' },
};
const st = STYLES[j.Statut] || STYLES.humain;

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
const vide = (s) => !s || s === '—';
const lignes = (s) =>
  String(s || '')
    .split('\n')
    .map((x) => x.replace(/^•\s*/, '').trim())
    .filter((x) => x && x !== '—');

const POLICE = "font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.45;color:#202124";
const titre = (t) => `<h3 style="margin:22px 0 8px;font-size:15px;color:#202124;border-bottom:1px solid #dadce0;padding-bottom:4px">${t}</h3>`;
const paragraphe = (t, couleur = '#202124') => `<p style="margin:4px 0;color:${couleur}">${t}</p>`;
const liste = (elements) =>
  elements.length
    ? `<ul style="margin:4px 0;padding-left:22px">${elements.map((x) => `<li style="margin:3px 0">${esc(x)}</li>`).join('')}</ul>`
    : paragraphe('—', '#80868b');
const tableau = (paires) => {
  const rangees = paires
    .filter(([, v]) => !vide(v))
    .map(
      ([k, v]) =>
        `<tr><td style="padding:3px 14px 3px 0;color:#5f6368;white-space:nowrap;vertical-align:top">${esc(k)}</td>` +
        `<td style="padding:3px 0;vertical-align:top">${esc(v).replace(/\n/g, '<br>')}</td></tr>`,
    )
    .join('');
  return rangees ? `<table style="border-collapse:collapse;${POLICE}">${rangees}</table>` : paragraphe('—', '#80868b');
};
const encadre = (t, { fond = '#f8f9fa', bord = '#dadce0', mono = false } = {}) =>
  `<div style="background:${fond};border:1px solid ${bord};border-radius:6px;padding:10px 12px;white-space:pre-wrap;` +
  `${mono ? 'font-family:Consolas,Menlo,monospace;font-size:13px;' : ''}">${esc(t)}</div>`;

// Ce que l'IA a compris : catégorie, confiance, puis chaque information extraite (« Libellé : valeur »).
const infos = lignes(j["Infos extraites par l'IA"]).map((l) => {
  const i = l.indexOf(' : ');
  return i > 0 ? [l.slice(0, i), l.slice(i + 3)] : ['', l];
});

const alertes = lignes(j.Alertes);
const raisons = lignes(j.Raisons);
const actions = lignes(j['Actions BLG proposées (non exécutées)']);
const commentaires = lignes(j['Commentaires internes BLG à ajouter']);
const [coutResume, ...coutDetails] = String(j['Coût IA (estimation)'] || '—').split('\n');

const html = `<div style="${POLICE};max-width:720px">
<div style="background:${st.fond};border-left:6px solid ${st.couleur};border-radius:6px;padding:12px 16px">
  <div style="font-size:18px;font-weight:bold;color:${st.couleur}">${esc(st.titre)}</div>
  <div style="margin-top:4px">${esc(j['Résumé'])}</div>
</div>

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
${
  raisons.length
    ? `<b>Pourquoi le mail est laissé à un humain</b>${liste(raisons)}`
    : alertes.length
      ? paragraphe("La demande elle-même est valable, mais le client est à risque : rien n'est fait sans l'accord d'un humain.", '#b35c00')
      : paragraphe('Tous les contrôles sont passés.', '#1e7e34')
}
${tableau([
  ['Contrat', j.Contrat],
  ['Machine', j.Machine],
])}

${actions.length ? `${titre("🛠️ Actions proposées dans BLG (rien n'est exécuté)")}${liste(actions)}` : ''}

${commentaires.length ? `${titre('📝 Commentaires internes BLG à ajouter')}${encadre(commentaires.join('\n'), { mono: true })}` : ''}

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
