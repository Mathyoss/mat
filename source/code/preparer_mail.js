// Met chaque mail au même format, qu'il vienne d'Outlook ou des exemples.
// Ignore : les brouillons, les mails envoyés par notre propre boîte, et les mails déjà traités.

const R = $('Réglages').first().json;
const notreAdresse = String(R.adresse_boite || '').toLowerCase().trim();
const memoire = $getWorkflowStaticData('global');
const dejaTraites = new Set(memoire.mails_traites || []);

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

const resultats = [];
for (const item of $input.all()) {
  const m = item.json;
  const id = String(m.id || '');
  const de = String(m.from?.emailAddress?.address || m.sender?.emailAddress?.address || '')
    .toLowerCase()
    .trim();

  if (m.isDraft) continue;
  if (notreAdresse && de === notreAdresse) continue;
  if (id && dejaTraites.has(id)) continue;

  const contenu = m.body?.content ?? m.bodyPreview ?? '';
  const texte = String(m.body?.contentType || '').toLowerCase() === 'html' ? htmlVersTexte(contenu) : String(contenu).trim();

  resultats.push({
    json: {
      mail: {
        id,
        de,
        nom: m.from?.emailAddress?.name || '',
        objet: m.subject || '(sans objet)',
        texte,
        recu_le: m.receivedDateTime || new Date().toISOString(),
        source: m._exemple ? 'exemple' : 'outlook',
      },
    },
  });
}
return resultats;
