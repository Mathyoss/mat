// ⚠️ BLG SIMULÉ — aucune donnée réelle n'est lue ni modifiée. Toutes les données sont inventées.
// La structure reprend celle de BLG : un contrat (client, chantier, contacts, étiquettes,
// factures non payées) contient plusieurs lignes, une par machine, chacune avec son statut.
// Quand l'accès à l'API BLG sera ouvert, ce nœud sera remplacé par des LECTURES dans BLG :
// chercher un contrat par numéro, par machine, ou par adresse mail de contact.

const R = $('Réglages').first().json;

function dateDuJour(decalageJours = 0) {
  const d = new Date(Date.now() + decalageJours * 86400000);
  return d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }); // AAAA-MM-JJ
}
const J = dateDuJour;
const normaliserNumero = (n) => String(n || '').replace(/\D/g, '');
const normaliserMachine = (m) => String(m || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

const CLIENTS = {
  CL0001: { code: 'CL0001', nom: 'BTP EXEMPLE', etiquettes: ['Client'], note_coface: 7 },
  // La note Coface n'existe que sur certaines fiches client : null = pas de note.
  CL0002: { code: 'CL0002', nom: 'PAYSAGES MARTIN', etiquettes: ['Client'], note_coface: null },
  CL0003: { code: 'CL0003', nom: 'CONSTRUCTIONS RISQUE', etiquettes: ['Bloqué', 'Client'], note_coface: 3 },
  CL0004: { code: 'CL0004', nom: 'TRAVAUX AVANCE', etiquettes: ['Client', 'Paiement par avance'], note_coface: null },
  CL0005: { code: 'CL0005', nom: 'ENTREPRISE TIERCE', etiquettes: ['Client'], note_coface: 8 },
};

// Contacts du client BTP EXEMPLE.
const contactsBtp = [
  { id: 'C000101', role: 'commercial', nom: 'M. Paul DURAND', email: 'client.test@exemple.fr' },
  { id: 'C000101', role: 'livraison', nom: 'M. Paul DURAND', email: 'client.test@exemple.fr' },
  { id: 'C000102', role: 'facturation', nom: 'Service comptabilité', email: 'compta@btp-exemple.fr' },
];

const nacelle = 'Nacelles articulées Diesel ARD 12';
const CONTRATS = [
  {
    numero: '30001', titre: 'HAGUENAU', type: 'Location courte durée', statut: 'Contrat en cours', client: CLIENTS.CL0001,
    livraison: { adresse: 'CHANTIER RN4 – ZONE ARTISANALE NORD, HAGUENAU', gps: '48.8100, 7.7900' },
    contacts: contactsBtp, etiquettes: ['Bon de commande obligatoire'],
    date_debut: J(-60), date_fin_prevue: J(2), factures_non_payees: [],
    lignes: [
      { machine: { parc: '4101A', serie: '0300000001', modele: '340AJ' }, categorie: nacelle, statut: 'Terminé', sortie: J(-60), entree: J(-10), arrete_au: J(-10) },
      { machine: { parc: '4102A', serie: '0300000002', modele: '340AJ' }, categorie: nacelle, statut: 'En cours', sortie: J(-9), entree: J(2), arrete_au: null },
    ],
  },
  {
    numero: '30002', titre: 'STRASBOURG', type: 'Location courte durée', statut: 'Contrat en cours', client: CLIENTS.CL0001,
    livraison: { adresse: 'CHANTIER QUAI DES BATELIERS, STRASBOURG', gps: '48.5800, 7.7500' },
    contacts: contactsBtp, etiquettes: [],
    date_debut: J(-20), date_fin_prevue: J(10), factures_non_payees: [],
    lignes: [
      { machine: { parc: '4201A', serie: 'MAN0000000001', modele: 'MANGO12' }, categorie: nacelle, statut: 'En cours', sortie: J(-20), entree: J(10), arrete_au: null },
      { machine: { parc: '4202A', serie: '0300000003', modele: '340AJ' }, categorie: nacelle, statut: 'En cours', sortie: J(-15), entree: J(10), arrete_au: null },
    ],
  },
  {
    numero: '30003', titre: 'OBERNAI', type: 'Location courte durée', statut: 'Contrat en cours', client: CLIENTS.CL0002,
    livraison: { adresse: 'CHANTIER PARC MUNICIPAL, OBERNAI', gps: '48.4600, 7.4800' },
    contacts: [
      { id: 'C000201', role: 'commercial', nom: 'Mme Sophie MARTIN', email: 'martin.paysage@exemple.fr' },
      { id: 'C000201', role: 'livraison', nom: 'Mme Sophie MARTIN', email: 'martin.paysage@exemple.fr' },
    ],
    etiquettes: [], date_debut: J(-20), date_fin_prevue: J(5), factures_non_payees: [],
    lignes: [
      { machine: { parc: '4301A', serie: 'CHG0000000001', modele: 'S70' }, categorie: 'Chargeuses compactes', statut: 'En cours', sortie: J(-20), entree: J(5), arrete_au: null },
    ],
  },
  {
    numero: '30004', titre: 'SELESTAT', type: 'Location courte durée', statut: 'Contrat en cours', client: CLIENTS.CL0003,
    livraison: { adresse: 'CHANTIER ROUTE DE COLMAR, SELESTAT', gps: '48.2600, 7.4500' },
    contacts: [{ id: 'C000301', role: 'commercial', nom: 'M. Jean RISQUE', email: 'j.risque@constructions-risque.fr' }],
    etiquettes: [], date_debut: J(-90), date_fin_prevue: J(3),
    factures_non_payees: [
      { numero: 'FCL-EX-0001', date: J(-75), montant_ht: 1200 },
      { numero: 'FCL-EX-0002', date: J(-45), montant_ht: 950 },
    ],
    lignes: [
      { machine: { parc: '4401A', serie: '0300000004', modele: '340AJ' }, categorie: nacelle, statut: 'En cours', sortie: J(-90), entree: J(3), arrete_au: null },
    ],
  },
  {
    numero: '30005', titre: 'MOLSHEIM', type: 'Location courte durée', statut: 'Contrat en cours', client: CLIENTS.CL0004,
    livraison: { adresse: 'CHANTIER ECOLE JEAN MOULIN, MOLSHEIM', gps: '48.5400, 7.4900' },
    contacts: [{ id: 'C000401', role: 'commercial', nom: 'Mme Lucie AVANCE', email: 'l.avance@travaux-avance.fr' }],
    etiquettes: [], date_debut: J(-10), date_fin_prevue: J(4), factures_non_payees: [],
    lignes: [
      { machine: { parc: '4501A', serie: '0300000005', modele: '340AJ' }, categorie: nacelle, statut: 'En cours', sortie: J(-10), entree: J(4), arrete_au: null },
    ],
  },
  {
    numero: '30006', titre: 'COLMAR', type: 'Location courte durée', statut: 'Contrat en cours', client: CLIENTS.CL0005,
    livraison: { adresse: 'CHANTIER AVENUE DE LA REPUBLIQUE, COLMAR', gps: '48.0800, 7.3600' },
    contacts: [{ id: 'C000501', role: 'commercial', nom: 'M. Marc TIERS', email: 'm.tiers@entreprise-tierce.fr' }],
    etiquettes: [], date_debut: J(-5), date_fin_prevue: J(6), factures_non_payees: [],
    lignes: [
      { machine: { parc: '4601A', serie: '0300000006', modele: '340AJ' }, categorie: nacelle, statut: 'En cours', sortie: J(-5), entree: J(6), arrete_au: null },
    ],
  },
  {
    numero: '29950', titre: 'ROSHEIM', type: 'Location courte durée', statut: 'Contrat terminé', client: CLIENTS.CL0002,
    livraison: { adresse: 'CHANTIER RUE DU MOULIN, ROSHEIM', gps: '48.5000, 7.4700' },
    contacts: [{ id: 'C000201', role: 'commercial', nom: 'Mme Sophie MARTIN', email: 'martin.paysage@exemple.fr' }],
    etiquettes: [], date_debut: J(-80), date_fin_prevue: J(-40), factures_non_payees: [],
    lignes: [
      { machine: { parc: '4302A', serie: 'PLQ0000000001', modele: 'PV50' }, categorie: 'Plaques vibrantes', statut: 'Terminé', sortie: J(-80), entree: J(-40), arrete_au: J(-40) },
    ],
  },
];

// L'adresse de test (réglage « email_client_test ») est ajoutée comme contact « signataire »
// de tous les faux contrats, pour pouvoir tester chaque cas depuis une seule adresse.
// Sauf le contrat 30006 : il sert à tester un expéditeur qui n'est pas un contact du contrat.
const CONTRAT_SANS_ADRESSE_TEST = '30006';
const adresseTest = String(R.email_client_test || '').toLowerCase().trim();
if (adresseTest) {
  for (const c of CONTRATS) {
    if (c.numero !== CONTRAT_SANS_ADRESSE_TEST) {
      c.contacts = [...c.contacts, { id: 'C000199', role: 'signataire', nom: 'Adresse de test', email: adresseTest }];
    }
  }
}

// Seuls ces contacts peuvent demander une prolongation ou un arrêt (pas le contact de facturation).
const ROLES_AUTORISES = ['commercial', 'livraison', 'signataire'];
const emailsAutorises = (c) => c.contacts.filter((x) => ROLES_AUTORISES.includes(x.role)).map((x) => x.email.toLowerCase());

const { mail, analyse } = $json;
const numero = normaliserNumero(analyse.numero_contrat);
const machine = normaliserMachine(analyse.numero_machine);

const blg = {
  source: 'simulation',
  numero_contrat_demande: numero,
  machine_demandee: machine,
  // Lecture 1 : le contrat dont le numéro est cité dans le mail
  contrat_par_numero: numero ? CONTRATS.find((c) => c.numero === numero) || null : null,
  // Lecture 2 : les contrats où la machine citée est en location en ce moment
  contrats_par_machine: machine
    ? CONTRATS.filter((c) => c.lignes.some((l) => l.machine.parc === machine && l.statut === 'En cours'))
    : [],
  // Lecture 3 : les contrats en cours où l'expéditeur est un contact autorisé
  contrats_expediteur: CONTRATS.filter((c) => c.statut === 'Contrat en cours' && emailsAutorises(c).includes(mail.de)),
};

return { json: { ...$json, blg, roles_autorises: ROLES_AUTORISES } };
