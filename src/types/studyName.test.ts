import { describe, it, expect } from 'vitest';
import { formatStudyType, resolveStudyTypeText, resolveMultipleStudyTexts, suggestStudyTypes, getStudyDuration, STUDY_TYPES } from './medical';

describe('nombres de estudio completos', () => {
  it('expande abreviaturas', () => {
    expect(formatStudyType('Eco Doppler Venoso MMII (TVP)')).toBe('DOPPLER VENOSO DE MIEMBROS INFERIORES');
    expect(formatStudyType('Ecografía Mamaria y Ginecológica TV')).toBe('ECOGRAFÍA MAMARIA Y GINECOLÓGICA TRANSVAGINAL');
    expect(formatStudyType('Eco Doppler Venoso MMII (Insuficiencia / Mapeo)')).toBe('DOPPLER VENOSO DE MIEMBROS INFERIORES');
    expect(formatStudyType('Eco Doppler Venoso MMSS')).toBe('DOPPLER VENOSO DE MIEMBROS SUPERIORES');
    expect(formatStudyType('Eco Doppler TSA')).toBe('DOPPLER TRONCOS SUPRAAÓRTICOS');
    expect(formatStudyType('TN y Doppler Uterino')).toBe('TRANSLUCENCIA NUCAL Y DOPPLER UTERINO');
  });
  it('ningún estudio de la lista queda abreviado', () => {
    for (const t of STUDY_TYPES) expect(formatStudyType(t)).not.toMatch(/\b(MMII|MMSS|TV|TVP|TSA|TN|ECO)\b/);
  });
});

describe('reconocimiento de estudios escritos a mano (resolveStudyTypeText)', () => {
  it('ignora paréntesis al reconocer abreviaturas, aunque se tipeen a mano', () => {
    expect(resolveStudyTypeText('Eco Doppler Venoso MMII (TVP)')).toEqual({
      kind: 'matched', canonical: 'Doppler Venoso de Miembros Inferiores (TVP)',
    });
    expect(resolveStudyTypeText('eco doppler venoso mmii (tvp)')).toEqual({
      kind: 'matched', canonical: 'Doppler Venoso de Miembros Inferiores (TVP)',
    });
  });
});

describe('varios estudios escritos juntos en el texto libre (resolveMultipleStudyTexts)', () => {
  it('reconoce cada estudio por separado aunque se escriban todos juntos con "+", incluso sin espacios', () => {
    const chunks = resolveMultipleStudyTexts('Ecografía Abdominal + Ecografía Transvaginal+Ecografia Mamaria');
    expect(chunks.map((c) => c.resolution)).toEqual([
      { kind: 'matched', canonical: 'Ecografía Abdominal' },
      { kind: 'matched', canonical: 'Ecografía Ginecológica Transvaginal' },
      { kind: 'matched', canonical: 'Ecografía Mamaria' },
    ]);
  });
  it('también separa por coma', () => {
    const chunks = resolveMultipleStudyTexts('Ecografía Abdominal, transvaginal');
    expect(chunks.map((c) => c.resolution.kind === 'matched' ? c.resolution.canonical : c.resolution)).toEqual([
      'Ecografía Abdominal', 'Ecografía Ginecológica Transvaginal',
    ]);
  });
  it('un estudio realmente no catalogado (ninguna coincidencia) queda como texto libre', () => {
    const chunks = resolveMultipleStudyTexts('Rarísima Cosa Nunca Vista');
    expect(chunks).toEqual([{ text: 'Rarísima Cosa Nunca Vista', resolution: { kind: 'freeform', text: 'Rarísima Cosa Nunca Vista' } }]);
  });
  it('coincidencia parcial sin ambigüedad (una sola posible) se reconoce igual, sin tener que escribir el nombre completo', () => {
    expect(resolveStudyTypeText('codo')).toEqual({ kind: 'matched', canonical: 'Ecografía de Codo' });
  });
  it('coincidencia parcial ambigua (coincide con más de un estudio) se deja como texto libre, no se adivina', () => {
    expect(resolveStudyTypeText('abdominal')).toEqual({ kind: 'freeform', text: 'abdominal' });
  });
});

describe('ecografías obstétricas 3D/4D/5D: variantes de escritura y doble turno', () => {
  it('reconoce distintas formas de escribir 5D', () => {
    for (const text of ['5D', 'eco 5d', 'Eco en 5D', 'ecografia 5d', 'ecografia en 5d', 'obstetrica 5d', 'ecografia obstetrica 5d', 'volumétrica', 'ecografia volumetrica']) {
      expect(resolveStudyTypeText(text)).toEqual({ kind: 'matched', canonical: 'Ecografía Obstétrica 5D' });
    }
  });
  it('reconoce distintas formas de escribir 4D y 3D', () => {
    expect(resolveStudyTypeText('eco 4d')).toEqual({ kind: 'matched', canonical: 'Ecografía Obstétrica 4D' });
    expect(resolveStudyTypeText('ecografia en 4D')).toEqual({ kind: 'matched', canonical: 'Ecografía Obstétrica 4D' });
    expect(resolveStudyTypeText('eco 3d')).toEqual({ kind: 'matched', canonical: 'Ecografía Obstétrica 3D' });
    expect(resolveStudyTypeText('ecografia obstetrica 3d')).toEqual({ kind: 'matched', canonical: 'Ecografía Obstétrica 3D' });
  });
  it('3D/4D/5D ocupan el doble de turno, igual que el Doppler', () => {
    expect(getStudyDuration('Ecografía Obstétrica 5D', 10)).toBe(20);
    expect(getStudyDuration('Ecografía Obstétrica 4D', 10)).toBe(20);
    expect(getStudyDuration('Ecografía Obstétrica 3D', 10)).toBe(20);
  });
});

describe('turnos combinados: varios estudios en un mismo turno (getStudyDuration)', () => {
  const slots = (studyType: string) => getStudyDuration(studyType, 10) / 10;

  it('misma región anatómica: no importa cuántos estudios, sigue siendo 1 turno', () => {
    expect(slots('Ecografía Abdominal + Ecografía Renal + Ecografía Vesical')).toBe(1);
  });
  it('hasta 2 estudios en regiones distintas: 1 turno', () => {
    expect(slots('Ecografía Mamaria + Ecografía Ginecológica Transvaginal')).toBe(1);
  });
  it('3 a 4 estudios en regiones distintas: 2 turnos', () => {
    expect(slots('Ecografía Mamaria + Ecografía Abdominal + Ecografía Ginecológica Transvaginal')).toBe(2);
    expect(slots('Ecografía Tiroidea + Ecografía Mamaria + Ecografía Abdominal + Ecografía Ginecológica Transvaginal')).toBe(2);
  });
  it('5 o más estudios en regiones distintas: 3 turnos (tope)', () => {
    expect(slots('Ecografía Tiroidea + Ecografía de Rodilla + Ecografía Mamaria + Ecografía Abdominal + Ecografía Ginecológica Transvaginal')).toBe(3);
  });
  it('Doppler + un estudio normal más: sigue en 2 turnos (el Doppler ya los cubre)', () => {
    expect(slots('Doppler Renal + Ecografía Tiroidea')).toBe(2);
    expect(slots('Doppler Renal + Ecografía Mamaria + Ecografía Ginecológica Transvaginal')).toBe(2);
  });
  it('Doppler + varios estudios normales de distintas regiones: 3 turnos', () => {
    // Doppler Testicular no comparte región con ninguno de los otros 4, para aislar el caso.
    expect(slots('Doppler Testicular + Ecografía Abdominal + Ecografía Mamaria + Ecografía Tiroidea + Ecografía Renal')).toBe(3);
  });
  it('Doppler combinado con otro estudio de la MISMA región: se absorbe (no suma región aparte)', () => {
    expect(slots('Doppler Renal + Ecografía Abdominal')).toBe(2);
  });
  it('dos Doppler de regiones distintas: sigue siendo 1 turno de Doppler (2 turnos)', () => {
    expect(slots('Doppler Testicular + Doppler Tiroideo')).toBe(2);
  });
  it('tres Doppler de regiones distintas: Doppler + un turno normal más (3 turnos)', () => {
    expect(slots('Doppler Arterial de Vasos de Cuello + Doppler Aorta Abdominal + Doppler Arterial de Miembros Inferiores')).toBe(3);
  });
  it('combinación extrema (varios Doppler + varios estudios normales): tope absoluto de 3 turnos', () => {
    expect(slots('Doppler Arterial de Miembros Inferiores + Doppler Venoso de Miembros Inferiores (TVP) + Ecografía Abdominal + Ecografía Mamaria + Ecografía Ginecológica Transvaginal + Ecografía Tiroidea')).toBe(3);
  });
  it('un estudio solo sigue funcionando igual que antes (sin combinar)', () => {
    expect(slots('Doppler Renal')).toBe(2);
    expect(slots('Ecografía Obstétrica 5D')).toBe(2);
    expect(slots('Punción Aspiración con Aguja Fina (PAAF) guiada por Ecografía')).toBe(3);
    expect(slots('Ecografía Abdominal')).toBe(1);
  });
});

describe('partes blandas con cantidad (ej. "PB x2")', () => {
  it('reconoce "partes blandas" sin abreviar', () => {
    expect(resolveStudyTypeText('partes blandas')).toEqual({ kind: 'matched', canonical: 'Ecografía de Partes Blandas' });
  });
  it('ignora la cantidad al final (x2, x3, x4) al reconocer el estudio', () => {
    for (const text of ['PB x2', 'pb x3', 'PBx4', 'partes blandas x2', 'Partes Blandas X3']) {
      expect(resolveStudyTypeText(text)).toEqual({ kind: 'matched', canonical: 'Ecografía de Partes Blandas' });
    }
  });
});

describe('sugerencias de autocompletado (suggestStudyTypes)', () => {
  it('sugiere el estudio oficial a partir de un apodo/abreviatura', () => {
    expect(suggestStudyTypes('transvaginal')).toContain('Ecografía Ginecológica Transvaginal');
    expect(suggestStudyTypes('mmii tvp')).toContain('Doppler Venoso de Miembros Inferiores (TVP)');
  });
  it('sugiere por coincidencia parcial del nombre oficial', () => {
    expect(suggestStudyTypes('mamaria')).toContain('Ecografía Mamaria');
  });
  it('no sugiere nada para texto vacío', () => {
    expect(suggestStudyTypes('')).toEqual([]);
  });
});
