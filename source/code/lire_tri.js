// Lit la fiche remplie par Claude. En cas de problème (erreur réseau, refus, réponse
// incomplète ou mal formée), le mail est simplement laissé à un humain.

const avant = $('Préparer la demande de tri').item.json;
const reponse = $json;

function lireFiche(rep) {
  if (rep.error) {
    const detail = typeof rep.error === 'string' ? rep.error : rep.error.message || JSON.stringify(rep.error);
    throw new Error(`appel à Claude en échec : ${String(detail).slice(0, 300)}`);
  }
  if (rep.type === 'error') throw new Error(`Claude a renvoyé une erreur : ${rep.error?.message || ''}`);
  if (rep.stop_reason === 'refusal') throw new Error('Claude a refusé de traiter ce mail');
  if (rep.stop_reason === 'max_tokens') throw new Error('réponse de Claude incomplète');
  const texte = (rep.content || [])
    .filter((bloc) => bloc.type === 'text')
    .map((bloc) => bloc.text)
    .join('');
  if (!texte) throw new Error('réponse de Claude vide');
  const fiche = JSON.parse(texte);
  if (!['prolongation', 'arret', 'devis', 'autre'].includes(fiche.categorie)) {
    throw new Error(`catégorie inconnue : ${fiche.categorie}`);
  }
  return fiche;
}

let analyse;
try {
  analyse = lireFiche(reponse);
} catch (e) {
  analyse = { categorie: 'autre', confiance: 'faible', erreur: e.message };
}

return { json: { mail: avant.mail, analyse } };
