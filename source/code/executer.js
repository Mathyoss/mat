// ⚙️ BLG (SIMULÉ) – EXÉCUTER OU METTRE EN ATTENTE
// (Les fonctions du BLG simulé sont dans la bibliothèque, au début de ce code.)
//   • Prolongation ou arrêt sans aucune alerte (« cas simple ») : exécuté tout de suite dans BLG,
//     si le réglage « execution_auto » vaut « oui ».
//   • Tout le reste (alerte client, devis, nouveau contrat, ou exécution automatique coupée) :
//     mis en attente. La fiche contient deux liens, « Valider » et « Refuser », qui ouvrent un
//     formulaire n8n : rien n'est fait tant qu'on n'a pas cliqué sur « Confirmer » dans ce formulaire.
//   • Mail laissé à un humain : rien.
// CHEMIN_FORMULAIRE est fixé à la construction du workflow (chemin du nœud « Validation (formulaire) »).

const R = $('Réglages').first().json;

let ctx = $json;
let etatBrouillon = '';
let brouillonCree = false;
// Les éléments qui arrivent du nœud de création du brouillon ne contiennent que la réponse de
// Gmail : on récupère la fiche du mail au nœud « Lire le brouillon ».
if (!ctx.decision) {
  const reponse = ctx;
  ctx = $('Lire le brouillon').item.json;
  if (reponse.error) {
    const detail = typeof reponse.error === 'string' ? reponse.error : reponse.error.message || JSON.stringify(reponse.error);
    etatBrouillon = `⚠️ Échec de création du brouillon dans Gmail : ${detail}`;
  } else {
    brouillonCree = true;
    etatBrouillon = /A VALIDER/.test(ctx.objet_reponse || '')
      ? `✅ Brouillon créé dans Gmail, dans la conversation du mail, objet « ${ctx.objet_reponse} » : à n'envoyer qu'après validation`
      : '✅ Brouillon de réponse créé dans Gmail, dans la conversation du mail (et dans « Brouillons ») : à relire puis envoyer';
  }
}
const { mail, decision } = ctx;
if (!etatBrouillon) {
  etatBrouillon =
    mail.source === 'exemple' && ctx.brouillon
      ? "Pas de brouillon créé pour un mail d'exemple (le texte est ci-dessus)"
      : 'Aucun brouillon : le mail est laissé à un humain';
}

const enProduction = $execution.mode === 'production'; // sinon : test manuel, rien n'est gardé
const autoActive = ['oui', 'yes', 'true', '1'].includes(String(R.execution_auto ?? '').trim().toLowerCase());
const plan = decision.plan || [];
let execution = { mode: 'aucune', garde: enProduction };

function nouveauJeton() {
  // La signature de l'URL de reprise est un secret propre à l'instance n8n : elle rend le jeton
  // impossible à deviner. Le reste distingue les mails d'une même exécution.
  const signature = (String($execution.resumeUrl || '').match(/signature=([0-9a-f]+)/i) || [])[1] || '';
  const hasard = () => Math.random().toString(36).slice(2, 10);
  const suffixe = String(mail.id || '').replace(/[^a-z0-9]/gi, '').slice(-6);
  return `${signature.slice(0, 24)}${hasard()}${hasard()}${suffixe}`.toLowerCase();
}
function adresseN8n() {
  const reglage = String(R.url_n8n || '').trim().replace(/\/+$/, '');
  if (reglage) return reglage;
  return (String($execution.resumeUrl || '').match(/^(https?:\/\/[^/?#]+)/i) || [])[1] || '';
}

if (decision.statut !== 'humain' && plan.length) {
  const etat = chargerBlg(R, mail.source);
  const sansClic = autoActive && decision.statut === 'proposition' && decision.execution_simple;

  if (sansClic) {
    const res = appliquerPlan(etat, plan, { de: mail.de, valide: false, brouillon: brouillonCree });
    if (res.ok) {
      enregistrerBlg(mail.source, res.etat);
      execution = { mode: 'fait', garde: enProduction, faits: res.faits, commentaires: res.commentaires, etat_blg: resumeEtat(res.etat, res.touches) };
    } else {
      execution = { mode: 'echec', garde: enProduction, erreur: res.erreur };
    }
  } else {
    const op = plan[0];
    const raison =
      decision.statut === 'alerte'
        ? 'alerte client : un humain décide'
        : !autoActive
          ? "exécution automatique coupée (réglage « execution_auto »)"
          : op.op === 'devis'
            ? 'devis : à valider avant création'
            : op.op === 'contrat'
              ? 'nouveau contrat : à valider avant création'
              : 'à valider';
    const commentairesPrevus = plan.map((x) => `(à la validation) ${texteCommentaire(x, { de: mail.de, valide: true })} / IA`);
    const jours = Number(R.validation_jours) || 7;
    const expireLe = new Date(Date.now() + jours * 86400000).toISOString();
    const base = adresseN8n();

    if (enProduction && base) {
      const nouvelEtat = copie(etat);
      // Trace dans BLG : la demande attend une validation (sur le contrat concerné, s'il existe déjà).
      if (op.contrat) {
        const c = nouvelEtat.contrats.find((x) => x.numero === op.contrat);
        const quoi = op.op === 'prolonger' ? 'PROLONGATION' : 'ARRET';
        if (c) c.commentaires.push(`${horodatage()} : MAIL DE ${mail.de.toUpperCase()} : DEMANDE ${quoi} ${op.machine} EN ATTENTE DE VALIDATION${decision.statut === 'alerte' ? ' (ALERTE CLIENT)' : ''} / IA`);
      }
      const jeton = nouveauJeton();
      nouvelEtat.en_attente[jeton] = {
        cree_le: new Date().toISOString(),
        expire_le: expireLe,
        statut: decision.statut,
        raison,
        plan,
        actions: decision.actions,
        alertes: decision.alertes,
        mail: { de: mail.de, nom: mail.nom || '', objet: mail.objet, id: mail.id, fil: mail.fil },
        adresse_boite: String(R.adresse_boite || '').trim(),
        brouillon: brouillonCree,
        objet_reponse: ctx.objet_reponse || '',
      };
      nouvelEtat.modifie = true;
      enregistrerBlg(mail.source, nouvelEtat);
      const lien = (choix) => `${base}/form/${CHEMIN_FORMULAIRE}?reference=${encodeURIComponent(jeton)}&decision=${choix}`;
      execution = {
        mode: 'attente', garde: true, raison, expire_le: expireLe, commentaires: commentairesPrevus,
        lien_valider: lien('Valider'), lien_refuser: lien('Refuser'),
      };
    } else {
      execution = {
        mode: 'attente', garde: false, raison, expire_le: '', commentaires: commentairesPrevus,
        lien_valider: '', lien_refuser: '',
        sans_lien: enProduction
          ? "adresse de n8n introuvable : remplissez le réglage « url_n8n »"
          : 'test manuel : la demande n\'est pas gardée, il n\'y a donc pas de lien de validation (avec un vrai mail, workflow publié, les liens apparaissent ici)',
      };
    }
  }
}

return { json: { ...ctx, etat_brouillon: etatBrouillon, execution } };
