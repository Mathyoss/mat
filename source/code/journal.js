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

return {
  json: {
    'Reçu le': mail.recu_le,
    De: mail.de,
    Objet: mail.objet,
    'Catégorie': analyse.categorie || '—',
    Confiance: analyse.confiance || '—',
    'Résumé': analyse.resume || '—',
    'Décision':
      decision.statut === 'proposition'
        ? '✅ Proposition prête : à valider par un humain'
        : "✋ Laissé à un humain : l'agent n'a rien fait",
    Raisons: (decision.raisons || []).join(' | ') || '—',
    'Action BLG proposée (non exécutée)': decision.statut === 'proposition' ? decision.action_texte : '—',
    'Brouillon de réponse': brouillon || '—',
    Outlook: etatOutlook,
    Source: mail.source,
  },
};
