// Récupère le texte rédigé par Claude. En cas de problème, pas de brouillon :
// le mail est laissé à un humain.

const avant = $('Préparer la demande de réponse').item.json;
const rep = $json;
const { requete_ia, entetes, ...contexte } = avant;

let brouillon = '';
let probleme = '';
if (rep.error) {
  const detail = typeof rep.error === 'string' ? rep.error : rep.error.message || JSON.stringify(rep.error);
  probleme = `appel à Claude en échec : ${String(detail).slice(0, 300)}`;
} else if (rep.stop_reason === 'refusal') {
  probleme = 'Claude a refusé de rédiger la réponse';
} else if (rep.stop_reason === 'max_tokens') {
  probleme = 'réponse de Claude incomplète';
} else {
  brouillon = (rep.content || [])
    .filter((bloc) => bloc.type === 'text')
    .map((bloc) => bloc.text)
    .join('')
    .trim();
  if (!brouillon) probleme = 'réponse de Claude vide';
}

const decision = { ...contexte.decision };
if (probleme) {
  decision.statut = 'humain';
  decision.raisons = [...decision.raisons, `Rédaction de la réponse impossible : ${probleme}.`];
}

// Objet de la réponse : « Re: » + objet d'origine, précédé d'un avertissement si l'action
// attend une validation (alerte client, devis, nouveau contrat, ou exécution automatique coupée).
// EXECUTION_BLG est fixé à la construction du workflow : vrai si cette version exécute les actions.
const R = $('Réglages').first().json;
const autoActive = ['oui', 'yes', 'true', '1'].includes(String(R.execution_auto ?? '').trim().toLowerCase());
const sansClic = EXECUTION_BLG && autoActive && decision.statut === 'proposition' && decision.execution_simple;
let prefixe = '';
if (decision.statut === 'alerte') prefixe = '[ALERTE CLIENT - A VALIDER] ';
else if (EXECUTION_BLG && decision.statut === 'proposition' && !sansClic) prefixe = '[A VALIDER] ';
const objetOrigine = String(contexte.mail.objet || '').replace(/^(\s*re\s*:\s*)+/i, '');
const objet_reponse = `${prefixe}Re: ${objetOrigine}`;

// Jetons consommés, pour estimer le coût du mail dans le Journal.
const u = rep.usage;
const conso = [...(contexte.conso || [])];
if (u) {
  conso.push({
    etape: 'rédaction',
    modele: rep.model || requete_ia.model,
    entree: (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0),
    sortie: u.output_tokens || 0,
  });
}

return { json: { ...contexte, decision, brouillon, objet_reponse, conso } };
