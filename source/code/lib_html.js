// ═════════════ BIBLIOTHÈQUE « MISE EN PAGE DES MAILS » (fiche et confirmation) ═════════════
// Tout texte venant d'un mail ou de BLG passe par esc() : il s'affiche comme du texte, jamais comme du code.
const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
const vide = (s) => !s || s === '—';
const lignesDe = (s) =>
  String(s || '')
    .split('\n')
    .map((x) => x.replace(/^•\s*/, '').trim())
    .filter((x) => x && x !== '—');

const POLICE = 'font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.45;color:#202124';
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
const bandeau = (texte, sousTitre, couleur, fond) =>
  `<div style="background:${fond};border-left:6px solid ${couleur};border-radius:6px;padding:12px 16px">` +
  `<div style="font-size:18px;font-weight:bold;color:${couleur}">${esc(texte)}</div>` +
  `${sousTitre ? `<div style="margin-top:4px">${esc(sousTitre)}</div>` : ''}</div>`;
// Bouton cliquable dans un mail (un lien, pas un vrai bouton : rien ne se passe sans le formulaire).
const bouton = (texte, url, couleur) =>
  `<a href="${esc(url)}" style="display:inline-block;background:${couleur};color:#ffffff;text-decoration:none;font-weight:bold;` +
  `padding:10px 18px;border-radius:6px;margin:4px 10px 4px 0">${esc(texte)}</a>`;
// ═════════════════════════════ FIN DE LA BIBLIOTHÈQUE ═════════════════════════════
