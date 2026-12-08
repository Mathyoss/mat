// 🔒 CONTRÔLES DE SÉCURITÉ — des règles fixes, sans IA.
// Même si l'IA se trompe ou se fait manipuler, une action n'est proposée que si TOUTES
// les règles passent. Sinon, le mail est laissé à un humain et l'agent ne fait rien.

const R = $('Réglages').first().json;
const { mail, analyse, blg } = $json;
const MAX_JOURS = Number(R.prolongation_max_jours) || 30;

function dateDuJour(decalageJours = 0) {
  const d = new Date(Date.now() + decalageJours * 86400000);
  return d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }); // AAAA-MM-JJ
}
function dateValide(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) return false;
  const d = new Date(`${s}T12:00:00Z`);
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}
function ajouterJours(iso, n) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function fr(iso) {
  const [a, m, j] = iso.split('-');
  return `${j}/${m}/${a}`;
}

const aujourdhui = dateDuJour();
const raisons = [];
let action_blg = null;
let action_texte = '';
let faits = [];

function humain(raison) {
  raisons.push(raison);
}

// Trouve le contrat visé et vérifie que l'expéditeur a le droit d'agir dessus.
function contratAutorise() {
  let contrat = blg?.contrat || null;
  if (blg?.numero_demande && !contrat) {
    humain(`Contrat « ${blg.numero_demande} » introuvable dans BLG.`);
    return null;
  }
  if (!contrat) {
    const possibles = blg?.contrats_en_cours_expediteur || [];
    if (possibles.length === 1) contrat = possibles[0];
    else if (possibles.length === 0) {
      humain("Pas de numéro de contrat, et aucun contrat en cours à l'adresse de l'expéditeur.");
      return null;
    } else {
      humain(`Pas de numéro de contrat, et l'expéditeur a ${possibles.length} contrats en cours : impossible de savoir lequel.`);
      return null;
    }
  }
  if (!contrat.emails_autorises.includes(mail.de)) {
    humain(`⚠️ L'expéditeur (${mail.de}) n'est pas une adresse autorisée sur le contrat ${contrat.numero}.`);
    return null;
  }
  if (contrat.statut !== 'en_cours') {
    humain(`Le contrat ${contrat.numero} n'est pas en cours (statut : ${contrat.statut}).`);
    return null;
  }
  return contrat;
}

if (analyse.erreur) {
  humain(`L'IA n'a pas pu analyser le mail : ${analyse.erreur}.`);
} else if (mail.tronque) {
  humain('Mail trop long pour être traité automatiquement.');
} else if (analyse.tentative_manipulation) {
  humain("⚠️ Le mail contient des instructions adressées à l'IA : possible tentative de manipulation.");
} else if (analyse.categorie === 'autre') {
  humain('Mail hors périmètre (ce n\'est ni une prolongation, ni un arrêt, ni une demande de devis).');
} else if (analyse.confiance !== 'haute') {
  humain(`Demande pas assez claire (confiance de l'IA : ${analyse.confiance}).`);
} else if (analyse.categorie === 'prolongation') {
  const contrat = contratAutorise();
  if (contrat) {
    const nouvelle = analyse.nouvelle_date_fin;
    const limite = ajouterJours(contrat.date_fin, MAX_JOURS);
    if (!dateValide(nouvelle)) humain('Nouvelle date de fin absente ou illisible.');
    else if (nouvelle <= contrat.date_fin) humain(`La date demandée (${fr(nouvelle)}) n'est pas après la fin actuelle (${fr(contrat.date_fin)}).`);
    else if (nouvelle > limite) humain(`Prolongation de plus de ${MAX_JOURS} jours (jusqu'au ${fr(nouvelle)}) : à valider par un humain.`);
    else {
      action_blg = { type: 'prolonger', contrat: contrat.numero, date_fin_actuelle: contrat.date_fin, nouvelle_date_fin: nouvelle };
      action_texte = `Prolonger le contrat ${contrat.numero} (${contrat.materiel}) : fin le ${fr(contrat.date_fin)} → ${fr(nouvelle)}`;
      faits = [
        'Demande : prolongation de location, acceptée.',
        `Contrat : ${contrat.numero} (${contrat.materiel}).`,
        `Nouvelle date de fin : ${fr(nouvelle)} (au lieu du ${fr(contrat.date_fin)}).`,
      ];
    }
  }
} else if (analyse.categorie === 'arret') {
  const contrat = contratAutorise();
  if (contrat) {
    const date = analyse.date_arret || aujourdhui;
    if (!dateValide(date)) humain("Date d'arrêt illisible.");
    else if (date < aujourdhui) humain(`Date d'arrêt dans le passé (${fr(date)}).`);
    else if (date > contrat.date_fin) humain(`Date d'arrêt (${fr(date)}) après la fin prévue (${fr(contrat.date_fin)}) : c'est plutôt une prolongation.`);
    else {
      action_blg = { type: 'arreter', contrat: contrat.numero, date_arret: date };
      action_texte = `Arrêter le contrat ${contrat.numero} (${contrat.materiel}) le ${fr(date)} (fin prévue : ${fr(contrat.date_fin)})`;
      faits = [
        'Demande : arrêt de location, prise en compte.',
        `Contrat : ${contrat.numero} (${contrat.materiel}).`,
        `Date de fin de location : ${fr(date)}.`,
        'Suite : nous recontactons le client pour organiser la récupération du matériel.',
      ];
    }
  }
} else if (analyse.categorie === 'devis') {
  const d = analyse.devis || {};
  if (!d.materiel) humain('Demande de devis sans matériel précis.');
  else if (d.date_debut && (!dateValide(d.date_debut) || d.date_debut < aujourdhui)) humain('Date de début du devis illisible ou dans le passé.');
  else if (d.date_fin && (!dateValide(d.date_fin) || (d.date_debut && d.date_fin < d.date_debut))) humain('Date de fin du devis illisible ou avant la date de début.');
  else {
    const manquant = [];
    if (!d.date_debut || !d.date_fin) manquant.push('les dates de location');
    if (!d.lieu) manquant.push('le lieu du chantier');
    if (!d.quantite) manquant.push('la quantité');
    const periode = d.date_debut && d.date_fin ? `du ${fr(d.date_debut)} au ${fr(d.date_fin)}` : 'non précisée';
    action_blg = { type: 'creer_devis_brouillon', client: mail.de, societe: d.societe, materiel: d.materiel, quantite: d.quantite, date_debut: d.date_debut, date_fin: d.date_fin, lieu: d.lieu };
    action_texte = `Créer un devis brouillon pour ${d.societe || mail.de} : ${d.quantite ? d.quantite + ' × ' : ''}${d.materiel}, période ${periode}${d.lieu ? ', ' + d.lieu : ''}`;
    faits = [
      'Demande : devis pour une nouvelle location, bien reçue. Le devis est en préparation et sera envoyé par un collaborateur.',
      `Matériel : ${d.quantite ? d.quantite + ' × ' : ''}${d.materiel}.`,
      `Période : ${periode}.`,
      d.lieu ? `Lieu : ${d.lieu}.` : '',
      manquant.length ? `Informations à demander au client pour finaliser le devis : ${manquant.join(', ')}.` : '',
      'Ne donne aucun prix ni aucune disponibilité.',
    ].filter(Boolean);
  }
}

const decision = {
  statut: action_blg && raisons.length === 0 ? 'proposition' : 'humain',
  raisons,
  action_blg,
  action_texte,
  faits,
};
return { json: { ...$json, decision } };
