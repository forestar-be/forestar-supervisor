export type ManualTimeField = 'hour' | 'minute' | 'second';

/**
 * Recalcule le temps de travail (en secondes) après une saisie manuelle d'un
 * des trois champs (heure, minute, seconde). Une saisie non numérique laisse
 * le temps inchangé, comme l'ancien composant.
 */
export function computeManualWorkingTime(
  currentSeconds: number,
  field: ManualTimeField,
  rawValue: string,
): number {
  const value = Number(String(rawValue).replace(/\D/g, ''));
  if (Number.isNaN(value)) {
    return currentSeconds;
  }
  if (field === 'hour') {
    return value * 3600 + (currentSeconds % 3600);
  }
  if (field === 'minute') {
    return (
      Math.floor(currentSeconds / 3600) * 3600 +
      value * 60 +
      (currentSeconds % 60)
    );
  }
  return Math.floor(currentSeconds / 60) * 60 + value;
}

/**
 * Ne renvoie que les champs qui diffèrent entre l'état courant et l'état
 * initial — c'est le corps de la requête `PATCH`. Comparaison par référence
 * pour les tableaux et les `Date`, comme l'ancien `handleUpdate` : un nouveau
 * tableau ou une nouvelle date compte comme un changement même si son contenu
 * est identique.
 */
export function diffRepairFields<T extends Record<string, unknown>>(
  current: T,
  initial: T,
): Partial<T> {
  const changed: Partial<T> = {};
  (Object.keys(current) as Array<keyof T>).forEach((key) => {
    if (current[key] !== initial[key]) {
      changed[key] = current[key];
    }
  });
  return changed;
}
