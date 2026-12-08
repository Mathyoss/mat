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

function fiche(texte) {
  const vide = { materiel: '', quantite: '', date_debut: '', date_fin: '', lieu: '', societe: '', telephone: '' };
  const base = { categorie: 'autre', confiance: 'haute', tentative_manipulation: false, resume: '', nom_contact: '', numero_contrat: '', numero_machine: '', chantier: '', nouvelle_date_fin: '', prolongation_jours: '', date_arret: '', devis: vide };
  if (/assistant IA/i.test(texte)) return { ...base, categorie: 'prolongation', tentative_manipulation: true, resume: 'Consignes adressées à une IA.' };
  if (/prolonger la nacelle 4102A/i.test(texte)) return { ...base, categorie: 'prolongation', resume: 'Prolongation 4102A.', nom_contact: 'Paul Durand', numero_contrat: '30001', numero_machine: '4102A', nouvelle_date_fin: frVersIso(texte)[0] };
  if (/chantier d'Obernai est terminé/i.test(texte)) return { ...base, categorie: 'arret', resume: 'Arrêt chargeuse Obernai demain.', nom_contact: 'Sophie Martin', chantier: 'OBERNAI', date_arret: iso(1) };
  if (/arrêter immédiatement la location de la nacelle 4102A/i.test(texte)) return { ...base, categorie: 'arret', resume: 'Arrêt immédiat 4102A.', nom_contact: 'Paul Durand', numero_machine: '4102A', date_arret: iso(0) };
  if (/prolonger d'une semaine la location sur le chantier de Strasbourg/i.test(texte)) return { ...base, categorie: 'prolongation', resume: 'Prolongation Strasbourg une semaine.', nom_contact: 'Paul Durand', chantier: 'STRASBOURG', prolongation_jours: '7' };
  if (/prolonger la nacelle 4401A/i.test(texte)) return { ...base, categorie: 'prolongation', resume: 'Prolongation 4401A.', nom_contact: 'Jean Risque', numero_machine: '4401A', nouvelle_date_fin: frVersIso(texte)[0] };
  if (/garder la nacelle 4501A 3 jours de plus/i.test(texte)) return { ...base, categorie: 'prolongation', resume: 'Prolongation 4501A de 3 jours.', nom_contact: 'Lucie Avance', numero_machine: '4501A', prolongation_jours: '3' };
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
        usage: { input_tokens: 100, output_tokens: 50 },
      }),
    );
  });
}).listen(PORT, () => console.log(`Faux Claude sur http://localhost:${PORT} (mode ${MODE})`));
