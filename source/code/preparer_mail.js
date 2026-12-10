// Met chaque mail au même format, qu'il vienne de Gmail, d'Outlook ou des exemples.
// Ignore : les brouillons, les mails envoyés par notre propre boîte (dont les fiches de
// traitement de l'agent), et les mails déjà traités.

const R = $('Réglages').first().json;
const notreAdresse = String(R.adresse_boite || '').toLowerCase().trim();
const memoire = $getWorkflowStaticData('global');
const dejaTraites = new Set(memoire.mails_traites || []);
const PREFIXE_FICHE = '[Fiche agent]';

function htmlVersTexte(html) {
  return String(html)
    .replace(/<(style|script|head)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function lireMail(m) {
  // Gmail (déclencheur Gmail, option « Simplify » désactivée)
  if (m.labelIds !== undefined || m.threadId !== undefined) {
    const expediteur = m.from?.value?.[0] || {};
    const etiquettes = m.labelIds || [];
    return {
      source: 'gmail',
      id: String(m.id || ''),
      fil: String(m.threadId || ''),
      de: String(expediteur.address || ''),
      nom: expediteur.name || '',
      objet: m.subject,
      texte: m.text ? String(m.text).trim() : htmlVersTexte(m.html || m.textAsHtml || ''),
      recu_le: m.date,
      brouillon: etiquettes.includes('DRAFT'),
      envoye_par_nous: etiquettes.includes('SENT'),
    };
  }
  // Outlook, ou mail d'exemple
  const contenu = m.body?.content ?? m.bodyPreview ?? '';
  return {
    source: m._exemple ? 'exemple' : 'outlook',
    id: String(m.id || ''),
    fil: String(m.conversationId || ''),
    de: String(m.from?.emailAddress?.address || m.sender?.emailAddress?.address || ''),
    nom: m.from?.emailAddress?.name || '',
    objet: m.subject,
    texte: String(m.body?.contentType || '').toLowerCase() === 'html' ? htmlVersTexte(contenu) : String(contenu).trim(),
    recu_le: m.receivedDateTime,
    brouillon: Boolean(m.isDraft),
    envoye_par_nous: false,
  };
}

const resultats = [];
$input.all().forEach((item, index) => {
  const m = lireMail(item.json);
  const de = m.de.toLowerCase().trim();
  const objet = String(m.objet || '').trim();

  if (m.brouillon || m.envoye_par_nous) return;
  if (notreAdresse && de === notreAdresse) return;
  if (objet.startsWith(PREFIXE_FICHE)) return;
  if (m.id && dejaTraites.has(m.id)) return;

  resultats.push({
    json: {
      mail: {
        id: m.id,
        fil: m.fil,
        de,
        nom: m.nom,
        objet: objet || '(sans objet)',
        texte: m.texte,
        recu_le: m.recu_le || new Date().toISOString(),
        source: m.source,
      },
    },
    pairedItem: { item: index },
  });
});

// Du plus ancien au plus récent, pour que les fiches arrivent dans l'ordre des mails.
const date = (r) => Date.parse(r.json.mail.recu_le) || 0;
return resultats.sort((a, b) => date(a) - date(b));
