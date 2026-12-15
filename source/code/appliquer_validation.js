// ✅ APPLIQUER LA VALIDATION — après un clic sur « Confirmer » dans le formulaire de validation.
// (Les fonctions du BLG simulé et de mise en page sont dans les bibliothèques, au début de ce code.)
// Le lien de la fiche contient une référence (jeton) impossible à deviner, valable une seule fois
// et pendant un temps limité. Sans référence valable, rien n'est fait.

const { reference = '', decision: choix = '', commentaire = '' } = $json;
const memoire = $getWorkflowStaticData('global');
const etat = memoire.blg;
const jeton = String(reference).trim().toLowerCase();
const attente = etat && etat.en_attente ? etat.en_attente[jeton] : null;
const remarque = majuscules(commentaire).slice(0, 200);

function reponse(page_titre, page_message, mail) {
  return { json: { page_titre, page_message, ...(mail || { confirmation_a: '' }) } };
}

if (!jeton || !attente) {
  return reponse(
    '⚠️ Lien inconnu ou déjà utilisé',
    "Cette demande n'est plus en attente : elle a déjà été validée ou refusée, son lien a expiré, ou le BLG simulé a été remis à zéro. Rien n'a été fait.",
  );
}
if (attente.expire_le < new Date().toISOString()) {
  const nouvelEtat = copie(etat);
  delete nouvelEtat.en_attente[jeton];
  enregistrerBlg('gmail', nouvelEtat);
  return reponse('⏰ Lien expiré', "Le délai de validation est dépassé. Rien n'a été fait : traitez la demande à la main.");
}

const objet = String(attente.mail.objet || '').replace(/[\r\n\t]+/g, ' ').slice(0, 150);
const ctx = { de: attente.mail.de, valide: true, remarque, brouillon: attente.brouillon };
let nouvelEtat;
let entete;
let faits = [];
let commentaires = [];
let resume = '';
let page;

if (choix === 'Valider') {
  const res = appliquerPlan(etat, attente.plan, ctx);
  if (res.ok) {
    nouvelEtat = res.etat;
    faits = res.faits;
    commentaires = res.commentaires;
    resume = resumeEtat(res.etat, res.touches);
    entete = { court: '✅ Validé', texte: '✅ Validé et fait dans BLG (simulé)', couleur: '#1e7e34', fond: '#e9f7ef' };
    page = ["✅ C'est fait", `${faits.join(' ')} Le détail vous est envoyé par mail.`];
  } else {
    nouvelEtat = copie(etat);
    entete = { court: '⚠️ Impossible', texte: "⚠️ Validation impossible : rien n'a été fait", couleur: '#b35c00', fond: '#fff4e5' };
    faits = [`La situation a changé dans BLG depuis la fiche : ${res.erreur}.`, 'Traitez la demande à la main.'];
    page = ["⚠️ Rien n'a été fait", `${faits.join(' ')}`];
  }
} else {
  nouvelEtat = copie(etat);
  const op = attente.plan[0] || {};
  const ligneCommentaire = `${horodatage()} : DEMANDE DE ${String(attente.mail.de).toUpperCase()} REFUSEE A LA VALIDATION – RIEN N'A ETE FAIT${remarque ? ` – REMARQUE : ${remarque}` : ''} / IA`;
  const c = op.contrat ? nouvelEtat.contrats.find((x) => x.numero === op.contrat) : null;
  if (c) {
    c.commentaires.push(ligneCommentaire);
    commentaires = [ligneCommentaire];
    resume = resumeEtat(nouvelEtat, [{ type: 'contrat', numero: c.numero }]);
  }
  entete = { court: '❌ Refusé', texte: "❌ Refusé : rien n'a été fait dans BLG", couleur: '#5f6368', fond: '#f1f3f4' };
  faits = ["Vous avez refusé cette demande. Aucune action n'a été faite dans BLG.", attente.brouillon ? "Le brouillon de réponse est resté dans Gmail : supprimez-le ou modifiez-le avant de l'envoyer." : ''].filter(Boolean);
  page = ['❌ Refusé', "C'est noté : rien n'a été fait dans BLG. Un récapitulatif vous est envoyé par mail."];
}

// Une référence ne sert qu'une fois.
delete nouvelEtat.en_attente[jeton];
nouvelEtat.modifie = true;
enregistrerBlg('gmail', nouvelEtat);

const html = `<div style="${POLICE};max-width:720px">
${bandeau(entete.texte, `Demande de ${attente.mail.nom ? attente.mail.nom + ' ' : ''}<${attente.mail.de}> – « ${objet} »`, entete.couleur, entete.fond)}
${titre('🛠️ Ce qui a été fait')}
${liste(faits)}
${remarque ? `${titre('💬 Votre remarque')}${paragraphe(esc(remarque))}` : ''}
${commentaires.length ? `${titre('📝 Commentaires internes BLG ajoutés')}${encadre(commentaires.join('\n'), { mono: true })}` : ''}
${resume ? `${titre('📒 BLG simulé maintenant')}${encadre(resume, { mono: true })}` : ''}
${titre('📋 Rappel de la demande')}
${liste(attente.actions || [])}
<p style="margin:22px 0 0;font-size:12px;color:#80868b">Version test : BLG est simulé. Ce mail n'est envoyé qu'à la boîte de test.</p>
</div>`;

return reponse(page[0], page[1], {
  confirmation_a: attente.adresse_boite,
  confirmation_objet: `[Fiche agent] ${entete.court} – ${objet}`,
  confirmation_html: html,
});
