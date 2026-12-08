// ⚠️ BLG SIMULÉ — aucune donnée réelle n'est lue ni modifiée.
// Quand l'accès à l'API BLG sera ouvert, ce nœud sera remplacé par un appel en LECTURE à BLG
// (chercher le contrat et le client). Les dates sont calculées à partir d'aujourd'hui.

const R = $('Réglages').first().json;

function dateDuJour(decalageJours = 0) {
  const d = new Date(Date.now() + decalageJours * 86400000);
  return d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }); // AAAA-MM-JJ
}
function normaliserNumero(n) {
  return String(n || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// Adresses autorisées pour le client fictif « Durand BTP » : l'adresse des exemples,
// plus l'adresse depuis laquelle vous envoyez vos mails de test (réglage « email_client_test »).
const emailsDurand = ['client.test@exemple.fr'];
if (R.email_client_test) emailsDurand.push(String(R.email_client_test).toLowerCase().trim());

const CONTRATS = [
  { numero: 'LOC-1001', client: 'Durand BTP', emails_autorises: emailsDurand, materiel: 'Mini-pelle 2,5 t', date_debut: dateDuJour(-10), date_fin: dateDuJour(2), statut: 'en_cours' },
  { numero: 'LOC-1002', client: 'Durand BTP', emails_autorises: emailsDurand, materiel: 'Nacelle 12 m', date_debut: dateDuJour(-5), date_fin: dateDuJour(0), statut: 'en_cours' },
  { numero: 'LOC-1003', client: 'Martin Paysage', emails_autorises: ['martin.paysage@exemple.fr'], materiel: 'Chargeuse compacte', date_debut: dateDuJour(-20), date_fin: dateDuJour(5), statut: 'en_cours' },
  { numero: 'LOC-0950', client: 'Martin Paysage', emails_autorises: ['martin.paysage@exemple.fr'], materiel: 'Plaque vibrante', date_debut: dateDuJour(-60), date_fin: dateDuJour(-40), statut: 'termine' },
];

const { mail, analyse } = $json;
const numeroDemande = normaliserNumero(analyse.numero_contrat);

const blg = {
  source: 'simulation',
  numero_demande: analyse.numero_contrat || '',
  contrat: numeroDemande ? CONTRATS.find((c) => normaliserNumero(c.numero) === numeroDemande) || null : null,
  contrats_en_cours_expediteur: CONTRATS.filter(
    (c) => c.statut === 'en_cours' && c.emails_autorises.includes(mail.de),
  ),
};

return { json: { ...$json, blg } };
