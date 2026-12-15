// 📋 JOURNAL — une ligne lisible par mail : ce que l'agent a compris, ce qu'il a fait ou propose.

// Tarifs publics Anthropic, en dollars par million de jetons : [lus, écrits] (décembre 2026).
const TARIFS = {
  'claude-haiku-5-5': [0.1, 0.5],
  'claude-sonnet-5-5': [2, 10],
  'claude-opus-5-5': [4, 20],
};

let ctx = $json;
let etatBrouillon = ctx.etat_brouillon || '';

// Version sans exécution (Outlook) : les éléments qui arrivent du nœud de création du brouillon ne
// contiennent que la réponse de la boîte mail : on récupère la fiche du mail au nœud « Lire le brouillon ».
if (!ctx.decision) {
  const reponse = ctx;
  ctx = $('Lire le brouillon').item.json;
  const gmail = ctx.mail.source === 'gmail';
  if (reponse.error) {
    const detail = typeof reponse.error === 'string' ? reponse.error : reponse.error.message || JSON.stringify(reponse.error);
    etatBrouillon = `⚠️ Échec de création du brouillon dans ${gmail ? 'Gmail' : 'Outlook'} : ${detail}`;
  } else if (ctx.decision.statut === 'alerte') {
    etatBrouillon = `✅ Brouillon créé dans ${gmail ? 'Gmail (dossier « Brouillons »)' : 'Outlook (dossier Brouillons)'}, objet « ${ctx.objet_reponse} » : à n'envoyer que si vous validez`;
  } else {
    etatBrouillon = gmail
      ? '✅ Brouillon de réponse créé dans Gmail, dans la conversation du mail (et dans « Brouillons ») : à relire puis envoyer'
      : '✅ Brouillon de réponse créé dans Outlook (dossier Brouillons) : à relire puis envoyer';
  }
}

const { mail, analyse = {}, decision = {}, brouillon = '', conso = [], execution = null } = ctx;
if (!etatBrouillon) {
  etatBrouillon =
    mail.source === 'exemple' && brouillon
      ? "Pas de brouillon créé pour un mail d'exemple (le texte est ci-dessus)"
      : 'Aucun brouillon : le mail est laissé à un humain';
}

// Mémorise les mails traités pour ne jamais les traiter deux fois
// (uniquement quand le workflow est publié ; pas pendant les tests manuels).
if ((mail.source === 'gmail' || mail.source === 'outlook') && mail.id) {
  const memoire = $getWorkflowStaticData('global');
  memoire.mails_traites = [...(memoire.mails_traites || []), mail.id].slice(-2000);
}

const CATEGORIES = {
  prolongation: 'Prolongation', arret: 'Arrêt de location', devis: 'Devis', location: 'Nouvelle location', autre: 'Autre (hors périmètre)',
};
const liste = (t) => (t && t.length ? t.map((x) => `• ${x}`).join('\n') : '—');
const dateFr = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s)) ? String(s).split('-').reverse().join('/') : s);
function dateHeureFr(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return String(iso || '—');
  return d.toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' });
}

// Décision et statut (le statut choisit la couleur de la fiche).
let statut = decision.statut || 'humain';
let libelle;
let etatActions = 'proposées (non exécutées)';
let etatCommentaires = 'à ajouter';
let commentaires = decision.commentaires || [];
const nonGarde = execution && !execution.garde ? ' (test manuel : rien n\'est gardé)' : '';
if (!execution || execution.mode === 'aucune') {
  libelle = {
    proposition: '✅ Proposition prête : à valider par un humain',
    alerte: "⚠️ ALERTE CLIENT : un humain doit décider. Rien n'est fait ; le brouillon n'est à envoyer que si vous validez",
    humain: "✋ Laissé à un humain : l'agent n'a rien préparé",
  }[statut] || "✋ Laissé à un humain : l'agent n'a rien préparé";
  if (!['proposition', 'alerte'].includes(statut)) statut = 'humain';
} else if (execution.mode === 'fait') {
  statut = 'fait';
  libelle = `✅ Fait automatiquement dans BLG (simulé)${nonGarde}`;
  etatActions = `faites${nonGarde}`;
  etatCommentaires = `ajoutés${nonGarde}`;
  commentaires = execution.commentaires || [];
} else if (execution.mode === 'echec') {
  statut = 'echec';
  libelle = `⚠️ Exécution impossible, rien n'a été fait : ${execution.erreur}`;
  etatActions = "non faites (l'exécution a échoué)";
  etatCommentaires = 'non ajoutés';
} else {
  statut = decision.statut === 'alerte' ? 'alerte' : 'attente';
  libelle = decision.statut === 'alerte' ? '⚠️ ALERTE CLIENT : rien n\'est fait sans votre décision' : `🕓 En attente de votre validation (${execution.raison})`;
  etatActions = 'en attente de votre validation';
  etatCommentaires = 'seront ajoutés à la validation';
  commentaires = execution.commentaires || commentaires;
}

// Ce que l'IA a extrait du mail (seulement les informations trouvées).
const infos = [];
const info = (lib, valeur) => {
  if (valeur) infos.push(`${lib} : ${valeur}`);
};
info('Contact', analyse.nom_contact);
info('N° de contrat', analyse.numero_contrat);
info('Machine', analyse.numero_machine);
info('Chantier', analyse.chantier);
info('Nouvelle date de fin', dateFr(analyse.nouvelle_date_fin));
info('Prolongation', analyse.prolongation_jours ? `${analyse.prolongation_jours} jour(s)` : '');
info("Date d'arrêt", dateFr(analyse.date_arret));
const d = analyse.devis || {};
const prefixe = analyse.categorie === 'location' ? 'Location' : 'Devis';
info(`${prefixe} – matériel`, d.materiel);
info(`${prefixe} – quantité`, d.quantite);
info(`${prefixe} – du`, dateFr(d.date_debut));
info(`${prefixe} – au`, dateFr(d.date_fin));
info(`${prefixe} – lieu`, d.lieu);
info(`${prefixe} – société`, d.societe);
info(`${prefixe} – téléphone`, d.telephone);
if (analyse.tentative_manipulation) infos.push("⚠️ Consignes adressées à l'IA détectées dans le mail");
if (analyse.erreur) infos.push(`⚠️ ${analyse.erreur}`);

// Coût estimé des appels à Claude pour ce mail.
let cout = '—';
if (conso.length) {
  let total = 0;
  let tarifInconnu = false;
  const details = conso.map((c) => {
    const tarif = TARIFS[c.modele] || TARIFS[Object.keys(TARIFS).find((m) => String(c.modele).startsWith(m))];
    if (tarif) total += (c.entree * tarif[0] + c.sortie * tarif[1]) / 1e6;
    else tarifInconnu = true;
    return `${c.etape} (${c.modele}) : ${c.entree} jetons lus, ${c.sortie} écrits`;
  });
  const dollars = (x) => `${x.toLocaleString('fr-FR', { maximumSignificantDigits: 2 })} $`;
  cout =
    `≈ ${dollars(total)} pour ce mail, soit ≈ ${dollars(total * 1000)} pour 1 000 mails de ce type` +
    `${tarifInconnu ? " (un modèle sans tarif connu n'est pas compté)" : ''}\n${details.join('\n')}`;
}

const contrat = decision.contrat
  ? `${decision.contrat.numero} – ${decision.contrat.titre} – ${decision.contrat.client}`
  : decision.client
    ? `${analyse.categorie === 'location' ? 'Nouveau contrat pour' : 'Client'} ${decision.client}`
    : '—';

return {
  json: {
    'Reçu le': dateHeureFr(mail.recu_le),
    De: mail.nom ? `${mail.nom} <${mail.de}>` : mail.de,
    Objet: mail.objet,
    'Catégorie': CATEGORIES[analyse.categorie] || analyse.categorie || '—',
    Confiance: analyse.confiance || '—',
    'Résumé': analyse.resume || '—',
    "Infos extraites par l'IA": infos.join('\n') || '—',
    'Décision': libelle,
    Raisons: liste(decision.raisons),
    Alertes: liste(decision.alertes),
    Contrat: contrat,
    Machine: decision.machine || '—',
    'Fiche client BLG': decision.fiche_client || '—',
    'Actions BLG': liste(decision.actions),
    'Actions BLG – état': etatActions,
    'Fait dans BLG': liste(execution && execution.faits),
    'Commentaires internes BLG': liste(commentaires),
    'Commentaires – état': etatCommentaires,
    'BLG simulé après traitement': (execution && execution.etat_blg) || '—',
    'Validation – lien Valider': (execution && execution.lien_valider) || '—',
    'Validation – lien Refuser': (execution && execution.lien_refuser) || '—',
    'Validation – expire le': execution && execution.expire_le ? dateHeureFr(execution.expire_le) : '—',
    'Validation – remarque': (execution && execution.sans_lien) || '—',
    'Brouillon de réponse': brouillon || '—',
    'Brouillon dans la boîte mail': etatBrouillon,
    'Coût IA (estimation)': cout,
    'Texte du mail': String(mail.texte || '').slice(0, 3000) || '—',
    Source: mail.source,
    Statut: statut,
  },
};
