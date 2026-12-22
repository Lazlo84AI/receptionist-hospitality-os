// ─── Suivi visible du traitement d'un document (A5) ──────────────────────────
//
// Durees mesurees le 2026-12-11 sur des envois reels, arrondies a la minute
// superieure comme demande :
//   • formation : 3 min 44 s a 3 min 51 s entre le clic et la carte QCM creee
//     (executions A.1 931 et 933, puis A.2) -> 4 min
//   • document de l'assistant : 4,2 s entre l'envoi et le statut « completed »
//     (execution B.1 940) -> 1 min
export const FORMATION_MINUTES = 4;
export const ASSISTANT_MINUTES = 1;

// Une formation « en attente » n'est en cours de traitement que si elle vient
// d'etre envoyee : au-dela de cette fenetre, l'etiquette rouge d'origine
// revient, car la chaine n'a visiblement pas abouti.
export const FENETRE_EN_COURS_MS = 10 * 60 * 1000;

/** Vrai si la formation est en cours de traitement (et non simplement non traitee). */
export function formationEnCours(
  ingestionStatus: string | null | undefined,
  updatedAt: string | null | undefined,
): boolean {
  if ((ingestionStatus ?? 'en attente') !== 'en attente') return false;
  if (!updatedAt) return false;
  const t = new Date(updatedAt).getTime();
  if (Number.isNaN(t)) return false;
  return Date.now() - t < FENETRE_EN_COURS_MS;
}

/** Vrai si le document de l'assistant est en cours d'enregistrement. */
export function assistantEnCours(status: string | null | undefined): boolean {
  return status === 'processing' || status === 'pending';
}

// ─── Messages de fin, affiches sans rechargement de la page ──────────────────
export const MSG_FORMATION_PRETE = (nom: string) =>
  `✅ « ${nom} » est prêt : QCM construit.`;
export const MSG_ASSISTANT_PRET = (nom: string) =>
  `✅ « ${nom} » est enregistré : l'assistant peut l'utiliser.`;
export const MSG_ECHEC = (nom: string) =>
  `Le document « ${nom} » n'a pas pu être traité. Réessayez ou contactez le support.`;

/**
 * Vrai si le traitement vient de se terminer (moins de deux minutes).
 * Sert aux documents de l'assistant, traites en quelques secondes : la liste
 * les decouvre parfois deja termines, et le message de fin doit quand meme
 * s'afficher une fois.
 */
export function traitementRecent(processedAt: string | null | undefined): boolean {
  if (!processedAt) return false;
  const t = new Date(processedAt).getTime();
  if (Number.isNaN(t)) return false;
  const ecart = Date.now() - t;
  return ecart >= 0 && ecart < 2 * 60 * 1000;
}

/** Intervalle d'interrogation tant qu'au moins un element est en cours. */
export const INTERVALLE_SUIVI_MS = 15_000;
