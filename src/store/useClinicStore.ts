import { create } from 'zustand';
import { supabase } from '@/integrations/supabase/client';
import type { Appointment, Patient, StudyStatus, ArrivalState } from '@/types/medical';
import { calcularEdad, normalizeDni } from '@/types/medical';
import { trackMutation } from '@/hooks/useRealtimeSync';

let lastPatientsLoad = 0;
let lastAppointmentsLoad = 0;
const LOAD_COOLDOWN = 30000; // 30 seconds minimum between full reloads

interface ClinicStore {
  patients: Patient[];
  appointments: Appointment[];
  loading: boolean;
  fetchAppointmentDetail: (id: string) => Promise<Appointment | null>;
  fetchPatients: (force?: boolean) => Promise<void>;
  fetchAppointments: (force?: boolean) => Promise<void>;
  addPatient: (patient: Omit<Patient, 'id' | 'age'> & { age?: number }) => Promise<Patient>;
  addAppointment: (data: { patientId: string; studyType: string; date: string; time: string; observations?: string; doctorId?: string; esSobreturno?: boolean; sobreturnoAcordadoCon?: string }) => Promise<Appointment>;
  updateAppointmentStatus: (id: string, status: StudyStatus) => Promise<void>;
  updateAppointmentReport: (id: string, report: string, reportedBy?: string) => Promise<void>;
  updateAppointmentStudyType: (id: string, studyType: string) => Promise<void>;
  updateAppointmentSchedule: (id: string, changes: { time?: string; studyType?: string; status?: StudyStatus; doctorId?: string; esSobreturno?: boolean; sobreturnoAcordadoCon?: string | null }) => Promise<void>;
  updateAppointmentTime: (id: string, time: string) => Promise<void>;
  updateAppointmentDate: (id: string, date: string) => Promise<void>;
  updateAppointmentObservations: (id: string, observations: string) => Promise<void>;
  updateAppointmentAsistio: (id: string, asistio: boolean) => Promise<void>;
  setArrivalState: (id: string, state: ArrivalState) => Promise<void>;
  deleteAppointment: (id: string) => Promise<void>;
  rescheduleAppointment: (id: string, date: string, time: string, doctorId?: string) => Promise<void>;
  addImagesToAppointment: (id: string, images: string[]) => Promise<void>;
  addStorageImagesToAppointment: (id: string, urls: string[]) => Promise<void>;
  removeImageFromAppointment: (id: string, index: number) => Promise<void>;
  removeStorageImage: (id: string, index: number) => Promise<void>;
  getAppointmentsByDate: (date: string) => Appointment[];
  getPatientAppointments: (patientId: string) => Appointment[];
  searchPatients: (query: string) => Patient[];
  searchPatientsRemote: (query: string) => Promise<void>;
  updatePatient: (id: string, data: Partial<Pick<Patient, 'name' | 'phone' | 'dni' | 'obraSocial' | 'fechaNacimiento' | 'dniMaterno' | 'cortesia'>>) => Promise<void>;
  updateAppointmentCortesia: (id: string, cortesia: boolean) => Promise<void>;
  getAppointment: (id: string) => Appointment | undefined;
  getPatient: (id: string) => Patient | undefined;
  findPatientByDni: (dni: string) => Promise<Patient | null>;
  fetchAppointmentsRange: (opts: { from?: string; to?: string; patientIds?: string[] }) => Promise<Appointment[]>;
}

const APPOINTMENTS_WINDOW_DAYS = 180;
const APPOINTMENT_LIST_COLUMNS = 'id, patient_id, study_type, status, date, time, observations, reported_by, asistio, arrival_state, was_bypassed, rejoined_at, created_at, created_by, doctor_id, es_sobreturno, sobreturno_acordado_con, cortesia, patients(*)';

function mapPatient(p: any): Patient {
  return {
    id: p.id,
    dni: p.dni || '',
    name: p.name,
    age: p.fecha_nacimiento ? calcularEdad(p.fecha_nacimiento) : p.age,
    phone: p.phone,
    fechaNacimiento: p.fecha_nacimiento || undefined,
    obraSocial: p.obra_social || '',
    dniTipo: p.dni_tipo || 'DNI',
    dniMaterno: !!p.dni_materno,
    cortesia: !!p.cortesia,
  };
}

function mapAppointment(a: any): Appointment {
  return {
    id: a.id,
    patientId: a.patient_id,
    patient: mapPatient(a.patients),
    studyType: a.study_type,
    status: a.status as StudyStatus,
    date: a.date,
    time: a.time,
    report: a.report || '',
    images: (a.images as string[]) || [],
    imageUrls: (a.image_urls as string[]) || [],
    observations: a.observations || '',
    reportedBy: a.reported_by || null,
    asistio: a.asistio ?? false,
    arrivalState: (a.arrival_state ?? (a.asistio ? 'arrived' : null)) as ArrivalState,
    wasBypassed: !!a.was_bypassed,
    rejoinedAt: a.rejoined_at ?? null,
    createdAt: a.created_at,
    doctorId: a.doctor_id ?? null,
    esSobreturno: !!a.es_sobreturno,
    sobreturnoAcordadoCon: a.sobreturno_acordado_con ?? null,
    cortesia: !!a.cortesia,
  };
}

export const useClinicStore = create<ClinicStore>()((set, get) => ({
  patients: [],
  appointments: [],
  loading: false,

  fetchAppointmentDetail: async (id: string) => {
    const { data, error } = await supabase
      .from('appointments')
      .select('*, patients(*)')
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const full = mapAppointment(data);
    set((s) => ({
      appointments: s.appointments.some((a) => a.id === id)
        ? s.appointments.map((a) => a.id === id ? full : a)
        : [full, ...s.appointments],
    }));
    return full;
  },

  fetchPatients: async (force = false) => {
    if (!force && get().patients.length > 0 && Date.now() - lastPatientsLoad < LOAD_COOLDOWN) return;
    // El servidor devuelve como máximo 1000 filas por consulta: paginamos.
    const PAGE = 1000;
    const all: any[] = [];
    for (let page = 0; page < 10; page++) {
      const from = page * PAGE;
      const { data, error } = await supabase
        .from('patients')
        .select('*')
        .order('name')
        .range(from, from + PAGE - 1);
      if (error) {
        console.error('Error loading patients:', error);
        break;
      }
      if (!data || data.length === 0) break;
      all.push(...data);
      if (data.length < PAGE) break;
    }
    if (all.length > 0) {
      set({ patients: all.map(mapPatient) });
      lastPatientsLoad = Date.now();
    }
  },

  fetchAppointments: async (force = false) => {
    if (!force && get().appointments.length > 0 && Date.now() - lastAppointmentsLoad < LOAD_COOLDOWN) {
      set({ loading: false });
      return;
    }
    set({ loading: true });
    // Últimos 6 meses. El servidor entrega como máximo 1000 filas por consulta: se pide por páginas.
    const since = new Date();
    since.setDate(since.getDate() - APPOINTMENTS_WINDOW_DAYS);
    const dateFilter = since.toISOString().split('T')[0];
    const existingAppointments = new Map(get().appointments.map((appointment) => [appointment.id, appointment]));
    const PAGE = 1000;
    const all: any[] = [];
    let failed = false;
    for (let page = 0; page < 20; page++) {
      const from = page * PAGE;
      const { data, error } = await supabase
        .from('appointments')
        .select(APPOINTMENT_LIST_COLUMNS)
        .gte('date', dateFilter)
        .order('created_at', { ascending: false })
        .order('id')
        .range(from, from + PAGE - 1);
      if (error) {
        console.error('Error loading appointments:', error);
        failed = true;
        break;
      }
      if (!data || data.length === 0) break;
      all.push(...data);
      if (data.length < PAGE) break;
    }
    if (!failed) {
      set({
        appointments: all.map((a: any) => {
          const existing = existingAppointments.get(a.id);
          return mapAppointment({
            ...a,
            report: existing?.report ?? '',
            images: existing?.images ?? [],
            image_urls: a.image_urls ?? existing?.imageUrls ?? [],
            reported_by: a.reported_by ?? existing?.reportedBy ?? null,
          });
        }),
      });
      lastAppointmentsLoad = Date.now();
    }
    set({ loading: false });
  },

  addPatient: async (data) => {
    const age = data.fechaNacimiento ? calcularEdad(data.fechaNacimiento) : (data.age || 0);
    const { data: inserted, error } = await supabase
      .from('patients')
      .insert({
        dni: data.dni,
        name: data.name,
        age,
        phone: data.phone,
        fecha_nacimiento: data.fechaNacimiento || null,
        obra_social: data.obraSocial || '',
        dni_tipo: data.dniTipo || 'DNI',
        dni_materno: !!data.dniMaterno,
        cortesia: !!data.cortesia,
      } as any)
      .select()
      .single();
    if (error) {
      console.error('Error adding patient:', error);
      throw error;
    }
    const patient = mapPatient(inserted);
    set((s) => ({ patients: [...s.patients, patient] }));
    return patient;
  },

  addAppointment: async (data) => {
    // El turno nuevo nace con la cortesía "permanente" del paciente (si la tiene cargada),
    // salvo que se indique explícitamente lo contrario; después se puede tildar/destildar por turno.
    const inheritedCortesia = get().patients.find((p) => p.id === data.patientId)?.cortesia;
    const { data: inserted, error } = await supabase
      .from('appointments')
      .insert({
        patient_id: data.patientId,
        study_type: data.studyType,
        status: 'pending',
        date: data.date,
        time: data.time,
        observations: data.observations || '',
        doctor_id: data.doctorId || null,
        es_sobreturno: !!data.esSobreturno,
        sobreturno_acordado_con: data.sobreturnoAcordadoCon?.trim() || null,
        cortesia: !!inheritedCortesia,
        report: '',
        images: [],
      } as any)
      .select('*, patients(*)')
      .single();
    if (error) {
      console.error('Error adding appointment:', error, data);
      throw error;
    }
    const appointment = mapAppointment(inserted);
    trackMutation(appointment.id);
    set((s) => ({
      patients: s.patients.some((p) => p.id === appointment.patientId)
        ? s.patients
        : [...s.patients, appointment.patient],
      appointments: [appointment, ...s.appointments],
    }));
    return appointment;
  },

  updateAppointmentStatus: async (id, status) => {
    trackMutation(id);
    await supabase.from('appointments').update({ status }).eq('id', id);
    set((s) => ({
      appointments: s.appointments.map((a) => (a.id === id ? { ...a, status } : a)),
    }));
  },

  updateAppointmentReport: async (id, report, reportedBy) => {
    trackMutation(id);
    const updateData: any = { report };
    if (reportedBy) updateData.reported_by = reportedBy;
    const { data: updated, error } = await supabase
      .from('appointments')
      .update(updateData)
      .eq('id', id)
      .select('*, patients(*)')
      .maybeSingle();
    if (error) {
      console.error('Error saving report:', error);
      throw error;
    }
    if (!updated) {
      throw new Error('No se pudo verificar el guardado del informe');
    }
    const updatedAppointment = mapAppointment(updated);
    set((s) => ({
      appointments: s.appointments.some((a) => a.id === id)
        ? s.appointments.map((a) => (a.id === id ? updatedAppointment : a))
        : [updatedAppointment, ...s.appointments],
    }));
  },

  updateAppointmentStudyType: async (id, studyType) => {
    trackMutation(id);
    const { error } = await supabase.from('appointments').update({ study_type: studyType }).eq('id', id);
    if (error) throw error;
    set((s) => ({
      appointments: s.appointments.map((a) => (a.id === id ? { ...a, studyType } : a)),
    }));
  },

  /** Cambia hora, estudio y/o estado en una sola operación (así la base verifica el resultado final, no pasos sueltos). */
  updateAppointmentSchedule: async (id, changes) => {
    const upd: any = {};
    if (changes.time !== undefined) upd.time = changes.time;
    if (changes.studyType !== undefined) upd.study_type = changes.studyType;
    if (changes.status !== undefined) upd.status = changes.status;
    if (changes.doctorId !== undefined) upd.doctor_id = changes.doctorId;
    if (changes.esSobreturno !== undefined) upd.es_sobreturno = changes.esSobreturno;
    if (changes.sobreturnoAcordadoCon !== undefined) upd.sobreturno_acordado_con = changes.sobreturnoAcordadoCon?.trim() || null;
    if (Object.keys(upd).length === 0) return;
    trackMutation(id);
    const { error } = await supabase.from('appointments').update(upd).eq('id', id);
    if (error) throw error;
    set((s) => ({
      appointments: s.appointments.map((a) => (a.id === id ? {
        ...a,
        ...(changes.time !== undefined ? { time: changes.time } : {}),
        ...(changes.studyType !== undefined ? { studyType: changes.studyType } : {}),
        ...(changes.status !== undefined ? { status: changes.status } : {}),
        ...(changes.doctorId !== undefined ? { doctorId: changes.doctorId } : {}),
        ...(changes.esSobreturno !== undefined ? { esSobreturno: changes.esSobreturno } : {}),
        ...(changes.sobreturnoAcordadoCon !== undefined ? { sobreturnoAcordadoCon: changes.sobreturnoAcordadoCon } : {}),
      } : a)),
    }));
  },

  updateAppointmentTime: async (id, time) => {
    trackMutation(id);
    const { error } = await supabase.from('appointments').update({ time }).eq('id', id);
    if (error) throw error;
    set((s) => ({
      appointments: s.appointments.map((a) => (a.id === id ? { ...a, time } : a)),
    }));
  },

  updateAppointmentDate: async (id, date) => {
    trackMutation(id);
    const { error } = await supabase.from('appointments').update({ date }).eq('id', id);
    if (error) throw error;
    set((s) => ({
      appointments: s.appointments.map((a) => (a.id === id ? { ...a, date } : a)),
    }));
  },

  updateAppointmentObservations: async (id, observations) => {
    trackMutation(id);
    await supabase.from('appointments').update({ observations } as any).eq('id', id);
    set((s) => ({
      appointments: s.appointments.map((a) => (a.id === id ? { ...a, observations } : a)),
    }));
  },

  updateAppointmentAsistio: async (id, asistio) => {
    trackMutation(id);
    const { error } = await supabase.from('appointments').update({ asistio } as any).eq('id', id);
    if (!error) {
      set((s) => ({
        appointments: s.appointments.map((a) => (a.id === id ? { ...a, asistio } : a)),
      }));
    }
  },

  updateAppointmentCortesia: async (id, cortesia) => {
    trackMutation(id);
    const { error } = await supabase.from('appointments').update({ cortesia } as any).eq('id', id);
    if (error) throw error;
    set((s) => ({
      appointments: s.appointments.map((a) => (a.id === id ? { ...a, cortesia } : a)),
    }));
  },

  setArrivalState: async (id, state) => {
    trackMutation(id);
    const asistio = state === 'arrived';
    const current = get().appointments.find((a) => a.id === id);
    const wasBypassedBefore = current?.wasBypassed ?? false;
    // "tarde" o "no vino" saltan el turno (deja de ser "próximo" automáticamente).
    // Si vuelve a marcarse "llegó" después de haber sido salteado, se reinserta
    // como pendiente especial (rejoinedAt marca cuándo reapareció). "Sin marcar"
    // (null) limpia todo, como si nunca hubiera pasado.
    let wasBypassed = wasBypassedBefore;
    let rejoinedAt: string | null = current?.rejoinedAt ?? null;
    if (state === 'late' || state === 'missed') {
      wasBypassed = true;
      rejoinedAt = null;
    } else if (state === 'arrived') {
      rejoinedAt = wasBypassedBefore ? new Date().toISOString() : null;
      // wasBypassed se mantiene igual que antes (true si ya venía salteado)
    } else {
      wasBypassed = false;
      rejoinedAt = null;
    }
    const { error } = await supabase.from('appointments')
      .update({ arrival_state: state, asistio, was_bypassed: wasBypassed, rejoined_at: rejoinedAt } as any)
      .eq('id', id);
    if (error) throw error;
    set((s) => ({
      appointments: s.appointments.map((a) => (a.id === id ? { ...a, arrivalState: state, asistio, wasBypassed, rejoinedAt } : a)),
    }));
  },

  addImagesToAppointment: async (id, images) => {
    const current = get().appointments.find((a) => a.id === id);
    if (!current) return;
    const updated = [...current.images, ...images];
    trackMutation(id);
    await supabase.from('appointments').update({ images: updated }).eq('id', id);
    set((s) => ({
      appointments: s.appointments.map((a) => a.id === id ? { ...a, images: updated } : a),
    }));
  },

  addStorageImagesToAppointment: async (id, urls) => {
    const current = get().appointments.find((a) => a.id === id);
    if (!current) return;
    const updated = [...current.imageUrls, ...urls];
    trackMutation(id);
    const { error } = await supabase.from('appointments').update({ image_urls: updated } as any).eq('id', id);
    if (error) throw error;
    set((s) => ({
      appointments: s.appointments.map((a) => a.id === id ? { ...a, imageUrls: updated } : a),
    }));
  },

  removeImageFromAppointment: async (id, index) => {
    const current = get().appointments.find((a) => a.id === id);
    if (!current) return;
    const updated = current.images.filter((_, i) => i !== index);
    trackMutation(id);
    await supabase.from('appointments').update({ images: updated }).eq('id', id);
    set((s) => ({
      appointments: s.appointments.map((a) => a.id === id ? { ...a, images: updated } : a),
    }));
  },

  removeStorageImage: async (id, index) => {
    const current = get().appointments.find((a) => a.id === id);
    if (!current) return;
    const updated = current.imageUrls.filter((_, i) => i !== index);
    trackMutation(id);
    await supabase.from('appointments').update({ image_urls: updated } as any).eq('id', id);
    set((s) => ({
      appointments: s.appointments.map((a) => a.id === id ? { ...a, imageUrls: updated } : a),
    }));
  },

  getAppointmentsByDate: (date) => get().appointments.filter((a) => a.date === date),

  getPatientAppointments: (patientId) =>
    get()
      .appointments.filter((a) => a.patientId === patientId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),

  // Busca turnos en toda la historia (más allá de los 6 meses cargados). No toca la lista
  // en memoria: devuelve solo lo pedido, sin informe ni imágenes (se cargan al abrir el estudio).
  fetchAppointmentsRange: async ({ from, to, patientIds }) => {
    const PAGE = 1000;
    const out: any[] = [];
    for (let page = 0; page < 30; page++) {
      let q = supabase.from('appointments').select(APPOINTMENT_LIST_COLUMNS);
      if (from) q = q.gte('date', from);
      if (to) q = q.lte('date', to);
      if (patientIds && patientIds.length > 0) q = q.in('patient_id', patientIds);
      const { data, error } = await q
        .order('date', { ascending: false })
        .order('time', { ascending: false })
        .order('id')
        .range(page * PAGE, page * PAGE + PAGE - 1);
      if (error) throw error;
      if (!data || data.length === 0) break;
      out.push(...data);
      if (data.length < PAGE) break;
    }
    return out.map((a) => mapAppointment({ ...a, report: '', images: [], image_urls: a.image_urls ?? [] }));
  },

  // Búsqueda: primero por DNI (con o sin puntos), después por apellido y nombre
  // sin importar tildes, mayúsculas ni el orden de las palabras.
  searchPatients: (query) => {
    const fold = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const q = fold(query).trim();
    if (!q) return get().patients;
    const digits = q.replace(/[\s.\-_/]/g, '');
    const isNumeric = /^\d+$/.test(digits) && digits.length >= 2;
    const tokens = q.split(/\s+/).filter(Boolean);
    const scored: { p: Patient; score: number }[] = [];
    for (const p of get().patients) {
      const dni = fold(normalizeDni(p.dni));
      const phone = (p.phone || '').replace(/\D/g, '');
      const name = fold(p.name);
      let score = -1;
      if (isNumeric) {
        if (dni === digits) score = 0;
        else if (dni.includes(digits)) score = 1;
        else if (phone.includes(digits)) score = 3;
      } else if (dni && dni === q.replace(/[\s.\-_/]/g, '')) {
        score = 0; // DNI con letras (documento extranjero)
      }
      if (score < 0 && !isNumeric && tokens.every((t) => name.includes(t))) {
        score = name.startsWith(tokens[0]) ? 2 : 4;
      }
      if (score >= 0) scored.push({ p, score });
    }
    return scored
      .sort((x, y) => x.score - y.score || x.p.name.localeCompare(y.p.name))
      .map((x) => x.p);
  },

  // Busca directamente en la base y suma los resultados a la lista local,
  // para que el filtro local encuentre pacientes que no estaban cargados.
  searchPatientsRemote: async (query) => {
    const q = query.trim();
    if (q.length < 2) return;
    const safe = q.replace(/[%,()]/g, ' ').trim();
    if (!safe) return;
    const { data, error } = await supabase
      .from('patients')
      .select('*')
      .or(`name.ilike.%${safe}%,dni.ilike.%${safe}%,phone.ilike.%${safe}%`)
      .order('name')
      .limit(50);
    if (error) {
      console.error('Error searching patients:', error);
      return;
    }
    if (!data || data.length === 0) return;
    set((s) => {
      const byId = new Map(s.patients.map((p) => [p.id, p]));
      let changed = false;
      for (const row of data) {
        const mapped = mapPatient(row);
        if (!byId.has(mapped.id)) changed = true;
        byId.set(mapped.id, mapped);
      }
      if (!changed) return s;
      return {
        patients: Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name)),
      };
    });
  },

  deleteAppointment: async (id) => {
    trackMutation(id);
    const { error } = await supabase.from('appointments').delete().eq('id', id);
    if (error) throw error;
    set((s) => ({
      appointments: s.appointments.filter((a) => a.id !== id),
    }));
  },

  rescheduleAppointment: async (id, date, time, doctorId) => {
    trackMutation(id);
    const upd: any = { date, time };
    if (doctorId) upd.doctor_id = doctorId;
    const { error } = await supabase.from('appointments').update(upd).eq('id', id);
    if (error) throw error;
    set((s) => ({
      appointments: s.appointments.map((a) => (a.id === id ? { ...a, date, time, ...(doctorId ? { doctorId } : {}) } : a)),
    }));
  },

  getAppointment: (id) => get().appointments.find((a) => a.id === id),
  updatePatient: async (id, data) => {
    const updateData: any = {};
    if (data.name !== undefined) updateData.name = data.name;
    if (data.phone !== undefined) updateData.phone = data.phone;
    if (data.dni !== undefined) updateData.dni = data.dni;
    if (data.dniMaterno !== undefined) updateData.dni_materno = data.dniMaterno;
    if (data.obraSocial !== undefined) updateData.obra_social = data.obraSocial;
    if (data.cortesia !== undefined) updateData.cortesia = data.cortesia;
    if (data.fechaNacimiento !== undefined) {
      updateData.fecha_nacimiento = data.fechaNacimiento;
      updateData.age = calcularEdad(data.fechaNacimiento);
    }
    const { error } = await supabase.from('patients').update(updateData).eq('id', id);
    if (error) throw error;
    const age = data.fechaNacimiento ? calcularEdad(data.fechaNacimiento) : undefined;
    const merged = age !== undefined ? { ...data, age } : data;
    set((s) => ({
      patients: s.patients.map((p) => p.id === id ? { ...p, ...merged } : p),
      appointments: s.appointments.map((a) => a.patientId === id ? { ...a, patient: { ...a.patient, ...merged } } : a),
    }));
  },

  getPatient: (id) => get().patients.find((p) => p.id === id),

  findPatientByDni: async (dni: string) => {
    const wanted = normalizeDni(dni);
    if (!wanted) return null;
    // Primero entre los pacientes cargados, comparando sin puntos (los viejos pueden tener "12.345.678")
    const local = get().patients.find((p) => !p.dniMaterno && normalizeDni(p.dni) === wanted);
    if (local) return local;
    // Si no está cargado, buscar en la base tal cual se escribió y sin puntos
    const candidates = Array.from(new Set([dni.trim(), wanted]));
    const { data } = await supabase
      .from('patients')
      .select('*')
      .in('dni', candidates)
      .eq('dni_materno', false)
      .limit(1)
      .maybeSingle();
    if (!data) return null;
    return mapPatient(data);
  },
}));
