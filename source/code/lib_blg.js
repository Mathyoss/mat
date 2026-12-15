// ═════════════ BIBLIOTHÈQUE « BLG SIMULÉ » (partagée par plusieurs nœuds) ═════════════
// ⚠️ BLG SIMULÉ — aucune donnée réelle n'est lue ni modifiée. Toutes les données sont inventées.
// La structure reprend celle de BLG : un contrat (client, chantier, contacts, étiquettes,
// factures non payées, commentaires internes) contient une ligne par machine.
// L'état du BLG simulé est gardé dans la mémoire du workflow : il évolue quand l'agent prolonge,
// arrête, crée un bon de retour, un devis ou un contrat. n8n ne garde cette mémoire que pour les
// exécutions « en production » (workflow publié) : pendant un test manuel, tout est oublié à la fin.
// Quand l'API BLG sera ouverte, ces fonctions seront remplacées par des appels à l'API.

const VERSION_BLG = 2;
const CONTRAT_SANS_ADRESSE_TEST = '30006';
// Une machine doit être rendue au moins la veille d'une nouvelle livraison (temps de transport).
const MARGE_TRANSPORT_JOURS = 1;
// Seuls ces contacts peuvent faire une demande (pas le contact de facturation).
const ROLES_AUTORISES = ['commercial', 'livraison', 'signataire'];
// Catégories du parc simulé, et mots qui permettent de les reconnaître dans une demande.
const CATALOGUE = [
  { categorie: 'Nacelles articulées Diesel ARD 12', mots: ['nacelle'], hauteur_m: 12 },
  { categorie: 'Chargeuses compactes', mots: ['chargeuse'] },
  { categorie: 'Plaques vibrantes', mots: ['plaque vibrante', 'plaque'] },
  { categorie: 'Mini-pelles 1,5 t', mots: ['mini-pelle', 'minipelle', 'mini pelle', 'pelle'] },
];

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
const joursEntre = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
const fr = (iso) => String(iso || '').split('-').reverse().join('/'); // 18/12/2026
const jm = (iso) => fr(iso).slice(0, 5); // 18/12
// Horodatage des commentaires internes BLG, par exemple « 08/12/26 14h32 »
function horodatage() {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value]),
  );
  return `${p.day}/${p.month}/${p.year} ${p.hour}h${p.minute}`;
}
const copie = (o) => JSON.parse(JSON.stringify(o));
const simplifier = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const compacter = (s) => simplifier(s).replace(/[^a-z0-9]/g, '');
// Texte des commentaires internes : en majuscules, sans accents, sur une ligne.
const majuscules = (s) => simplifier(s).toUpperCase().replace(/\s+/g, ' ').trim();

// ───────────── Données de départ (inventées), dates calculées à partir du jour de création ─────────────
function donneesDeBase() {
  const J = dateDuJour;
  const nacelle = 'Nacelles articulées Diesel ARD 12';
  const clients = {
    CL0001: { code: 'CL0001', nom: 'BTP EXEMPLE', etiquettes: ['Client'], note_coface: 7 },
    // La note Coface n'existe que sur certaines fiches client : null = pas de note.
    CL0002: { code: 'CL0002', nom: 'PAYSAGES MARTIN', etiquettes: ['Client'], note_coface: null },
    CL0003: { code: 'CL0003', nom: 'CONSTRUCTIONS RISQUE', etiquettes: ['Bloqué', 'Client'], note_coface: 3 },
    CL0004: { code: 'CL0004', nom: 'TRAVAUX AVANCE', etiquettes: ['Client', 'Paiement par avance'], note_coface: null },
    CL0005: { code: 'CL0005', nom: 'ENTREPRISE TIERCE', etiquettes: ['Client'], note_coface: 8 },
  };
  const contactsBtp = [
    { id: 'C000101', role: 'commercial', nom: 'M. Paul DURAND', email: 'client.test@exemple.fr' },
    { id: 'C000101', role: 'livraison', nom: 'M. Paul DURAND', email: 'client.test@exemple.fr' },
    { id: 'C000102', role: 'facturation', nom: 'Service comptabilité', email: 'compta@btp-exemple.fr' },
  ];
  const ligne = (parc, serie, modele, categorie, statut, sortie, entree) => ({
    machine: { parc, serie, modele }, categorie, statut, sortie, entree, arrete_au: statut === 'Terminé' ? entree : null,
  });
  const contrat = (numero, titre, client, adresse, gps, contacts, debut, fin, lignes, factures = []) => ({
    numero, titre, type: 'Location courte durée', statut: fin < J(0) ? 'Contrat terminé' : 'Contrat en cours', client,
    livraison: { adresse, gps }, contacts, etiquettes: [], date_debut: debut, date_fin_prevue: fin,
    factures_non_payees: factures, lignes, commentaires: [],
  });
  const contrats = [
    contrat('30001', 'HAGUENAU', 'CL0001', 'CHANTIER RN4 – ZONE ARTISANALE NORD, HAGUENAU', '48.8100, 7.7900', contactsBtp, J(-60), J(2), [
      ligne('4101A', '0300000001', '340AJ', nacelle, 'Terminé', J(-60), J(-10)),
      ligne('4102A', '0300000002', '340AJ', nacelle, 'En cours', J(-9), J(2)),
    ]),
    contrat('30002', 'STRASBOURG', 'CL0001', 'CHANTIER QUAI DES BATELIERS, STRASBOURG', '48.5800, 7.7500', contactsBtp, J(-20), J(10), [
      ligne('4201A', 'MAN0000000001', 'MANGO12', nacelle, 'En cours', J(-20), J(10)),
      ligne('4202A', '0300000003', '340AJ', nacelle, 'En cours', J(-15), J(10)),
    ]),
    contrat('30003', 'OBERNAI', 'CL0002', 'CHANTIER PARC MUNICIPAL, OBERNAI', '48.4600, 7.4800', [
      { id: 'C000201', role: 'commercial', nom: 'Mme Sophie MARTIN', email: 'martin.paysage@exemple.fr' },
      { id: 'C000201', role: 'livraison', nom: 'Mme Sophie MARTIN', email: 'martin.paysage@exemple.fr' },
    ], J(-20), J(5), [ligne('4301A', 'CHG0000000001', 'S70', 'Chargeuses compactes', 'En cours', J(-20), J(5))]),
    contrat('30004', 'SELESTAT', 'CL0003', 'CHANTIER ROUTE DE COLMAR, SELESTAT', '48.2600, 7.4500', [
      { id: 'C000301', role: 'commercial', nom: 'M. Jean RISQUE', email: 'j.risque@constructions-risque.fr' },
    ], J(-90), J(3), [ligne('4401A', '0300000004', '340AJ', nacelle, 'En cours', J(-90), J(3))], [
      { numero: 'FCL-EX-0001', date: J(-75), montant_ht: 1200 },
      { numero: 'FCL-EX-0002', date: J(-45), montant_ht: 950 },
    ]),
    contrat('30005', 'MOLSHEIM', 'CL0004', 'CHANTIER ECOLE JEAN MOULIN, MOLSHEIM', '48.5400, 7.4900', [
      { id: 'C000401', role: 'commercial', nom: 'Mme Lucie AVANCE', email: 'l.avance@travaux-avance.fr' },
    ], J(-10), J(4), [ligne('4501A', '0300000005', '340AJ', nacelle, 'En cours', J(-10), J(4))]),
    contrat('30006', 'COLMAR', 'CL0005', 'CHANTIER AVENUE DE LA REPUBLIQUE, COLMAR', '48.0800, 7.3600', [
      { id: 'C000501', role: 'commercial', nom: 'M. Marc TIERS', email: 'm.tiers@entreprise-tierce.fr' },
    ], J(-5), J(6), [ligne('4601A', '0300000006', '340AJ', nacelle, 'En cours', J(-5), J(6))]),
    contrat('29950', 'ROSHEIM', 'CL0002', 'CHANTIER RUE DU MOULIN, ROSHEIM', '48.5000, 7.4700', [
      { id: 'C000201', role: 'commercial', nom: 'Mme Sophie MARTIN', email: 'martin.paysage@exemple.fr' },
    ], J(-80), J(-40), [ligne('4302A', 'PLQ0000000001', 'PV50', 'Plaques vibrantes', 'Terminé', J(-80), J(-40))]),
  ];
  // Le parc : les machines des contrats, plus des machines libres en dépôt.
  const parc = [];
  for (const c of contrats) for (const l of c.lignes) parc.push({ ...l.machine, categorie: l.categorie });
  parc.push(
    { parc: '4103A', serie: '0300000007', modele: '340AJ', categorie: nacelle },
    { parc: '4104A', serie: '0300000008', modele: '340AJ', categorie: nacelle },
    { parc: '4303A', serie: 'CHG0000000002', modele: 'S70', categorie: 'Chargeuses compactes' },
    { parc: '4304A', serie: 'PLQ0000000002', modele: 'PV50', categorie: 'Plaques vibrantes' },
    { parc: '4701A', serie: 'MP00000000001', modele: 'MP15', categorie: 'Mini-pelles 1,5 t' },
    { parc: '4702A', serie: 'MP00000000002', modele: 'MP15', categorie: 'Mini-pelles 1,5 t' },
  );
  return {
    clients, contrats, parc,
    devis: [], bons_retour: [], en_attente: {},
    compteurs: { contrat: 30007, devis: 1, bon_retour: 1 },
  };
}

// ───────────── Mémoire ─────────────
// Les mails d'exemple travaillent sur un BLG neuf à chaque test ; les vrais mails, sur le BLG gardé.
// Le BLG gardé est recréé si on change le réglage « blg_simule_jeu », ou chaque jour tant que
// l'agent n'y a rien changé (pour que les dates des faux contrats restent actuelles).
function cleBlg(source) {
  return source === 'exemple' ? 'blg_exemples' : 'blg';
}
function chargerBlg(R, source) {
  const memoire = $getWorkflowStaticData('global');
  const cle = cleBlg(source);
  const jeu = String(R?.blg_simule_jeu ?? '1').trim();
  let etat = memoire[cle];
  const perime =
    !etat ||
    etat.version !== VERSION_BLG ||
    (cle === 'blg' && etat.jeu !== jeu) ||
    (cle === 'blg' && !etat.modifie && etat.jour !== dateDuJour()) ||
    (cle === 'blg_exemples' && etat.execution !== $execution.id);
  if (perime) {
    etat = { version: VERSION_BLG, jeu, jour: dateDuJour(), modifie: false, execution: $execution.id, ...donneesDeBase() };
    memoire[cle] = etat;
  }
  // Les machines réservées sont livrées le jour prévu : la ligne passe « En cours ».
  for (const c of etat.contrats) {
    for (const l of c.lignes) if (l.statut === 'Réservé' && l.sortie <= dateDuJour()) l.statut = 'En cours';
  }
  // Ménage : les validations expirées sont oubliées.
  for (const [jeton, attente] of Object.entries(etat.en_attente || {})) {
    if (attente.expire_le < new Date().toISOString()) delete etat.en_attente[jeton];
  }
  return etat;
}
// Remplace l'état gardé par la nouvelle version (une seule écriture, à la fin de chaque changement).
function enregistrerBlg(source, etat) {
  const memoire = $getWorkflowStaticData('global');
  memoire[cleBlg(source)] = copie(etat);
}

// ───────────── Lectures ─────────────
// Vue de lecture : chaque contrat avec sa fiche client, et l'adresse de test (réglage
// « email_client_test ») ajoutée comme contact « signataire » de tous les contrats, sauf le 30006.
function vueContrats(etat, adresseTest) {
  const a = String(adresseTest || '').toLowerCase().trim();
  return etat.contrats.map((c) => {
    const v = copie(c);
    v.client = { ...etat.clients[c.client] };
    if (a && c.numero !== CONTRAT_SANS_ADRESSE_TEST && !v.contacts.some((x) => x.email.toLowerCase() === a)) {
      v.contacts.push({ id: 'C000199', role: 'signataire', nom: 'Adresse de test', email: a });
    }
    return v;
  });
}
const emailsAutorises = (c) => c.contacts.filter((x) => ROLES_AUTORISES.includes(x.role)).map((x) => x.email.toLowerCase());

// Codes des clients dont l'expéditeur est un contact autorisé (sur au moins un contrat).
function clientsDeLExpediteur(vue, email) {
  return [...new Set(vue.filter((c) => emailsAutorises(c).includes(email)).map((c) => c.client.code))];
}

// Périodes où chaque machine est louée ou réservée (lignes en cours ou arrêtées pas encore rendues).
function engagements(etat) {
  const res = {};
  for (const c of etat.contrats) {
    for (const l of c.lignes) {
      if (!['En cours', 'Arrêté', 'Réservé'].includes(l.statut)) continue;
      (res[l.machine.parc] = res[l.machine.parc] || []).push({ contrat: c.numero, debut: l.sortie, fin: l.arrete_au || l.entree });
    }
  }
  return res;
}

// Machines de la catégorie libres pendant toute la période demandée (marge de transport comprise),
// en commençant par celles qui sont au dépôt, puis celles qui rentrent le plus tôt.
function machinesDisponibles(etat, categorie, debut, fin) {
  const eng = engagements(etat);
  const debutMarge = ajouterJours(debut, -MARGE_TRANSPORT_JOURS);
  const finMarge = ajouterJours(fin, MARGE_TRANSPORT_JOURS);
  const derniereFin = (m) => (eng[m.parc] || []).reduce((max, e) => (e.fin > max ? e.fin : max), '');
  return etat.parc
    .filter((m) => m.categorie === categorie)
    .filter((m) => !(eng[m.parc] || []).some((e) => e.debut <= finMarge && e.fin >= debutMarge))
    .sort((a, b) => (derniereFin(a) < derniereFin(b) ? -1 : derniereFin(a) > derniereFin(b) ? 1 : 0));
}

// La machine est-elle déjà réservée sur un AUTRE contrat, avant la nouvelle fin demandée ?
// (par exemple : louée à un autre client à partir du lendemain de sa fin actuelle)
function reservationSuivante(etat, parc, contratActuel, finActuelle, nouvelleFin) {
  const limite = ajouterJours(nouvelleFin, MARGE_TRANSPORT_JOURS);
  for (const c of etat.contrats) {
    if (c.numero === contratActuel) continue;
    for (const l of c.lignes) {
      if (l.machine.parc !== parc || !['En cours', 'Arrêté', 'Réservé'].includes(l.statut)) continue;
      if (l.sortie >= finActuelle && l.sortie <= limite) return { contrat: c.numero, debut: l.sortie };
    }
  }
  return null;
}

// Reconnaît la catégorie du parc dans le matériel demandé (« 2 nacelles 12 m », « une mini-pelle »).
function categorieDemandee(texte) {
  const t = simplifier(texte);
  const cat = CATALOGUE.find((c) => c.mots.some((m) => t.includes(m)));
  if (!cat) return { erreur: `« ${texte} » ne correspond à aucune catégorie du parc simulé` };
  const h = t.match(/(\d+(?:[.,]\d+)?)\s*(?:m|metres?)\b/);
  if (cat.hauteur_m && h && Math.round(parseFloat(h[1].replace(',', '.'))) !== cat.hauteur_m) {
    return { erreur: `hauteur de ${h[1]} m demandée, le parc simulé n'a que des nacelles de ${cat.hauteur_m} m` };
  }
  return { categorie: cat.categorie };
}

// Alertes sur la fiche client : bloqué, impayés anciens (tous contrats confondus), note Coface basse.
function alertesClient(etat, code, R) {
  const cl = etat.clients[code];
  const alertes = [];
  if (!cl) return alertes;
  const IMPAYES_JOURS = Number(R?.impayes_jours) || 30;
  const COFACE_MIN = Number(R?.coface_min) || 5;
  if (cl.etiquettes.includes('Bloqué')) alertes.push(`Client ${cl.nom} BLOQUÉ dans BLG`);
  const factures = etat.contrats.filter((c) => c.client === code).flatMap((c) => c.factures_non_payees || []);
  const anciennes = factures.filter((f) => f.date <= dateDuJour(-IMPAYES_JOURS));
  if (anciennes.length) {
    const total = anciennes.reduce((s, f) => s + f.montant_ht, 0);
    alertes.push(`${anciennes.length} facture(s) non payée(s) depuis plus de ${IMPAYES_JOURS} jours (${total.toLocaleString('fr-FR')} € HT)`);
  }
  // La note Coface n'existe que sur certaines fiches : sans note, pas de contrôle Coface.
  if (typeof cl.note_coface === 'number' && cl.note_coface < COFACE_MIN) {
    alertes.push(`Note Coface ${cl.note_coface}/10 (minimum ${COFACE_MIN}/10)`);
  }
  return alertes;
}

// ───────────── Écritures ─────────────
// Texte du commentaire interne d'une action (sans l'horodatage ni la signature « / IA »).
function texteCommentaire(op, ctx) {
  const qui = `DEMANDE PAR MAIL DE ${String(ctx.de || '').toUpperCase()}${ctx.valide ? ', VALIDE PAR UN HUMAIN' : ''}`;
  const remarque = ctx.remarque ? ` – REMARQUE : ${majuscules(ctx.remarque)}` : '';
  if (op.op === 'prolonger') {
    return `${op.machine} : PROLONGE DU ${jm(op.ancienne_fin)} AU ${jm(op.nouvelle_fin)} (${qui})${op.paiement_immediat ? ' – PAIEMENT IMMEDIAT DEMANDE' : ''}${remarque}`;
  }
  if (op.op === 'arreter') {
    return `${op.machine} : ARRET DE LOCATION AU ${jm(op.date)} + BON DE RETOUR ${op.numero_bon ? op.numero_bon + ' ' : ''}CREE (${qui})${remarque}`;
  }
  if (op.op === 'devis') {
    return `DEVIS ${op.numero ? op.numero + ' ' : ''}CREE EN BROUILLON, PRIX A COMPLETER : ${op.quantite || '?'} × ${majuscules(op.materiel)} (${qui})${remarque}`;
  }
  if (op.op === 'contrat') {
    return `CONTRAT CREE : ${op.quantite} × ${majuscules(op.categorie)} DU ${jm(op.date_debut)} AU ${jm(op.date_fin)}, LIVRAISON ${majuscules(op.adresse)} (${qui})${op.paiement_avant_livraison ? ' – PAIEMENT AVANT LIVRAISON DEMANDE' : ''}${remarque}`;
  }
  return `${op.op} (${qui})`;
}

// Applique un plan d'actions, tout ou rien : si une vérification échoue, rien n'est changé.
// ctx : { de, valide, remarque, brouillon } — brouillon : une réponse attend en brouillon.
function appliquerPlan(etatActuel, plan, ctx) {
  const etat = copie(etatActuel);
  const h = horodatage();
  const faits = [];
  const commentaires = [];
  const touches = [];
  let ciblePrincipale = null;
  const noter = (cible, texte) => {
    const ligneCommentaire = `${h} : ${texte} / IA`;
    (cible.commentaires = cible.commentaires || []).push(ligneCommentaire);
    commentaires.push(ligneCommentaire);
  };
  const echec = (erreur) => ({ ok: false, erreur, faits: [], commentaires: [], touches: [], etat: etatActuel });

  for (const op of plan) {
    if (op.op === 'prolonger' || op.op === 'arreter') {
      const c = etat.contrats.find((x) => x.numero === op.contrat);
      const l = c && c.lignes.find((x) => x.machine.parc === op.machine);
      if (!c || !l) return echec(`ligne ${op.machine} introuvable sur le contrat ${op.contrat}`);
      if (l.statut !== 'En cours') return echec(`la ${op.machine} n'est plus en cours sur le contrat ${c.numero} (${l.statut})`);
      if (l.entree !== op.ancienne_fin) {
        return echec(`la fin de location de la ${op.machine} a changé entre-temps (${fr(l.entree)} au lieu du ${fr(op.ancienne_fin)})`);
      }
      if (op.op === 'prolonger') {
        const resa = reservationSuivante(etat, op.machine, c.numero, l.entree, op.nouvelle_fin);
        if (resa) return echec(`la ${op.machine} est réservée sur le contrat ${resa.contrat} à partir du ${fr(resa.debut)}`);
        l.entree = op.nouvelle_fin;
        if (op.nouvelle_fin > c.date_fin_prevue) c.date_fin_prevue = op.nouvelle_fin;
        faits.push(`Contrat ${c.numero}, ligne ${op.machine} : fin de location repoussée du ${fr(op.ancienne_fin)} au ${fr(op.nouvelle_fin)}.`);
        if (op.paiement_immediat) faits.push(`Paiement immédiat demandé (${op.motif_paiement}).`);
        noter(c, texteCommentaire(op, ctx));
      } else {
        if (op.date < dateDuJour()) return echec(`la date d'arrêt (${fr(op.date)}) est maintenant dans le passé`);
        l.statut = 'Arrêté';
        l.arrete_au = op.date;
        l.entree = op.date;
        const numero = `BR-${String(etat.compteurs.bon_retour++).padStart(4, '0')}`;
        const contactLivraison = c.contacts.find((x) => x.role === 'livraison');
        etat.bons_retour.push({
          numero, contrat: c.numero, machine: op.machine, modele: l.machine.modele, date: op.date,
          adresse: c.livraison.adresse, gps: c.livraison.gps, contact: contactLivraison ? contactLivraison.nom : '', cree_le: h,
        });
        faits.push(`Contrat ${c.numero}, ligne ${op.machine} : location arrêtée au ${fr(op.date)}.`);
        faits.push(`Bon de retour ${numero} créé : ${op.machine} le ${fr(op.date)}, ${c.livraison.adresse}.`);
        noter(c, texteCommentaire({ ...op, numero_bon: numero }, ctx));
        if (!c.lignes.some((x) => x.statut === 'En cours')) {
          c.statut = 'Contrat arrêté (retours à faire)';
          faits.push(`C'était la dernière machine en cours : le contrat ${c.numero} est arrêté.`);
        }
        touches.push({ type: 'bon_retour', numero });
      }
      touches.unshift({ type: 'contrat', numero: c.numero });
      ciblePrincipale = ciblePrincipale || c;
    } else if (op.op === 'devis') {
      const numero = `DV-${String(etat.compteurs.devis++).padStart(4, '0')}`;
      const devis = { ...op, numero, statut: 'Brouillon (prix à compléter)', cree_le: h, commentaires: [] };
      delete devis.op;
      etat.devis.push(devis);
      faits.push(`Devis ${numero} créé en brouillon (prix à compléter) : ${op.quantite || '?'} × ${op.materiel}.`);
      noter(devis, texteCommentaire({ ...op, numero }, ctx));
      touches.push({ type: 'devis', numero });
      ciblePrincipale = ciblePrincipale || devis;
    } else if (op.op === 'contrat') {
      if (!etat.clients[op.client]) return echec(`client ${op.client} introuvable`);
      const libres = machinesDisponibles(etat, op.categorie, op.date_debut, op.date_fin);
      if (libres.length < op.quantite) {
        return echec(`plus assez de machines « ${op.categorie} » libres (${op.quantite} demandée(s), ${libres.length} libre(s))`);
      }
      const machines = libres.slice(0, op.quantite);
      const numero = String(etat.compteurs.contrat++);
      const nouveau = {
        numero,
        titre: majuscules(op.titre || op.adresse).slice(0, 40),
        type: 'Location courte durée',
        statut: 'Contrat en cours',
        client: op.client,
        livraison: { adresse: majuscules(op.adresse), gps: '' },
        contacts: [
          { id: 'C000900', role: 'commercial', nom: op.contact_nom || op.contact_email, email: op.contact_email },
          { id: 'C000900', role: 'livraison', nom: op.contact_nom || op.contact_email, email: op.contact_email },
        ],
        etiquettes: [],
        date_debut: op.date_debut,
        date_fin_prevue: op.date_fin,
        factures_non_payees: [],
        // Pas encore livrée : la ligne est « Réservé » jusqu'au jour de livraison.
        lignes: machines.map((m) => ({
          machine: { parc: m.parc, serie: m.serie, modele: m.modele }, categorie: m.categorie,
          statut: op.date_debut <= dateDuJour() ? 'En cours' : 'Réservé', sortie: op.date_debut, entree: op.date_fin, arrete_au: null,
        })),
        commentaires: [],
      };
      etat.contrats.push(nouveau);
      faits.push(`Contrat ${numero} créé pour ${etat.clients[op.client].nom} : ${machines.map((m) => `${m.parc} (${m.modele})`).join(', ')}, du ${fr(op.date_debut)} au ${fr(op.date_fin)}.`);
      faits.push(`Livraison prévue le ${fr(op.date_debut)} : ${op.adresse}.`);
      if (op.paiement_avant_livraison) faits.push(`Paiement avant livraison demandé (${op.motif_paiement}).`);
      noter(nouveau, texteCommentaire(op, ctx));
      touches.push({ type: 'contrat', numero });
      ciblePrincipale = ciblePrincipale || nouveau;
    } else {
      return echec(`action inconnue : ${op.op}`);
    }
  }
  if (ctx.brouillon && ciblePrincipale) {
    noter(ciblePrincipale, `REPONSE AU CLIENT PREPAREE EN BROUILLON POUR ${String(ctx.de || '').toUpperCase()} (A RELIRE PUIS ENVOYER)`);
  }
  etat.modifie = true;
  return { ok: true, erreur: '', faits, commentaires, touches, etat };
}

// Résumé lisible de ce qui a changé, pour la fiche (contrats, bons de retour, devis concernés).
function resumeEtat(etat, touches) {
  const lignes = [];
  const vus = new Set();
  for (const t of touches) {
    const cle = `${t.type}-${t.numero}`;
    if (vus.has(cle)) continue;
    vus.add(cle);
    if (t.type === 'contrat') {
      const c = etat.contrats.find((x) => x.numero === t.numero);
      if (!c) continue;
      const cl = etat.clients[c.client];
      lignes.push(`Contrat ${c.numero} – ${c.titre} – ${cl ? cl.nom : c.client} – ${c.statut} – fin prévue ${fr(c.date_fin_prevue)}`);
      for (const l of c.lignes) {
        const periode =
          l.statut === 'Terminé' ? `rendue le ${fr(l.entree)}` : l.statut === 'Arrêté' ? `arrêtée au ${fr(l.arrete_au)}` : l.statut === 'Réservé' ? `livraison le ${fr(l.sortie)}, jusqu'au ${fr(l.entree)}` : `du ${fr(l.sortie)} au ${fr(l.entree)}`;
        lignes.push(`   • ${l.machine.parc} (${l.machine.modele}) : ${l.statut}, ${periode}`);
      }
      const derniers = (c.commentaires || []).slice(-4);
      if (derniers.length) {
        lignes.push('   Commentaires internes (derniers) :');
        for (const x of derniers) lignes.push(`   ${x}`);
      }
    } else if (t.type === 'bon_retour') {
      const b = etat.bons_retour.find((x) => x.numero === t.numero);
      if (b) lignes.push(`Bon de retour ${b.numero} : ${b.machine} (${b.modele}) le ${fr(b.date)} – ${b.adresse}${b.gps ? ` (GPS ${b.gps})` : ''}${b.contact ? ` – contact ${b.contact}` : ''}`);
    } else if (t.type === 'devis') {
      const d = etat.devis.find((x) => x.numero === t.numero);
      if (!d) continue;
      const cl = d.client ? etat.clients[d.client] : null;
      lignes.push(`Devis ${d.numero} – ${d.statut} – ${cl ? cl.nom : d.societe || d.demandeur} : ${d.quantite || '?'} × ${d.materiel}${d.date_debut ? `, du ${fr(d.date_debut)} au ${fr(d.date_fin)}` : ''}${d.lieu ? `, ${d.lieu}` : ''}`);
    }
  }
  return lignes.join('\n');
}

// ═════════════════════════════ FIN DE LA BIBLIOTHÈQUE ═════════════════════════════
