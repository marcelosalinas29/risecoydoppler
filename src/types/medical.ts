export type StudyStatus = 'pending' | 'in-study' | 'reported' | 'sent' | 'cancelled' | 'no-show';

/** Turno cancelado o ausente: se marca, no se borra, y libera el horario. */
export function isInactiveStatus(status: string): boolean {
  return status === 'cancelled' || status === 'no-show';
}

export type StudyType = string;

/** Llegada del paciente a la sala: llegó (verde), demorado / avisó (amarillo), no llegó (rojo). null = sin marcar. */
export type ArrivalState = 'arrived' | 'late' | 'missed' | null;
export const ARRIVAL_LABELS: Record<'arrived' | 'late' | 'missed', string> = {
  arrived: 'Llegó',
  late: 'Demorado / avisó',
  missed: 'No llegó',
};
export function resolveArrival(a: { arrivalState?: ArrivalState; asistio?: boolean }): ArrivalState {
  return a.arrivalState ?? (a.asistio ? 'arrived' : null);
}

export interface Patient {
  id: string;
  dni: string;
  name: string;
  age: number;
  phone: string;
  fechaNacimiento?: string; // ISO date
  obraSocial?: string;
  dniTipo?: string; // 'DNI' | 'PASAPORTE' | 'OTRO'
  dniMaterno?: boolean; // recién nacido que usa el DNI de la madre
  cortesia?: boolean; // paciente "cortesía" permanente: sus turnos nuevos nacen sin cargo (ver Appointment.cortesia)
}

export interface Appointment {
  id: string;
  patientId: string;
  patient: Patient;
  studyType: string;
  status: StudyStatus;
  date: string; // ISO date
  time: string; // HH:mm
  report: string;
  images: string[]; // base64 data URLs (legacy)
  imageUrls: string[]; // Storage URLs (new)
  observations?: string;
  reportedBy?: string | null;
  asistio: boolean;
  arrivalState?: ArrivalState; // llegada del paciente: null = sin marcar
  wasBypassed?: boolean; // se lo saltó el "próximo turno" (llegó tarde o no vino en su momento)
  rejoinedAt?: string | null; // cuándo volvió a marcarse "llegó" después de haber sido salteado
  createdAt: string;
  doctorId?: string | null; // médico asignado al turno (los turnos viejos no tienen)
  sobreturnoAcordadoCon?: string | null; // con quién se acordó un sobreturno fuera del horario del médico
  esSobreturno?: boolean; // se atiende por encima de la agenda: no ocupa ni bloquea horarios
  cortesia?: boolean; // turno "cortesía": no se factura/cobra (salvo que tenga obra social/prepaga que cubra); nace copiando patient.cortesia, pero se puede tildar/destildar por turno
}

export function normalizeDni(dni?: string | null): string {
  return (dni || '').toUpperCase().replace(/[\s.\-_/]/g, '').trim();
}

/** Al escribir el DNI: sin puntos, espacios ni guiones, sin importar cómo se tipee. Conserva letras (documentos extranjeros). */
export function cleanDniInput(value: string): string {
  return value.toUpperCase().replace(/[\s.\-_/]/g, '');
}

/** Teléfono: característica por defecto de Argentina (celular), modificable. */
export const PHONE_DEFAULT_PREFIX = '+549';
export function cleanPhoneInput(value: string): string {
  return value.replace(/[\s.\-()]/g, '');
}
/** Hay un número real si, además de la característica, quedan más de 4 dígitos. */
export function hasPhoneNumber(value: string): boolean {
  return value.replace(/\D/g, '').length > 6;
}
/** Qué se guarda: vacío si solo quedó la característica por defecto. */
export function phoneToSave(value: string): string {
  const v = cleanPhoneInput(value);
  return hasPhoneNumber(v) ? v : '';
}

/** Arma el nombre completo: primero apellido, después nombres. */
export function composePatientName(apellido: string, nombres: string): string {
  return `${apellido.trim()} ${nombres.trim()}`.replace(/\s+/g, ' ').trim();
}

/** DNI que sirve para reconocer a la persona. Un recién nacido con DNI de la madre NO se une con ella. */
export function identityDni(patient: Pick<Patient, 'dni' | 'dniMaterno'>): string {
  return patient.dniMaterno ? '' : normalizeDni(patient.dni);
}

export const DNI_TIPOS: { value: string; label: string }[] = [
  { value: 'DNI', label: 'DNI' },
  { value: 'PASAPORTE', label: 'Pasaporte' },
  { value: 'OTRO', label: 'Otro documento' },
];

export function getPatientHistoryKey(patient: Pick<Patient, 'id' | 'dni' | 'dniMaterno'>): string {
  const normalizedDni = identityDni(patient);
  return normalizedDni ? `dni:${normalizedDni}` : `patient:${patient.id}`;
}

/**
 * Turno guardado por la secretaria sin DNI y/o fecha de nacimiento del paciente (por ejemplo,
 * cuando pide el turno por WhatsApp y todavía no pasó esos datos). Se marca en rojo en la
 * agenda hasta que se complete — a más tardar en recepción, antes de marcar la llegada.
 * Importante: mientras falte el DNI, el puente automático Orthanc→RIS no va a poder
 * encontrar el turno (empareja por DNI + fecha), así que las imágenes de ese estudio
 * van a quedar pendientes de carga manual hasta que se complete el dato.
 */
export function hasIncompleteData(patient: Pick<Patient, 'dni' | 'fechaNacimiento'>): boolean {
  return !normalizeDni(patient.dni) || !patient.fechaNacimiento;
}

export const STUDY_TYPES: string[] = [
  // Abdominal / general
  'Ecografía Abdominal',
  'Ecografía Hepatobiliopancreática (Abdomen Superior)',
  'Ecografía de Pared Abdominal',
  'Ecografía Renal',
  'Ecografía Renal y Vesicoprostática',
  'Ecografía Vesical',
  'Ecografía Prostática',
  'Ecografía Vesical y Prostática',
  'Ecografía Pélvica',
  // Tiroides / cuello
  'Ecografía Tiroidea',
  'Ecografía de Partes Blandas de Cuello',
  // Mamaria / ginecológica
  'Ecografía Mamaria',
  'Ecografía Ginecológica',
  'Ecografía Ginecológica Transvaginal',
  'Ecografía Mamaria y Ecografía Ginecológica Transvaginal',
  'Ecografía Ginecológica con Recuento Folicular',
  'Ecografía Ginecológica con Monitoreo de la Ovulación',
  'Doppler Ginecológico Transvaginal',
  // Obstétrica
  'Ecografía Obstétrica',
  'Ecografía Obstétrica Morfológica',
  'Ecografía Obstétrica TN',
  'TN y Doppler Uterino',
  'Ecografía Obstétrica 3D',
  'Ecografía Obstétrica 4D',
  'Ecografía Obstétrica 5D',
  'Doppler Materno-Fetal',
  // Testicular / peneano
  'Ecografía Testicular',
  'Doppler Testicular',
  'Doppler Peneano',
  // Otros órganos (Doppler)
  'Doppler Tiroideo',
  'Doppler Hepático',
  'Doppler Renal',
  'Doppler Aorta Abdominal',
  'Doppler Oftálmico',
  'Ecografía Ocular',
  'Doppler de Arterias Temporales',
  // Partes blandas / articular
  'Ecografía de Partes Blandas',
  'Doppler de Partes Blandas',
  'Ecografía Muscular',
  'Ecografía Articular',
  'Doppler Power Articular',
  'Ecografía de Hombro',
  'Ecografía de Tendón de Aquiles',
  'Ecografía de Rodilla',
  'Ecografía de Muñeca',
  'Ecografía de Tobillo',
  'Ecografía de Codo',
  'Ecografía de Tejido Celular Subcutáneo',
  'Ecografía de Caderas',
  // Pleural / cerebral
  'Ecografía Pleural',
  'Ecografía Cerebral Transfontanelar',
  // Doppler de cuello
  'Doppler Arterial de Vasos de Cuello',
  'Doppler Venoso de Vasos de Cuello',
  'Doppler de Troncos Supraaórticos',
  'Doppler de Sustancia Nigra',
  // Doppler de miembros
  'Doppler Arterial de Miembros Inferiores',
  'Doppler Venoso de Miembros Inferiores (TVP)',
  'Doppler Venoso de Miembros Inferiores (Insuficiencia / Mapeo)',
  'Doppler Arterial de Miembros Superiores',
  'Doppler Venoso de Miembros Superiores',
  // Funcional / procedimientos
  'Test de Función Endotelial',
  'Punción Aspiración con Aguja Fina (PAAF) guiada por Ecografía',
  'Biopsia con Aguja Gruesa (Trucut) guiada por Ecografía',
];

/** Texto "pelado" para comparar (sin tildes, mayúsculas, sin puntuación de los costados). */
function normalizeForMatch(s: string): string {
  return s
    .normalize('NFD').replace(/[̀-ͯ]/g, '') // saca tildes
    .toUpperCase()
    .replace(/[.,;:()]/g, ' ') // paréntesis también se ignoran (ej. "MMII (TVP)")
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Diccionario de sinónimos / jerga / abreviaturas que anotan las secretarias,
 * mapeado al nombre OFICIAL del estudio (el que figura en STUDY_TYPES). La
 * clave ya está normalizada (ver normalizeForMatch). Esto es lo que permite
 * que no importe cómo se tipee: el título final siempre es el oficial.
 */
const STUDY_TYPE_SYNONYMS: Record<string, string> = {
  'SCAN FETAL': 'Ecografía Obstétrica Morfológica',
  'ECOGRAFIA MORFOLOGICA': 'Ecografía Obstétrica Morfológica',
  'ECOGRAFIA OBSTETRICA MORFOLOGICA': 'Ecografía Obstétrica Morfológica',
  'MORFOLOGICA': 'Ecografía Obstétrica Morfológica',
  '5D': 'Ecografía Obstétrica 5D',
  '5 D': 'Ecografía Obstétrica 5D',
  'ECO 5D': 'Ecografía Obstétrica 5D',
  'ECO EN 5D': 'Ecografía Obstétrica 5D',
  'ECOGRAFIA 5D': 'Ecografía Obstétrica 5D',
  'ECOGRAFIA EN 5D': 'Ecografía Obstétrica 5D',
  'OBSTETRICA 5D': 'Ecografía Obstétrica 5D',
  'ECOGRAFIA OBSTETRICA 5D': 'Ecografía Obstétrica 5D',
  'ECOGRAFIA OBSTETRICA EN 5D': 'Ecografía Obstétrica 5D',
  'VOLUMETRICA': 'Ecografía Obstétrica 5D',
  'ECOGRAFIA VOLUMETRICA': 'Ecografía Obstétrica 5D',
  'ECOGRAFIA OBSTETRICA VOLUMETRICA': 'Ecografía Obstétrica 5D',
  '4D': 'Ecografía Obstétrica 4D',
  '4 D': 'Ecografía Obstétrica 4D',
  'ECO 4D': 'Ecografía Obstétrica 4D',
  'ECO EN 4D': 'Ecografía Obstétrica 4D',
  'ECOGRAFIA 4D': 'Ecografía Obstétrica 4D',
  'ECOGRAFIA EN 4D': 'Ecografía Obstétrica 4D',
  'OBSTETRICA 4D': 'Ecografía Obstétrica 4D',
  'ECOGRAFIA OBSTETRICA 4D': 'Ecografía Obstétrica 4D',
  'ECOGRAFIA OBSTETRICA EN 4D': 'Ecografía Obstétrica 4D',
  '3D': 'Ecografía Obstétrica 3D',
  '3 D': 'Ecografía Obstétrica 3D',
  'ECO 3D': 'Ecografía Obstétrica 3D',
  'ECO EN 3D': 'Ecografía Obstétrica 3D',
  'ECOGRAFIA 3D': 'Ecografía Obstétrica 3D',
  'ECOGRAFIA EN 3D': 'Ecografía Obstétrica 3D',
  'OBSTETRICA 3D': 'Ecografía Obstétrica 3D',
  'ECOGRAFIA OBSTETRICA 3D': 'Ecografía Obstétrica 3D',
  'ECOGRAFIA OBSTETRICA EN 3D': 'Ecografía Obstétrica 3D',
  'TN': 'Ecografía Obstétrica TN',
  'ECOGRAFIA OBSTETRICA TN': 'Ecografía Obstétrica TN',
  'TB': 'Ecografía de Partes Blandas',
  'PB': 'Ecografía de Partes Blandas',
  'PARTES': 'Ecografía de Partes Blandas',
  'PARTES BLANDAS': 'Ecografía de Partes Blandas',
  'ECOGRAFIA TB': 'Ecografía de Partes Blandas',
  'ECOGRAFIA PB': 'Ecografía de Partes Blandas',
  'ECOGRAFIA PARTES BLANDAS': 'Ecografía de Partes Blandas',
  'ECOGRAFIA DE PARTES BLANDAS': 'Ecografía de Partes Blandas',
  'TEJIDOS BLANDOS': 'Ecografía de Partes Blandas',
  'ECOGRAFIA DE TEJIDOS BLANDOS': 'Ecografía de Partes Blandas',
  'ECOGRAFIA DE TEJIDO BLANDO': 'Ecografía de Partes Blandas',
  'DOPPLER PB': 'Doppler de Partes Blandas',
  'DOPPLER TB': 'Doppler de Partes Blandas',
  'TV': 'Ecografía Ginecológica Transvaginal',
  'ECOGRAFIA TV': 'Ecografía Ginecológica Transvaginal',
  'ECOGRAFIA TRANSVAGINAL': 'Ecografía Ginecológica Transvaginal',
  'TRANSVAGINAL': 'Ecografía Ginecológica Transvaginal',
  'GINECOLOGICA TV': 'Ecografía Ginecológica Transvaginal',
  'ECOGRAFIA GINECOLOGICA TV': 'Ecografía Ginecológica Transvaginal',
  'GINECOLOGICA TRANSVAGINAL': 'Ecografía Ginecológica Transvaginal',
  'MAMARIA Y TRANSVAGINAL': 'Ecografía Mamaria y Ecografía Ginecológica Transvaginal',
  'ECOGRAFIA MAMARIA Y TRANSVAGINAL': 'Ecografía Mamaria y Ecografía Ginecológica Transvaginal',
  'MAMARIA Y GINECOLOGICA TV': 'Ecografía Mamaria y Ecografía Ginecológica Transvaginal',
  'ECOGRAFIA MAMARIA Y GINECOLOGICA TV': 'Ecografía Mamaria y Ecografía Ginecológica Transvaginal',
  'RECUENTO FOLICULAR': 'Ecografía Ginecológica con Recuento Folicular',
  'MONITOREO DE LA OVULACION': 'Ecografía Ginecológica con Monitoreo de la Ovulación',
  'MONITOREO OVULACION': 'Ecografía Ginecológica con Monitoreo de la Ovulación',
  'CADERITAS': 'Ecografía de Caderas',
  'CADERA': 'Ecografía de Caderas',
  'CEREBRO': 'Ecografía Cerebral Transfontanelar',
  'ECOGRAFIA CEREBRAL': 'Ecografía Cerebral Transfontanelar',
  'TRANSFONTANELAR': 'Ecografía Cerebral Transfontanelar',
  'PLEURA': 'Ecografía Pleural',
  'ECOGRAFIA PLEURAL': 'Ecografía Pleural',
  'MAPEO': 'Doppler Venoso de Miembros Inferiores (Insuficiencia / Mapeo)',
  'MAPEO VENOSO': 'Doppler Venoso de Miembros Inferiores (Insuficiencia / Mapeo)',
  'TVP': 'Doppler Venoso de Miembros Inferiores (TVP)',
  'TSA': 'Doppler de Troncos Supraaórticos',
  'ECO DOPPLER TSA': 'Doppler de Troncos Supraaórticos',
  'DOPPLER TSA': 'Doppler de Troncos Supraaórticos',
  'DOPPLER DE TRONCOS SUPRAAORTICOS': 'Doppler de Troncos Supraaórticos',
  'DOPPLER DE VASOS DE CUELLO': 'Doppler de Troncos Supraaórticos',
  'ECOGRAFIA DOPPLER DE VASOS DE CUELLO': 'Doppler de Troncos Supraaórticos',
  'DOPPLER ARTERIAL MMII': 'Doppler Arterial de Miembros Inferiores',
  'ECO DOPPLER ARTERIAL MMII': 'Doppler Arterial de Miembros Inferiores',
  'DOPPLER VENOSO MMII': 'Doppler Venoso de Miembros Inferiores (Insuficiencia / Mapeo)',
  'ECO DOPPLER VENOSO MMII': 'Doppler Venoso de Miembros Inferiores (Insuficiencia / Mapeo)',
  'ECO DOPPLER VENOSO MMII TVP': 'Doppler Venoso de Miembros Inferiores (TVP)',
  'DOPPLER ARTERIAL MMSS': 'Doppler Arterial de Miembros Superiores',
  'ECO DOPPLER ARTERIAL MMSS': 'Doppler Arterial de Miembros Superiores',
  'DOPPLER VENOSO MMSS': 'Doppler Venoso de Miembros Superiores',
  'ECO DOPPLER VENOSO MMSS': 'Doppler Venoso de Miembros Superiores',
  'DOPPLER RENAL': 'Doppler Renal',
  'ECO DOPPLER ARTERIAS RENALES': 'Doppler Renal',
  'ECO DOPPLER RENAL': 'Doppler Renal',
  'DOPPLER HEPATICO': 'Doppler Hepático',
  'ECO DOPPLER HEPATICO': 'Doppler Hepático',
  'DOPPLER AORTA ABDOMINAL': 'Doppler Aorta Abdominal',
  'ECO DOPPLER AORTA ABDOMINAL': 'Doppler Aorta Abdominal',
  'SUSTANCIA NIGRA': 'Doppler de Sustancia Nigra',
  'ECO DOPPLER SUSTANCIA NIGRA': 'Doppler de Sustancia Nigra',
  'DOPPLER TESTICULAR': 'Doppler Testicular',
  'DOPPLER TIROIDEO': 'Doppler Tiroideo',
  'DOPPLER OFTALMICO': 'Doppler Oftálmico',
  'OCULAR': 'Ecografía Ocular',
  'ECOGRAFIA OCULAR': 'Ecografía Ocular',
  'DOPPLER ARTERIAS TEMPORALES': 'Doppler de Arterias Temporales',
  'DOPPLER TEMPORALES': 'Doppler de Arterias Temporales',
  'DOPPLER PENEANO': 'Doppler Peneano',
  'DOPPLER DE ARTERIAS PENEANAS': 'Doppler Peneano',
  'POWER DOPPLER ARTICULAR': 'Doppler Power Articular',
  'DOPPLER POWER ARTICULAR': 'Doppler Power Articular',
  'DOPPLER ARTICULAR': 'Doppler Power Articular',
  'AQUILES': 'Ecografía de Tendón de Aquiles',
  'TENDON DE AQUILES': 'Ecografía de Tendón de Aquiles',
  'MUÑECA': 'Ecografía de Muñeca',
  'MUNECA': 'Ecografía de Muñeca',
  'TOBILLO': 'Ecografía de Tobillo',
  'CODO': 'Ecografía de Codo',
  'RODILLA': 'Ecografía de Rodilla',
  'TEJIDO CELULAR SUBCUTANEO': 'Ecografía de Tejido Celular Subcutáneo',
  'TCS': 'Ecografía de Tejido Celular Subcutáneo',
  'PARTES BLANDAS DE CUELLO': 'Ecografía de Partes Blandas de Cuello',
  'PAROTIDA': 'Ecografía de Partes Blandas de Cuello',
  'GLANDULAS SALIVALES': 'Ecografía de Partes Blandas de Cuello',
  'PARED ABDOMINAL': 'Ecografía de Pared Abdominal',
  'HERNIA': 'Ecografía de Pared Abdominal',
  'HERNIA INGUINAL': 'Ecografía de Pared Abdominal',
  'HERNIA UMBILICAL': 'Ecografía de Pared Abdominal',
};

/**
 * Términos que las secretarias a veces anotan pero que NO son un estudio
 * médico real: en vez de mapear solo, hay que preguntar y sugerir la opción
 * correcta (ej. "pulmón" no existe como ecografía; lo real es pleural).
 */
const STUDY_TYPE_NEEDS_CONFIRMATION: Record<string, string> = {
  'PULMON': 'Ecografía Pleural',
  'PULMONES': 'Ecografía Pleural',
  'ECOGRAFIA DE PULMON': 'Ecografía Pleural',
  'ECOGRAFIA DE PULMONES': 'Ecografía Pleural',
  'ECOGRAFIA PULMONAR': 'Ecografía Pleural',
};

/** Marca visible (en rojo) cuando se cargó "Ecografía" sin especificar de qué, a la espera de que se corrija. */
export const PENDING_DEFINITION_SUFFIX = ' (PENDIENTE DE DEFINIR)';

export function isPendingDefinition(studyType: string): boolean {
  return studyType.includes(PENDING_DEFINITION_SUFFIX);
}

export type StudyTextResolution =
  | { kind: 'empty' }
  | { kind: 'bare' } // "Ecografía" sola, sin especificar
  | { kind: 'needs_confirmation'; suggestion: string }
  | { kind: 'matched'; canonical: string }
  | { kind: 'freeform'; text: string };

/**
 * Las secretarias a veces anotan cuántas zonas de partes blandas pidió el
 * médico tratante (ej. "PB x2", "Partes Blandas x3"): esa cantidad no cambia
 * QUÉ estudio es (sigue siendo Ecografía de Partes Blandas), así que se
 * ignora al reconocerlo. El médico elige a mano, al informar, cuántas y
 * cuáles plantillas precargadas usar, independientemente de la cantidad
 * anotada acá.
 */
function stripQuantityMarker(norm: string): string {
  return norm.replace(/\s*[X×]\s*\d+\s*$/, '').trim();
}

/**
 * Analiza lo que escribió la secretaria en el campo de texto libre y decide
 * qué hacer: reconocerlo y traducirlo al nombre oficial, dejarlo pasar tal
 * cual (si no hay ninguna coincidencia, es un estudio realmente nuevo/raro),
 * o pedir confirmación (si es ambiguo o no es un estudio real).
 */
export function resolveStudyTypeText(raw: string): StudyTextResolution {
  const trimmed = raw.trim();
  if (!trimmed) return { kind: 'empty' };
  const norm = normalizeForMatch(trimmed);
  if (norm === 'ECOGRAFIA' || norm === 'ECO') return { kind: 'bare' };

  const tryResolve = (n: string): StudyTextResolution | null => {
    if (STUDY_TYPE_NEEDS_CONFIRMATION[n]) {
      return { kind: 'needs_confirmation', suggestion: STUDY_TYPE_NEEDS_CONFIRMATION[n] };
    }
    if (STUDY_TYPE_SYNONYMS[n]) return { kind: 'matched', canonical: STUDY_TYPE_SYNONYMS[n] };
    // ¿Ya es exactamente uno de los nombres oficiales (con otra may/min o tildes)?
    const exact = STUDY_TYPES.find((t) => normalizeForMatch(t) === n);
    if (exact) return { kind: 'matched', canonical: exact };
    // Última chance antes de darlo por texto libre: si coincide, sin ambigüedad,
    // con el nombre de un solo estudio de la lista (coincidencia parcial), se
    // toma ese. Si hay más de uno que coincide, queda como texto libre (mejor
    // pedir que se aclare que adivinar mal).
    if (n.length >= 4) {
      const partial = STUDY_TYPES.filter((t) => normalizeForMatch(t).includes(n));
      if (partial.length === 1) return { kind: 'matched', canonical: partial[0] };
    }
    return null;
  };

  const direct = tryResolve(norm);
  if (direct) return direct;

  const normNoQty = stripQuantityMarker(norm);
  if (normNoQty !== norm) {
    const withoutQty = tryResolve(normNoQty);
    if (withoutQty) return withoutQty;
  }

  return { kind: 'freeform', text: trimmed };
}

/**
 * Divide un texto en varios estudios (separados por "+" o coma) y resuelve
 * cada uno por separado. Así, aunque se escriban varios estudios juntos en
 * el cuadro de texto libre, cada uno se reconoce individualmente en vez de
 * quedar todo como un solo texto libre sin reconocer.
 */
export function resolveMultipleStudyTexts(raw: string): { text: string; resolution: StudyTextResolution }[] {
  return raw.split(/[+,]/).map((s) => s.trim()).filter(Boolean)
    .map((text) => ({ text, resolution: resolveStudyTypeText(text) }));
}

/**
 * Sugerencias de estudios oficiales (de la lista, o por apodo/abreviatura
 * conocida) que coinciden con lo que se va escribiendo. Para el autocompletado
 * del cuadro de texto libre: así, si ya existe en la lista, se tilda en vez
 * de dejarlo como texto libre.
 */
export function suggestStudyTypes(query: string, limit = 6): string[] {
  const q = normalizeForMatch(query);
  if (!q) return [];
  const results: string[] = [];
  const add = (name: string) => { if (!results.includes(name)) results.push(name); };
  for (const t of STUDY_TYPES) {
    if (normalizeForMatch(t).includes(q)) add(t);
  }
  for (const [alias, canonical] of Object.entries(STUDY_TYPE_SYNONYMS)) {
    if (alias.includes(q)) add(canonical);
  }
  return results.slice(0, limit);
}

/**
 * Orden fijo de las combinaciones (ej. "Mamaria + Ginecológica" siempre en
 * el mismo orden, sin importar en qué orden se tildaron). Los estudios que
 * no están en el catálogo oficial (texto libre) van al final, en el orden
 * en que se escribieron.
 */
export function orderStudyParts(parts: string[]): string[] {
  const known = parts.filter((p) => STUDY_TYPES.includes(p));
  const unknown = parts.filter((p) => !STUDY_TYPES.includes(p));
  known.sort((a, b) => STUDY_TYPES.indexOf(a) - STUDY_TYPES.indexOf(b));
  return [...known, ...unknown];
}

export const STATUS_LABELS: Record<StudyStatus, string> = {
  'pending': 'Pendiente',
  'in-study': 'En estudio',
  'reported': 'Reportado',
  'sent': 'Enviado',
  'cancelled': 'Cancelado',
  'no-show': 'Ausente',
};

/** Calculate age in years from birth date (legacy, returns number of years) */
export function calcularEdad(fechaNacimiento: string | Date): number {
  const birth = new Date(fechaNacimiento);
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const monthDiff = today.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
    age--;
  }
  return age;
}

export type EdadUnit = 'días' | 'semanas' | 'meses' | 'años';
export interface EdadDetallada {
  value: number;
  unit: EdadUnit;
}

/**
 * Calendar-exact age with smart unit:
 *  < 7 días → días
 *  7 días a < 1 mes → semanas
 *  1 mes a < 1 año → meses
 *  ≥ 1 año → años
 */
export function calcularEdadDetallada(fechaNacimiento: string | Date): EdadDetallada {
  const birth = typeof fechaNacimiento === 'string'
    ? (() => {
        const [y, m, d] = fechaNacimiento.split('T')[0].split('-').map(Number);
        return new Date(y, (m || 1) - 1, d || 1);
      })()
    : new Date(fechaNacimiento);
  const today = new Date();
  const todayMid = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const birthMid = new Date(birth.getFullYear(), birth.getMonth(), birth.getDate());

  // Years (calendar-exact)
  let years = todayMid.getFullYear() - birthMid.getFullYear();
  const monthDiff = todayMid.getMonth() - birthMid.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && todayMid.getDate() < birthMid.getDate())) {
    years--;
  }
  if (years >= 1) return { value: years, unit: 'años' };

  // Months (calendar-exact)
  let months = (todayMid.getFullYear() - birthMid.getFullYear()) * 12 + (todayMid.getMonth() - birthMid.getMonth());
  if (todayMid.getDate() < birthMid.getDate()) months--;
  if (months >= 1) return { value: months, unit: 'meses' };

  // Days
  const days = Math.max(0, Math.floor((todayMid.getTime() - birthMid.getTime()) / 86400000));
  if (days >= 7) return { value: Math.floor(days / 7), unit: 'semanas' };
  return { value: days, unit: 'días' };
}

/** Formatted string e.g. "3 meses", "44 años" */
export function formatEdad(fechaNacimiento?: string | Date | null, fallbackYears?: number): string {
  if (fechaNacimiento) {
    const e = calcularEdadDetallada(fechaNacimiento);
    return `${e.value} ${e.unit}`;
  }
  if (typeof fallbackYears === 'number') return `${fallbackYears} años`;
  return '';
}

/**
 * Región anatómica de cada estudio oficial (ver STUDY_TYPES), para calcular
 * cuántos turnos ocupa una combinación de varios estudios en un mismo turno.
 * Los estudios de una misma región se hacen "en el mismo lugar" (no hace
 * falta más tiempo por combinarlos); los de regiones distintas sí.
 */
const STUDY_REGIONS: Record<string, string> = {
  'Ecografía Abdominal': 'abdomino_pelvico',
  'Ecografía Hepatobiliopancreática (Abdomen Superior)': 'abdomino_pelvico',
  'Ecografía de Pared Abdominal': 'abdomino_pelvico',
  'Ecografía Renal': 'abdomino_pelvico',
  'Ecografía Renal y Vesicoprostática': 'abdomino_pelvico',
  'Ecografía Vesical': 'abdomino_pelvico',
  'Ecografía Prostática': 'abdomino_pelvico',
  'Ecografía Vesical y Prostática': 'abdomino_pelvico',
  'Ecografía Pélvica': 'abdomino_pelvico',
  'Doppler Renal': 'abdomino_pelvico',
  'Doppler Aorta Abdominal': 'abdomino_pelvico',
  'Doppler Hepático': 'abdomino_pelvico',
  'Ecografía Tiroidea': 'cuello',
  'Ecografía de Partes Blandas de Cuello': 'cuello',
  'Doppler Tiroideo': 'cuello',
  'Doppler Arterial de Vasos de Cuello': 'cuello',
  'Doppler Venoso de Vasos de Cuello': 'cuello',
  'Doppler de Troncos Supraaórticos': 'cuello',
  'Doppler de Sustancia Nigra': 'cuello',
  'Ecografía Mamaria': 'mama',
  'Ecografía Ginecológica': 'ginecologico',
  'Ecografía Ginecológica Transvaginal': 'ginecologico',
  'Ecografía Mamaria y Ecografía Ginecológica Transvaginal': 'mama_ginecologico',
  'Ecografía Ginecológica con Recuento Folicular': 'ginecologico',
  'Ecografía Ginecológica con Monitoreo de la Ovulación': 'ginecologico',
  'Doppler Ginecológico Transvaginal': 'ginecologico',
  'Ecografía Obstétrica': 'obstetrico',
  'Ecografía Obstétrica Morfológica': 'obstetrico',
  'Ecografía Obstétrica TN': 'obstetrico',
  'TN y Doppler Uterino': 'obstetrico',
  'Ecografía Obstétrica 3D': 'obstetrico',
  'Ecografía Obstétrica 4D': 'obstetrico',
  'Ecografía Obstétrica 5D': 'obstetrico',
  'Doppler Materno-Fetal': 'obstetrico',
  'Ecografía Testicular': 'urologico_masculino',
  'Doppler Testicular': 'urologico_masculino',
  'Doppler Peneano': 'urologico_masculino',
  'Doppler Oftálmico': 'ocular',
  'Ecografía Ocular': 'ocular',
  'Doppler de Arterias Temporales': 'temporal',
  'Ecografía de Partes Blandas': 'partes_blandas',
  'Doppler de Partes Blandas': 'partes_blandas',
  'Ecografía Muscular': 'partes_blandas',
  'Ecografía Articular': 'partes_blandas',
  'Doppler Power Articular': 'partes_blandas',
  'Ecografía de Tejido Celular Subcutáneo': 'partes_blandas',
  'Ecografía de Hombro': 'hombro',
  'Ecografía de Tendón de Aquiles': 'aquiles',
  'Ecografía de Rodilla': 'rodilla',
  'Ecografía de Muñeca': 'muneca',
  'Ecografía de Tobillo': 'tobillo',
  'Ecografía de Codo': 'codo',
  'Ecografía de Caderas': 'caderas',
  'Ecografía Pleural': 'pleural',
  'Ecografía Cerebral Transfontanelar': 'cerebral',
  'Doppler Arterial de Miembros Inferiores': 'mmii',
  'Doppler Venoso de Miembros Inferiores (TVP)': 'mmii',
  'Doppler Venoso de Miembros Inferiores (Insuficiencia / Mapeo)': 'mmii',
  'Doppler Arterial de Miembros Superiores': 'mmss',
  'Doppler Venoso de Miembros Superiores': 'mmss',
  'Test de Función Endotelial': 'funcional',
  'Punción Aspiración con Aguja Fina (PAAF) guiada por Ecografía': 'procedimiento',
  'Biopsia con Aguja Gruesa (Trucut) guiada por Ecografía': 'procedimiento',
};

/** Región de un estudio (ya en mayúsculas, como lo arma getStudyDuration). Si no es un estudio oficial catalogado, cada uno cuenta como su propia región (no se asume que comparte lugar con otro). */
function studyRegion(upperPart: string): string {
  const norm = normalizeForMatch(upperPart);
  const official = STUDY_TYPES.find((t) => normalizeForMatch(t) === norm);
  return (official && STUDY_REGIONS[official]) || `freeform:${norm}`;
}

/** Peso (en turnos) de UN estudio individual, sin combinar con otros. */
function studyWeight(s: string): number {
  if (s.includes('PUNCIÓN') || s.includes('PUNCION') || s.includes('BIOPSIA') || s.includes('PAAF') || s.includes('TRUCUT')) return 3;
  if (
    s.includes('DOPPLER') ||
    s.includes('MORFOLÓGICA') ||
    s.includes('MORFOLOGICA') ||
    s.includes(' TN') ||
    s.startsWith('TN ') ||
    s === 'TN' ||
    s.includes('SCAN FETAL') ||
    s.includes('DOPPLER MATERNO') ||
    s.includes('TEST DE FUNCIÓN ENDOTELIAL') ||
    s.includes('TEST DE FUNCION ENDOTELIAL') ||
    // Ecografía obstétrica 3D/4D/5D (volumétrica): igual que el Doppler,
    // ocupa el doble de tiempo/turnos que una ecografía común.
    /(^|\s)[345]D(\s|$)/.test(s)
  ) return 2;
  return 1;
}

/**
 * Calcula cuántos turnos ocupa un turno, incluso con varios estudios
 * combinados (separados por "+"):
 *  1. Cada estudio tiene un peso: normal = 1, Doppler/Morfológica/TN/Scan
 *     Fetal/3D-4D-5D = 2, Punción/Biopsia = 3.
 *  2. Se agrupan por región anatómica (ver STUDY_REGIONS); dentro de la
 *     misma región se toma el peso MÁXIMO, no se suma (ej. Doppler arterial
 *     + venoso del mismo miembro siguen pesando 2, no 4).
 *  3. El turno nunca pesa menos que su región más pesada ("ancla"); por
 *     encima de eso, sumar regiones distintas va agregando turnos de a poco
 *     (cada 2 "puntos" de peso combinado suman un turno más), nunca de golpe.
 *  4. Tope absoluto: 3 turnos (30 min con el intervalo habitual de 10), por
 *     más estudios distintos que se combinen en un mismo turno.
 */
export function getStudyDuration(studyType: string, baseInterval: number = 10): number {
  if (!studyType) return baseInterval;
  const upper = studyType.toUpperCase();
  const parts = upper.split(/\s*\+\s*/).map(s => s.trim()).filter(Boolean);
  if (parts.length === 0) return baseInterval;

  const weightByRegion = new Map<string, number>();
  for (const part of parts) {
    const region = studyRegion(part);
    const weight = studyWeight(part);
    weightByRegion.set(region, Math.max(weightByRegion.get(region) || 0, weight));
  }
  const weights = [...weightByRegion.values()];
  const anchor = Math.max(...weights);
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const slots = Math.min(3, Math.max(anchor, Math.ceil(totalWeight / 2)));

  return slots * baseInterval;
}

/** Format study type string: replace "+" with "," and last with "y" */
/** Abreviaturas que se escriben completas en cualquier lugar donde se muestre el nombre del estudio. */
const STUDY_ABBREVIATIONS: [RegExp, string][] = [
  [/^ECO DOPPLER\b/, 'DOPPLER'],
  [/^ECO\b(?!GRAF)/, 'ECOGRAFÍA'],
  [/\bMMII\b/g, 'DE MIEMBROS INFERIORES'],
  [/\bMMSS\b/g, 'DE MIEMBROS SUPERIORES'],
  [/\bTVP\b/g, 'TROMBOSIS VENOSA PROFUNDA'],
  [/\bTSA\b/g, 'TRONCOS SUPRAAÓRTICOS'],
  [/\bTN\b/g, 'TRANSLUCENCIA NUCAL'],
  [/\bTV\b/g, 'TRANSVAGINAL'],
  [/\bABD\.?(?=\s|$)/g, 'ABDOMINAL'],
];

/** Nombre completo del estudio: mayúscula y sin abreviar (los estudios viejos guardados abreviados también se ven completos). */
export function expandStudyName(name: string): string {
  let out = name.toUpperCase().replace(/\s+/g, ' ').trim();
  for (const [re, full] of STUDY_ABBREVIATIONS) out = out.replace(re, full);
  return out.replace(/\s+/g, ' ').trim();
}

/** El protocolo (TVP, Insuficiencia/Mapeo) solo orienta al médico qué plantilla usar: no va en el título del estudio. */
export function studyTitle(name: string): string {
  const pending = isPendingDefinition(name);
  const clean = name.replace(PENDING_DEFINITION_SUFFIX, '').replace(/\s*\((TVP|Insuficiencia\s*\/\s*Mapeo)\)/gi, '');
  const title = expandStudyName(clean);
  return pending ? `${title} ⚠ PENDIENTE DE DEFINIR` : title;
}

/** Protocolo entre paréntesis (solo identificativo para el médico), si lo tiene. */
export function studyProtocol(name: string): string {
  const m = name.match(/\((TVP|Insuficiencia\s*\/\s*Mapeo)\)/i);
  if (!m) return '';
  return m[1].toUpperCase() === 'TVP' ? 'Protocolo: trombosis venosa profunda' : 'Protocolo: insuficiencia venosa / mapeo';
}

export function formatStudyType(studyType: string): string {
  const parts = studyType.split(/\s*\+\s*/).map(s => studyTitle(s)).filter(Boolean);
  if (parts.length <= 1) return parts[0] || studyType.toUpperCase();
  if (parts.length === 2) return `${parts[0]} Y ${parts[1]}`;
  return parts.slice(0, -1).join(', ') + ' Y ' + parts[parts.length - 1];
}
