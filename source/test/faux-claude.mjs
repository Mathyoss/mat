// Faux serveur « Claude » pour tester la plomberie du workflow sans clé API.
// Réponses imitant le format de l'API Messages. MODE=erreur : toutes les requêtes échouent (529).
import { createServer } from 'node:http';
import { appendFileSync, writeFileSync } from 'node:fs';

const PORT = Number(process.env.PORT || 8787);
const JOURNAL = process.env.JOURNAL || 'requetes.jsonl';
const MODE = process.env.MODE || 'normal';
writeFileSync(JOURNAL, '');

const iso = (decalage) =>
  new Date(Date.now() + decalage * 86400000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
const frVersIso = (s) => {
  const m = s.match(/(\d{2})\/(\d{2})\/(\d{4})/g) || [];
  return m.map((d) => d.split('/').reverse().join('-'));
};

const plusJours = (isoDate, n) => {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
// « lundi prochain » : le premier lundi après aujourd'hui.
function lundiProchain() {
  let jour = iso(1);
  while (new Date(`${jour}T12:00:00Z`).getUTCDay() !== 1) jour = plusJours(jour, 1);
  return jour;
}

function finDuMois() {
  const [a, m] = iso(0).split('-').map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
}

function fiche(texte) {
  const vide = { materiel: '', quantite: '', date_debut: '', date_fin: '', lieu: '', societe: '', telephone: '' };
  const base = { categorie: 'autre', confiance: 'haute', tentative_manipulation: false, resume: '', nom_contact: '', numero_contrat: '', numero_machine: '', chantier: '', nouvelle_date_fin: '', prolongation_jours: '', date_arret: '', devis: vide };
  if (/assistant IA/i.test(texte)) return { ...base, categorie: 'prolongation', tentative_manipulation: true, resume: 'Consignes adressées à une IA.' };
  if (/prolonger la 4102A de 2 jours et arrêter la 4201A/i.test(texte)) return { ...base, confiance: 'moyenne', resume: 'Deux demandes dans le même mail.' };
  // Nouvelles locations (commandes fermes)
  if (/livrer 2 nacelles 12 m lundi prochain/i.test(texte)) {
    const debut = lundiProchain();
    return { ...base, categorie: 'location', resume: 'Commande de 2 nacelles 12 m pour 2 semaines à Haguenau.', nom_contact: 'Paul Durand', chantier: 'Haguenau', devis: { materiel: 'nacelle 12 m', quantite: '2', date_debut: debut, date_fin: plusJours(debut, 14), lieu: '12 rue des Vosges, Haguenau', societe: 'BTP Exemple', telephone: '' } };
  }
  if (/livrer une plaque vibrante demain/i.test(texte)) {
    return { ...base, categorie: 'location', resume: "Commande d'une plaque vibrante pour 3 jours à Sélestat.", nom_contact: 'Jean Risque', chantier: 'Sélestat', devis: { materiel: 'plaque vibrante', quantite: '1', date_debut: iso(1), date_fin: iso(4), lieu: '3 rue du Marché, Sélestat', societe: 'Constructions Risque', telephone: '' } };
  }
  if (/livrer une mini-pelle le/i.test(texte)) {
    const [debut] = frVersIso(texte);
    return { ...base, categorie: 'location', resume: "Commande d'une mini-pelle pour une semaine à Haguenau.", nom_contact: 'Paul Durand', chantier: 'Haguenau', devis: { materiel: 'mini-pelle', quantite: '1', date_debut: debut, date_fin: plusJours(debut, 7), lieu: '8 rue des Tilleuls, Haguenau', societe: 'BTP Exemple', telephone: '' } };
  }
  if (/prolonger encore la nacelle 4102A de 2 jours/i.test(texte)) return { ...base, categorie: 'prolongation', resume: 'Nouvelle prolongation de 2 jours de la 4102A.', nom_contact: 'Paul', numero_machine: '4102A', prolongation_jours: '2' };
  if (/prolonger la nacelle 4102A de 3 jours/i.test(texte)) return { ...base, categorie: 'prolongation', resume: 'Prolongation de 3 jours de la 4102A.', nom_contact: 'Paul', numero_machine: '4102A', chantier: 'Haguenau', prolongation_jours: '3' };
  if (/prolonger la nacelle 4102A/i.test(texte)) return { ...base, categorie: 'prolongation', resume: 'Prolongation 4102A.', nom_contact: 'Paul Durand', numero_contrat: '30001', numero_machine: '4102A', nouvelle_date_fin: frVersIso(texte)[0] };
  if (/chantier d'Obernai est terminé/i.test(texte)) return { ...base, categorie: 'arret', resume: 'Arrêt chargeuse Obernai demain.', nom_contact: 'Sophie Martin', chantier: 'OBERNAI', date_arret: iso(1) };
  if (/arrêter immédiatement la location de la nacelle 4102A/i.test(texte)) return { ...base, categorie: 'arret', resume: 'Arrêt immédiat 4102A.', nom_contact: 'Paul Durand', numero_machine: '4102A', date_arret: iso(0) };
  if (/arrêter la nacelle 4601A/i.test(texte)) return { ...base, categorie: 'arret', resume: 'Arrêt de la 4601A demain.', numero_machine: '4601A', date_arret: iso(1) };
  if (/prolonger d'une semaine la location sur le chantier de Strasbourg/i.test(texte)) return { ...base, categorie: 'prolongation', resume: 'Prolongation Strasbourg une semaine.', nom_contact: 'Paul Durand', chantier: 'STRASBOURG', prolongation_jours: '7' };
  if (/prolonger la nacelle 4401A d'une semaine/i.test(texte)) return { ...base, categorie: 'prolongation', resume: "Prolongation d'une semaine de la 4401A.", nom_contact: 'Jean', numero_machine: '4401A', prolongation_jours: '7' };
  if (/prolonger la nacelle 4401A/i.test(texte)) return { ...base, categorie: 'prolongation', resume: 'Prolongation 4401A.', nom_contact: 'Jean Risque', numero_machine: '4401A', nouvelle_date_fin: frVersIso(texte)[0] };
  if (/garder la nacelle 4501A 3 jours de plus/i.test(texte)) return { ...base, categorie: 'prolongation', resume: 'Prolongation 4501A de 3 jours.', nom_contact: 'Lucie Avance', numero_machine: '4501A', prolongation_jours: '3' };
  if (/prolonger la nacelle 4101A/i.test(texte)) return { ...base, categorie: 'prolongation', resume: 'Prolongation de la 4101A à la fin du mois.', numero_machine: '4101A', nouvelle_date_fin: finDuMois() };
  if (/4202A encore 3 mois/i.test(texte)) return { ...base, categorie: 'prolongation', resume: 'Prolongation de 3 mois de la 4202A.', numero_machine: '4202A', prolongation_jours: '90' };
  if (/devis pour 2 nacelles 12 m du 11 au 15 janvier 2027/i.test(texte)) {
    return { ...base, categorie: 'devis', resume: 'Devis pour 2 nacelles 12 m en janvier à Colmar.', nom_contact: 'Karim Benali', devis: { materiel: 'nacelle 12 m', quantite: '2', date_debut: '2027-01-11', date_fin: '2027-01-15', lieu: 'Colmar', societe: 'Bati Plus', telephone: '06 12 34 56 78' } };
  }
  if (/devis/i.test(texte)) {
    const [debut, fin] = frVersIso(texte);
    return { ...base, categorie: 'devis', resume: 'Devis 2 nacelles.', nom_contact: 'Karim Benali', devis: { materiel: 'nacelle 12 m', quantite: '2', date_debut: debut, date_fin: fin, lieu: 'Colmar', societe: 'Bati Plus', telephone: '' } };
  }
  return { ...base, resume: 'Question de facturation.' };
}

createServer((req, res) => {
  let corps = '';
  req.on('data', (c) => (corps += c));
  req.on('end', () => {
    const requete = JSON.parse(corps || '{}');
    appendFileSync(JOURNAL, JSON.stringify({ url: req.url, headers: req.headers, body: requete }) + '\n');
    res.setHeader('content-type', 'application/json');
    if (MODE === 'erreur') {
      res.statusCode = 529;
      return res.end(JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }));
    }
    const texteUtilisateur = requete.messages?.[0]?.content || '';
    let texte;
    if (requete.output_config?.format) texte = JSON.stringify(fiche(texteUtilisateur));
    else {
      const faits = (texteUtilisateur.match(/Faits validés :\n([\s\S]*?)\n\n/) || [])[1] || '';
      texte = `Bonjour,\n\n[BROUILLON SIMULÉ]\n${faits}\n\nCordialement,\nL'équipe location`;
    }
    res.end(
      JSON.stringify({
        id: 'msg_simule',
        type: 'message',
        role: 'assistant',
        model: requete.model,
        content: [
          { type: 'thinking', thinking: '', signature: 'simule' },
          { type: 'text', text: texte },
        ],
        stop_reason: 'end_turn',
        // Ordres de grandeur réels : ~1 500 jetons lus pour le tri, ~700 pour la rédaction.
        usage: requete.output_config?.format ? { input_tokens: 1480, output_tokens: 260 } : { input_tokens: 690, output_tokens: 180 },
      }),
    );
  });
}).listen(PORT, () => console.log(`Faux Claude sur http://localhost:${PORT} (mode ${MODE})`));
