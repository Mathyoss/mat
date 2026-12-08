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

return { json: { ...contexte, decision, brouillon } };
