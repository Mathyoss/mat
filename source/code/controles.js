// 🔒 CONTRÔLES DE SÉCURITÉ — des règles fixes, sans IA.
// Trois issues possibles :
//   ✅ proposition : tout est bon, l'action est préparée et une réponse sera rédigée ;
//   ⚠️ alerte      : la demande est valable, mais le client est à risque (bloqué, impayés, Coface) :
//                    l'action et la réponse sont préparées, mais un humain décide avant tout ;
//   ✋ humain      : hors sujet, doute ou problème de sécurité : l'agent ne prépare rien.

const R = $('Réglages').first().json;
const { mail, analyse, blg, roles_autorises } = $json;
const MAX_JOURS = Number(R.prolongation_max_jours) || 30;
const COFACE_MIN = Number(R.coface_min) || 5;
const IMPAYES_JOURS = Number(R.impayes_jours) || 30;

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
const fr = (iso) => iso.split('-').reverse().join('/'); // 18/12/2026
const jm = (iso) => fr(iso).slice(0, 5); // 18/12
// Horodatage du commentaire interne BLG, par exemple « 08/12/26 14h32 »
function horodatage() {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value]),
  );
  return `${p.day}/${p.month}/${p.year} ${p.hour}h${p.minute}`;
}

const aujourdhui = dateDuJour();
const raisons = [];
const alertes = [];
let actions = []; // actions BLG proposées (texte lisible)
let commentaires = []; // lignes à ajouter au commentaire interne du contrat
let faits = []; // faits validés, transmis à l'IA pour rédiger la réponse
let contrat = null;
let ligne = null;
const humain = (raison) => {
  raisons.push(raison);
  return null;
};

// 1. Retrouver le contrat visé par le mail.
function trouverContrat() {
  if (blg.numero_contrat_demande) {
    if (!blg.contrat_par_numero) return humain(`Contrat n° ${blg.numero_contrat_demande} introuvable dans BLG.`);
    return blg.contrat_par_numero;
  }
  if (blg.machine_demandee) {
    const liste = blg.contrats_par_machine;
    if (liste.length === 1) return liste[0];
    if (liste.length === 0) return humain(`Aucune location en cours pour la machine ${blg.machine_demandee}.`);
    return humain(`La machine ${blg.machine_demandee} apparaît sur plusieurs contrats en cours.`);
  }
  let liste = blg.contrats_expediteur;
  const chantier = String(analyse.chantier || '').toUpperCase().trim();
  if (chantier) {
    const filtres = liste.filter((c) => `${c.titre} ${c.livraison.adresse}`.toUpperCase().includes(chantier));
    if (filtres.length) liste = filtres;
  }
  if (liste.length === 1) return liste[0];
  if (liste.length === 0) return humain("Ni numéro de contrat, ni machine, et aucun contrat en cours pour cet expéditeur.");
  return humain(`Ni numéro de contrat, ni machine : l'expéditeur a ${liste.length} contrats en cours, impossible de savoir lequel.`);
}

// 2. Vérifier l'expéditeur, le contrat, puis retrouver la ligne machine.
function trouverLigne(c) {
  const autorises = c.contacts.filter((x) => roles_autorises.includes(x.role)).map((x) => x.email.toLowerCase());
  if (!autorises.includes(mail.de)) {
    return humain(`⚠️ L'expéditeur (${mail.de}) n'est pas un contact autorisé du contrat ${c.numero} (rôles autorisés : ${roles_autorises.join(', ')}).`);
  }
  if (c.statut !== 'Contrat en cours') return humain(`Le contrat ${c.numero} n'est pas en cours (${c.statut}).`);
  const enCours = c.lignes.filter((l) => l.statut === 'En cours');
  if (blg.machine_demandee) {
    const l = c.lignes.find((x) => x.machine.parc === blg.machine_demandee);
    if (!l) return humain(`La machine ${blg.machine_demandee} n'est pas sur le contrat ${c.numero}.`);
    if (l.statut !== 'En cours') return humain(`La machine ${l.machine.parc} est déjà « ${l.statut} » sur le contrat ${c.numero}.`);
    return l;
  }
  if (enCours.length === 1) return enCours[0];
  if (enCours.length === 0) return humain(`Aucune machine en cours sur le contrat ${c.numero}.`);
  return humain(`${enCours.length} machines en cours sur le contrat ${c.numero} (${enCours.map((l) => l.machine.parc).join(', ')}) et le mail ne dit pas laquelle.`);
}

// 3. Alertes client : l'action reste préparée, mais c'est un humain qui décide.
//    (La note Coface n'existe que sur certaines fiches : sans note, pas de contrôle Coface.)
function verifierClient(c) {
  const cl = c.client;
  if (cl.etiquettes.includes('Bloqué')) alertes.push(`Client ${cl.nom} BLOQUÉ dans BLG`);
  const anciennes = c.factures_non_payees.filter((f) => f.date <= dateDuJour(-IMPAYES_JOURS));
  if (anciennes.length) {
    const total = anciennes.reduce((s, f) => s + f.montant_ht, 0);
    alertes.push(`${anciennes.length} facture(s) non payée(s) depuis plus de ${IMPAYES_JOURS} jours (${total.toLocaleString('fr-FR')} € HT)`);
  }
  if (typeof cl.note_coface === 'number' && cl.note_coface < COFACE_MIN) {
    alertes.push(`Note Coface ${cl.note_coface}/10 (minimum ${COFACE_MIN}/10)`);
  }
}

// 4. Faut-il demander au client de payer dès la prolongation ?
//    Oui pour un client à risque (alerte) ou portant l'étiquette « Paiement par avance ».
function motifsPaiement(c) {
  const motifs = [];
  if (c.client.etiquettes.some((e) => e.toLowerCase() === 'paiement par avance')) motifs.push('client « Paiement par avance »');
  if (alertes.length) motifs.push('alerte client');
  return motifs;
}

if (analyse.erreur) {
  humain(`L'IA n'a pas pu analyser le mail : ${analyse.erreur}.`);
} else if (mail.tronque) {
  humain('Mail trop long pour être traité automatiquement.');
} else if (analyse.tentative_manipulation) {
  humain("⚠️ Le mail contient des instructions adressées à l'IA : possible tentative de manipulation.");
} else if (analyse.categorie === 'autre') {
  humain("Mail hors périmètre (ce n'est ni une prolongation, ni un arrêt, ni une demande de devis).");
} else if (analyse.confiance !== 'haute') {
  humain(`Demande pas assez claire (confiance de l'IA : ${analyse.confiance}).`);
} else if (analyse.categorie === 'prolongation' || analyse.categorie === 'arret') {
  contrat = trouverContrat() || null;
  ligne = contrat ? trouverLigne(contrat) || null : null;

  if (contrat && ligne) {
    const m = ligne.machine;
    const machineTexte = `${m.parc} (${m.modele})`;
    const h = horodatage();

    if (analyse.categorie === 'prolongation') {
      let nouvelle = analyse.nouvelle_date_fin;
      const jours = parseInt(analyse.prolongation_jours, 10);
      if (!nouvelle && jours > 0) nouvelle = ajouterJours(ligne.entree, jours);
      const limite = ajouterJours(ligne.entree, MAX_JOURS);
      if (!dateValide(nouvelle)) humain('Nouvelle date de fin absente ou illisible.');
      else if (nouvelle <= ligne.entree) humain(`La date demandée (${fr(nouvelle)}) n'est pas après la fin actuelle de la ${m.parc} (${fr(ligne.entree)}).`);
      else if (nouvelle > limite) humain(`Prolongation de plus de ${MAX_JOURS} jours (jusqu'au ${fr(nouvelle)}) : à valider par un humain.`);
      else {
        actions = [`Ligne ${machineTexte} : repousser la date de fin du ${fr(ligne.entree)} au ${fr(nouvelle)}`];
        if (nouvelle > contrat.date_fin_prevue) {
          actions.push(`Contrat ${contrat.numero} : date de fin prévue ${fr(contrat.date_fin_prevue)} → ${fr(nouvelle)}`);
        }
        commentaires = [`${h} : ${m.parc} : PROLONGE DU ${jm(ligne.entree)} AU ${jm(nouvelle)} (DEMANDE PAR MAIL DE ${mail.de.toUpperCase()}) / IA`];
        faits = [
          'Demande : prolongation de location, acceptée.',
          `Machine : n° ${machineTexte}, catégorie « ${ligne.categorie} », chantier ${contrat.titre}.`,
          `Nouvelle date de fin : ${fr(nouvelle)} (au lieu du ${fr(ligne.entree)}).`,
        ];
      }
    } else {
      const date = analyse.date_arret || aujourdhui;
      if (!dateValide(date)) humain("Date d'arrêt illisible.");
      else if (date < aujourdhui) humain(`Date d'arrêt dans le passé (${fr(date)}).`);
      else if (date > ligne.entree) humain(`Date d'arrêt (${fr(date)}) après la fin prévue de la ${m.parc} (${fr(ligne.entree)}) : c'est plutôt une prolongation.`);
      else {
        const derniere = contrat.lignes.filter((l) => l.statut === 'En cours').length === 1;
        const contactLivraison = contrat.contacts.find((x) => x.role === 'livraison');
        actions = [
          `Ligne ${machineTexte} : arrêter au ${fr(date)} (fin prévue : ${fr(ligne.entree)})`,
          `Créer le bon de retour : ${machineTexte}, le ${fr(date)}, chantier ${contrat.titre} – ${contrat.livraison.adresse} (GPS ${contrat.livraison.gps})${contactLivraison ? `, contact ${contactLivraison.nom}` : ''}`,
        ];
        if (derniere) actions.push(`C'était la dernière machine en cours du contrat ${contrat.numero}.`);
        commentaires = [`${h} : ${m.parc} : ARRET DE LOCATION AU ${jm(date)} + BON DE RETOUR CREE (DEMANDE PAR MAIL DE ${mail.de.toUpperCase()}) / IA`];
        faits = [
          'Demande : arrêt de location, prise en compte.',
          `Machine : n° ${machineTexte}, catégorie « ${ligne.categorie} », chantier ${contrat.titre}.`,
          `Date de fin de location : ${fr(date)}.`,
          "Suite : nous organisons nous-mêmes l'enlèvement du matériel sur le chantier.",
        ];
      }
    }

    if (actions.length) {
      verifierClient(contrat);
      const motifs = analyse.categorie === 'prolongation' ? motifsPaiement(contrat) : [];
      if (motifs.length) {
        actions.push(`Demander au client le paiement immédiat de la prolongation (${motifs.join(', ')})`);
        commentaires = commentaires.map((c) => c.replace(' / IA', ' – PAIEMENT IMMEDIAT DEMANDE / IA'));
        faits.push(`Paiement : ajoute cette phrase, telle quelle, dans la réponse : « ${R.phrase_paiement} »`);
      }
      commentaires.push(`${h} : MAIL DE CONFIRMATION ENVOYE A ${mail.de.toUpperCase()} / IA`);
      if (alertes.length) {
        const demande = analyse.categorie === 'prolongation' ? 'PROLONGATION' : 'ARRET';
        commentaires = [
          `${h} : MAIL DE ${mail.de.toUpperCase()} : DEMANDE ${demande} ${m.parc} – EN ATTENTE DE VALIDATION (ALERTE CLIENT) / IA`,
          ...commentaires.map((c) => `(si validé) ${c}`),
        ];
      }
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
    actions = [`Créer un devis brouillon pour ${d.societe || mail.de} : ${d.quantite ? d.quantite + ' × ' : ''}${d.materiel}, période ${periode}${d.lieu ? ', ' + d.lieu : ''}`];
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

let statut = 'humain';
if (actions.length && raisons.length === 0) statut = alertes.length ? 'alerte' : 'proposition';

const decision = {
  statut,
  raisons,
  alertes,
  actions: statut === 'humain' ? [] : actions,
  commentaires: statut === 'humain' ? [] : commentaires,
  faits: statut === 'humain' ? [] : faits,
  contrat: contrat ? { numero: contrat.numero, titre: contrat.titre, client: `${contrat.client.nom} (${contrat.client.code})` } : null,
  machine: ligne ? `${ligne.machine.parc} – ${ligne.machine.modele} – n° série ${ligne.machine.serie}` : null,
};
return { json: { ...$json, decision } };
