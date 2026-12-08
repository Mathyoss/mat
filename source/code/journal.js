// 📋 JOURNAL — une ligne lisible par mail : ce que l'agent a compris et ce qu'il propose.
// Rien n'est exécuté dans BLG et aucun mail n'est envoyé : un humain valide tout.

let ctx = $json;
let etatOutlook = 'Aucun brouillon (mail laissé à un humain ou mail d\'exemple)';

// Les éléments qui arrivent du nœud Outlook ne contiennent que la réponse d'Outlook :
// on récupère la fiche du mail au nœud « Lire le brouillon ».
if (!ctx.decision) {
  const reponseOutlook = ctx;
  ctx = $('Lire le brouillon').item.json;
  etatOutlook = reponseOutlook.error
    ? `⚠️ Échec de création du brouillon : ${reponseOutlook.error.message || JSON.stringify(reponseOutlook.error)}`
    : '✅ Brouillon de réponse créé dans Outlook (dossier Brouillons), à relire puis envoyer';
}

const { mail, analyse = {}, decision = {}, brouillon = '' } = ctx;

// Mémorise les mails Outlook traités pour ne jamais les traiter deux fois
// (uniquement quand le workflow est activé ; pas pendant les tests manuels).
if (mail.source === 'outlook' && mail.id) {
  const memoire = $getWorkflowStaticData('global');
  memoire.mails_traites = [...(memoire.mails_traites || []), mail.id].slice(-2000);
}

const LIBELLES = {
  proposition: '✅ Proposition prête : à valider par un humain',
  alerte: "⚠️ ALERTE CLIENT : un humain doit décider. Rien n'est fait ; le brouillon n'est à envoyer que si vous validez",
  humain: "✋ Laissé à un humain : l'agent n'a rien préparé",
};
const liste = (t) => (t && t.length ? t.map((x) => `• ${x}`).join('\n') : '—');

return {
  json: {
    'Reçu le': mail.recu_le,
    De: mail.de,
    Objet: mail.objet,
    'Catégorie': analyse.categorie || '—',
    Confiance: analyse.confiance || '—',
    'Résumé': analyse.resume || '—',
    'Décision': LIBELLES[decision.statut] || LIBELLES.humain,
    Raisons: (decision.raisons || []).join(' | ') || '—',
    Alertes: liste(decision.alertes),
    Contrat: decision.contrat ? `${decision.contrat.numero} – ${decision.contrat.titre} – ${decision.contrat.client}` : '—',
    Machine: decision.machine || '—',
    'Actions BLG proposées (non exécutées)': liste(decision.actions),
    'Commentaires internes BLG à ajouter': liste(decision.commentaires),
    'Brouillon de réponse': brouillon || '—',
    Outlook: etatOutlook,
    Source: mail.source,
  },
};
