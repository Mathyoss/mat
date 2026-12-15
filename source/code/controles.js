// 🔒 CONTRÔLES DE SÉCURITÉ — des règles fixes, sans IA.
// (Les fonctions du BLG simulé sont dans la bibliothèque, au début de ce code.)
// Trois issues possibles :
//   ✅ proposition : tout est bon, l'action est préparée et une réponse sera rédigée ;
//   ⚠️ alerte      : la demande est valable, mais le client est à risque (bloqué, impayés, Coface) :
//                    l'action et la réponse sont préparées, mais un humain décide avant tout ;
//   ✋ humain      : hors sujet, doute ou problème de sécurité : l'agent ne prépare rien.
// Le « plan » est la liste exacte des actions BLG, exécutée plus loin (seule pour les cas simples,
// après un clic de validation pour les autres).

const R = $('Réglages').first().json;
const { mail, analyse, blg, roles_autorises } = $json;
const MAX_JOURS = Number(R.prolongation_max_jours) || 30;
const MAX_MACHINES = 5; // au-delà, une nouvelle location reste à un humain
const MAX_DUREE_LOCATION = 90; // jours
const MAX_DELAI_LIVRAISON = 180; // jours

const etat = chargerBlg(R, mail.source);
const aujourdhui = dateDuJour();
const h = horodatage();
const raisons = [];
let alertes = [];
let actions = []; // actions BLG (texte lisible)
let plan = []; // actions BLG (format exécutable)
let faits = []; // faits validés, transmis à l'IA pour rédiger la réponse
let executionSimple = false; // prolongation ou arrêt : exécutable sans clic si aucune alerte
let contrat = null;
let ligne = null;
let client = null;
const humain = (raison) => {
  raisons.push(raison);
  return null;
};
// Libellé court de l'origine du prix, pour le commentaire interne.
const ORIGINE_PRIX = { cadre: 'contrat cadre', historique: 'dernier prix client', tarif: 'tarif general' };
// Prix proposé (règles fixes) : lignes lisibles pour la fiche, et champs ajoutés à l'action BLG.
function prixPourAction(code, categorie, debut, fin, quantite) {
  const p = prixPropose(etat, code, categorie, debut, fin);
  return {
    lignes: [`Prix proposé : ${textePrix(p, quantite)}`, ...p.infos.map((x) => `ℹ️ ${x}`)],
    champs: { prix_jour: p.prix_jour, source_prix: p.source, type_prix_libelle: ORIGINE_PRIX[p.type] || '', jours: p.jours },
  };
}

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
  if (liste.length === 0) return humain('Ni numéro de contrat, ni machine, et aucun contrat en cours pour cet expéditeur.');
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

// 3. Pour un devis ou une nouvelle location : le compte client de l'expéditeur.
//    S'il est contact de plusieurs clients, le nom de la société cité dans le mail tranche.
function trouverClient(societe) {
  const candidats = blg.clients_expediteur || [];
  if (candidats.length <= 1) return candidats[0] || null;
  const s = compacter(societe);
  const retenus = s ? candidats.filter((c) => compacter(c.nom).includes(s) || s.includes(compacter(c.nom))) : [];
  return retenus.length === 1 ? retenus[0] : undefined; // undefined : impossible de choisir
}

// 4. Faut-il demander au client de payer tout de suite ?
//    Oui pour un client à risque (alerte) ou portant l'étiquette « Paiement par avance ».
function motifsPaiement(code) {
  const motifs = [];
  const cl = etat.clients[code];
  if (cl && cl.etiquettes.some((e) => e.toLowerCase() === 'paiement par avance')) motifs.push('client « Paiement par avance »');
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
  humain("Mail hors périmètre (ce n'est ni une prolongation, ni un arrêt, ni un devis, ni une nouvelle location).");
} else if (analyse.confiance !== 'haute') {
  humain(`Demande pas assez claire (confiance de l'IA : ${analyse.confiance}).`);
} else if (analyse.categorie === 'prolongation' || analyse.categorie === 'arret') {
  contrat = trouverContrat() || null;
  ligne = contrat ? trouverLigne(contrat) || null : null;

  if (contrat && ligne) {
    const m = ligne.machine;
    const machineTexte = `${m.parc} (${m.modele})`;
    executionSimple = true;

    if (analyse.categorie === 'prolongation') {
      let nouvelle = analyse.nouvelle_date_fin;
      const jours = parseInt(analyse.prolongation_jours, 10);
      if (!nouvelle && jours > 0) nouvelle = ajouterJours(ligne.entree, jours);
      const limite = ajouterJours(ligne.entree, MAX_JOURS);
      if (!dateValide(nouvelle)) humain('Nouvelle date de fin absente ou illisible.');
      else if (nouvelle <= ligne.entree) humain(`La date demandée (${fr(nouvelle)}) n'est pas après la fin actuelle de la ${m.parc} (${fr(ligne.entree)}).`);
      else if (nouvelle > limite) humain(`Prolongation de plus de ${MAX_JOURS} jours (jusqu'au ${fr(nouvelle)}) : à valider par un humain.`);
      else if (reservationSuivante(etat, m.parc, contrat.numero, ligne.entree, nouvelle)) {
        const resa = reservationSuivante(etat, m.parc, contrat.numero, ligne.entree, nouvelle);
        humain(`La ${m.parc} est déjà réservée sur le contrat ${resa.contrat} à partir du ${fr(resa.debut)} : prolonger jusqu'au ${fr(nouvelle)} demande un arbitrage.`);
      } else {
        alertes = alertesClient(etat, contrat.client.code, R);
        const motifs = motifsPaiement(contrat.client.code);
        plan = [{
          op: 'prolonger', contrat: contrat.numero, machine: m.parc, ancienne_fin: ligne.entree, nouvelle_fin: nouvelle,
          paiement_immediat: motifs.length > 0, motif_paiement: motifs.join(', '),
        }];
        actions = [`Ligne ${machineTexte} : repousser la date de fin du ${fr(ligne.entree)} au ${fr(nouvelle)}`];
        if (nouvelle > contrat.date_fin_prevue) actions.push(`Contrat ${contrat.numero} : date de fin prévue ${fr(contrat.date_fin_prevue)} → ${fr(nouvelle)}`);
        faits = [
          'Demande : prolongation de location, acceptée.',
          `Machine : n° ${machineTexte}, catégorie « ${ligne.categorie} », chantier ${contrat.titre}.`,
          `Nouvelle date de fin : ${fr(nouvelle)} (au lieu du ${fr(ligne.entree)}).`,
        ];
        if (motifs.length) {
          actions.push(`Demander au client le paiement immédiat de la prolongation (${motifs.join(', ')})`);
          faits.push(`Paiement : ajoute cette phrase, telle quelle, dans la réponse : « ${R.phrase_paiement} »`);
        }
      }
    } else {
      const date = analyse.date_arret || aujourdhui;
      if (!dateValide(date)) humain("Date d'arrêt illisible.");
      else if (date < aujourdhui) humain(`Date d'arrêt dans le passé (${fr(date)}).`);
      else if (date > ligne.entree) humain(`Date d'arrêt (${fr(date)}) après la fin prévue de la ${m.parc} (${fr(ligne.entree)}) : c'est plutôt une prolongation.`);
      else {
        alertes = alertesClient(etat, contrat.client.code, R);
        const derniere = contrat.lignes.filter((l) => l.statut === 'En cours').length === 1;
        const contactLivraison = contrat.contacts.find((x) => x.role === 'livraison');
        plan = [{ op: 'arreter', contrat: contrat.numero, machine: m.parc, ancienne_fin: ligne.entree, date }];
        actions = [
          `Ligne ${machineTexte} : arrêter au ${fr(date)} (fin prévue : ${fr(ligne.entree)})`,
          `Créer le bon de retour : ${machineTexte}, le ${fr(date)}, chantier ${contrat.titre} – ${contrat.livraison.adresse} (GPS ${contrat.livraison.gps})${contactLivraison ? `, contact ${contactLivraison.nom}` : ''}`,
        ];
        if (derniere) actions.push(`C'était la dernière machine en cours du contrat ${contrat.numero}.`);
        faits = [
          'Demande : arrêt de location, prise en compte.',
          `Machine : n° ${machineTexte}, catégorie « ${ligne.categorie} », chantier ${contrat.titre}.`,
          `Date de fin de location : ${fr(date)}.`,
          "Suite : nous organisons nous-mêmes l'enlèvement du matériel sur le chantier.",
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
    // Un devis peut être demandé par un prospect inconnu : le client n'est retenu que s'il est sûr.
    const c = trouverClient(d.societe);
    client = c || null;
    if (client) alertes = alertesClient(etat, client.code, R);
    const manquant = [];
    if (!d.date_debut || !d.date_fin) manquant.push('les dates de location');
    if (!d.lieu) manquant.push('le lieu du chantier');
    if (!d.quantite) manquant.push('la quantité');
    const periode = d.date_debut && d.date_fin ? `du ${fr(d.date_debut)} au ${fr(d.date_fin)}` : 'non précisée';
    const pour = client ? `${client.nom} (${client.code})` : d.societe || mail.de;
    const cat = categorieDemandee(d.materiel);
    const nb = parseInt(String(d.quantite || '1').replace(/\D/g, '') || '1', 10) || 1;
    const prix = !cat.erreur && d.date_debut && d.date_fin ? prixPourAction(client ? client.code : null, cat.categorie, d.date_debut, d.date_fin, nb) : null;
    plan = [{
      op: 'devis', client: client ? client.code : null, demandeur: mail.de, nom: analyse.nom_contact || mail.nom || '',
      societe: d.societe || '', materiel: d.materiel, quantite: d.quantite || '', date_debut: d.date_debut || '',
      date_fin: d.date_fin || '', lieu: d.lieu || '', telephone: d.telephone || '', ...(prix ? prix.champs : {}),
    }];
    actions = [
      `Créer un devis brouillon pour ${pour} : ${d.quantite ? d.quantite + ' × ' : ''}${d.materiel}, période ${periode}${d.lieu ? ', ' + d.lieu : ''}`,
      ...(prix ? prix.lignes : [`Prix : à compléter par un humain (${cat.erreur ? cat.erreur : 'dates à préciser'})`]),
    ];
    faits = [
      'Demande : devis pour une nouvelle location, bien reçue. Le devis est en préparation et sera envoyé par un collaborateur.',
      `Matériel : ${d.quantite ? d.quantite + ' × ' : ''}${d.materiel}.`,
      `Période : ${periode}.`,
      d.lieu ? `Lieu : ${d.lieu}.` : '',
      manquant.length ? `Informations à demander au client pour finaliser le devis : ${manquant.join(', ')}.` : '',
      'Ne donne aucun prix ni aucune disponibilité.',
    ].filter(Boolean);
  }
} else if (analyse.categorie === 'location') {
  const d = analyse.devis || {};
  const quantite = parseInt(String(d.quantite || '1').replace(/\D/g, '') || '1', 10);
  const c = trouverClient(d.societe);
  if (c === null) humain(`L'expéditeur (${mail.de}) n'est le contact d'aucun client dans BLG : ouvrir un compte client et un contrat reste à un humain.`);
  else if (c === undefined) humain(`L'expéditeur est contact de plusieurs clients (${blg.clients_expediteur.map((x) => x.nom).join(', ')}) et le mail ne dit pas pour lequel.`);
  else {
    client = c;
    const cat = d.materiel ? categorieDemandee(d.materiel) : { erreur: 'matériel non précisé' };
    if (cat.erreur) humain(`Matériel : ${cat.erreur}.`);
    else if (!(quantite >= 1 && quantite <= MAX_MACHINES)) humain(`Quantité demandée (${d.quantite}) : au-delà de ${MAX_MACHINES} machines, un humain s'en occupe.`);
    else if (!dateValide(d.date_debut) || d.date_debut < aujourdhui) humain('Date de livraison absente, illisible ou dans le passé.');
    else if (joursEntre(aujourdhui, d.date_debut) > MAX_DELAI_LIVRAISON) humain(`Livraison dans plus de ${MAX_DELAI_LIVRAISON} jours : à voir par un humain.`);
    else if (!dateValide(d.date_fin) || d.date_fin < d.date_debut) humain('Date de fin de location absente ou incohérente.');
    else if (joursEntre(d.date_debut, d.date_fin) > MAX_DUREE_LOCATION) humain(`Location de plus de ${MAX_DUREE_LOCATION} jours : à voir par un humain.`);
    else if (!d.lieu) humain('Adresse de livraison absente.');
    else {
      const libres = machinesDisponibles(etat, cat.categorie, d.date_debut, d.date_fin);
      if (libres.length < quantite) {
        humain(`Pas assez de machines « ${cat.categorie} » libres du ${fr(d.date_debut)} au ${fr(d.date_fin)} : ${quantite} demandée(s), ${libres.length} libre(s).`);
      } else {
        alertes = alertesClient(etat, client.code, R);
        const motifs = motifsPaiement(client.code);
        const prevues = libres.slice(0, quantite);
        const titre = String(d.lieu).split(',').pop().trim() || d.lieu;
        const prix = prixPourAction(client.code, cat.categorie, d.date_debut, d.date_fin, quantite);
        plan = [{
          op: 'contrat', client: client.code, contact_email: mail.de, contact_nom: analyse.nom_contact || mail.nom || '',
          categorie: cat.categorie, quantite, date_debut: d.date_debut, date_fin: d.date_fin, adresse: d.lieu, titre,
          telephone: d.telephone || '', paiement_avant_livraison: motifs.length > 0, motif_paiement: motifs.join(', '),
          ...prix.champs,
        }];
        actions = [
          `Créer le contrat pour ${client.nom} (${client.code}) : ${quantite} × ${cat.categorie}, du ${fr(d.date_debut)} au ${fr(d.date_fin)}`,
          `Machines libres pour cette période : ${prevues.map((x) => `${x.parc} (${x.modele})`).join(', ')}`,
          `Livraison le ${fr(d.date_debut)} : ${d.lieu}`,
          ...prix.lignes,
        ];
        faits = [
          'Demande : nouvelle location, confirmée.',
          `Matériel : ${quantite} × ${cat.categorie}.`,
          `Période : du ${fr(d.date_debut)} au ${fr(d.date_fin)}.`,
          `Livraison : le ${fr(d.date_debut)} à l'adresse ${d.lieu}. Nous assurons nous-mêmes le transport.`,
          'Ne donne aucun prix.',
        ];
        if (motifs.length) {
          actions.push(`Demander le paiement avant la livraison (${motifs.join(', ')})`);
          faits.push('Paiement : précise que la livraison sera faite après réception du règlement.');
        }
      }
    }
  }
}

let statut = 'humain';
if (plan.length && raisons.length === 0) statut = alertes.length ? 'alerte' : 'proposition';

// Commentaires internes qui seront écrits dans BLG au moment de l'exécution (aperçu).
const commentaires = plan.map((op) => `${statut === 'alerte' ? '(si validé) ' : ''}${h} : ${texteCommentaire(op, { de: mail.de, valide: statut === 'alerte' })} / IA`);

const decision = {
  statut,
  raisons,
  alertes,
  actions: statut === 'humain' ? [] : actions,
  plan: statut === 'humain' ? [] : plan,
  execution_simple: statut === 'proposition' && executionSimple,
  commentaires: statut === 'humain' ? [] : commentaires,
  faits: statut === 'humain' ? [] : faits,
  contrat: contrat ? { numero: contrat.numero, titre: contrat.titre, client: `${contrat.client.nom} (${contrat.client.code})` } : null,
  client: client ? `${client.nom} (${client.code})` : null,
  fiche_client: resumeClient(etat, contrat ? contrat.client.code : client ? client.code : ''),
  machine: ligne ? `${ligne.machine.parc} – ${ligne.machine.modele} – n° série ${ligne.machine.serie}` : null,
};
return { json: { ...$json, decision } };
