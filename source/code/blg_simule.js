// 🔎 BLG (SIMULÉ) – TROUVER LE CONTRAT : uniquement des LECTURES, rien n'est modifié ici.
// (Les fonctions du BLG simulé sont dans la bibliothèque, au début de ce code.)
// Quand l'accès à l'API BLG sera ouvert, ce nœud fera ces mêmes lectures dans BLG :
// chercher un contrat par numéro, par machine, ou par adresse mail de contact.

const R = $('Réglages').first().json;
const normaliserNumero = (n) => String(n || '').replace(/\D/g, '');
const normaliserMachine = (m) => String(m || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

const { mail, analyse } = $json;
const etat = chargerBlg(R, mail.source);
const vue = vueContrats(etat, R.email_client_test);
const numero = normaliserNumero(analyse.numero_contrat);
const machine = normaliserMachine(analyse.numero_machine);

const blg = {
  source: 'simulation',
  numero_contrat_demande: numero,
  machine_demandee: machine,
  // Lecture 1 : le contrat dont le numéro est cité dans le mail
  contrat_par_numero: numero ? vue.find((c) => c.numero === numero) || null : null,
  // Lecture 2 : les contrats où la machine citée est en location en ce moment
  contrats_par_machine: machine ? vue.filter((c) => c.lignes.some((l) => l.machine.parc === machine && l.statut === 'En cours')) : [],
  // Lecture 3 : les contrats en cours où l'expéditeur est un contact autorisé
  contrats_expediteur: vue.filter((c) => c.statut === 'Contrat en cours' && emailsAutorises(c).includes(mail.de)),
  // Lecture 4 : les clients dont l'expéditeur est un contact autorisé (devis, nouvelle location)
  clients_expediteur: clientsDeLExpediteur(vue, mail.de).map((code) => ({ code, nom: etat.clients[code].nom })),
};

return { json: { ...$json, blg, roles_autorises: ROLES_AUTORISES } };
