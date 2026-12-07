import { describe, expect, it } from 'vitest';
import { computeManualWorkingTime, diffRepairFields } from './single-repair';

describe('computeManualWorkingTime', () => {
  it('met à jour les heures en conservant minutes et secondes', () => {
    // 1h 5m 10s = 3910s -> passer à 2h => garder 5m10s (310s restant)
    expect(computeManualWorkingTime(3910, 'hour', '2')).toBe(2 * 3600 + 310);
  });

  it('met à jour les minutes en conservant heures et secondes', () => {
    expect(computeManualWorkingTime(3910, 'minute', '10')).toBe(
      3600 + 10 * 60 + 10,
    );
  });

  it('met à jour les secondes en conservant heures et minutes', () => {
    expect(computeManualWorkingTime(3910, 'second', '45')).toBe(
      3600 + 5 * 60 + 45,
    );
  });

  it('traite une saisie sans chiffre comme 0, comme l’ancien composant', () => {
    // Tous les caractères non numériques sont retirés avant conversion ;
    // une chaîne sans chiffre devient 0, pas NaN.
    expect(computeManualWorkingTime(3910, 'hour', 'abc')).toBe(310);
  });

  it('nettoie les caractères non numériques', () => {
    expect(computeManualWorkingTime(0, 'minute', '12min')).toBe(12 * 60);
  });
});

describe('diffRepairFields', () => {
  it('ne renvoie que les champs modifiés', () => {
    const initial = { a: 1, b: 'x', c: true };
    const current = { a: 1, b: 'y', c: true };
    expect(diffRepairFields(current, initial)).toEqual({ b: 'y' });
  });

  it('renvoie un objet vide sans changement', () => {
    const state = { a: 1, b: 'x' };
    expect(diffRepairFields({ ...state }, { ...state })).toEqual({});
  });

  it('compare les tableaux par référence, comme l’ancien handleUpdate', () => {
    const initial = { list: [1, 2, 3] };
    const current = { list: [1, 2, 3] }; // même contenu, référence différente
    expect(diffRepairFields(current, initial)).toEqual({ list: [1, 2, 3] });
  });
});
