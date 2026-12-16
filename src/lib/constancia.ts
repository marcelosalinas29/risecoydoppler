// Constancia de asistencia (A5): documento corto, independiente del informe.
// Se puede generar desde la ficha del turno O directamente desde la agenda
// (sin necesidad de entrar al turno), y está disponible siempre, sea cual
// sea el estado del turno (pendiente, en estudio, informado, incluso
// enviado/bloqueado), porque el paciente puede necesitarla igual.
import jsPDF from 'jspdf';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import type { Appointment } from '@/types/medical';
import type { SupabaseClient } from '@supabase/supabase-js';
import clinicLogo from '@/assets/clinic-logo.png';
import nexoSymbol from '@/assets/nexo-symbol-dark.png';
import signatureMarceloSalinas from '@/assets/signatures/marcelosalinas29.png';
import signatureMarimar from '@/assets/signatures/marimarschreiber.png';

export const SIGNATURE_IMAGES: Record<string, string> = {
  'marcelosalinas29@gmail.com': signatureMarceloSalinas,
  'marimarschreiber@gmail.com': signatureMarimar,
};

const loadImage = (src: string): Promise<HTMLImageElement> => {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (src && !src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(new Error(`No se pudo cargar imagen: ${src.substring(0, 80)}`));
    img.src = src;
  });
};

interface SigningProfile {
  full_name?: string | null;
  signature_text?: string | null;
  license_numbers?: string | null;
}

export interface BuildConstanciaOpts {
  appointment: Appointment;
  /** Médico actualmente logueado (candidato a firmante si el turno no tiene reportedBy). */
  currentUserId?: string | null;
  currentUserEmail?: string | null;
  currentProfile?: SigningProfile | null;
  supabase: SupabaseClient;
}

export async function buildConstanciaDoc(opts: BuildConstanciaOpts): Promise<jsPDF> {
  const { appointment, currentUserId, currentUserEmail, currentProfile, supabase } = opts;

  const doc = new jsPDF({ unit: 'mm', format: 'a5' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;

  try {
    const dmrImg = await loadImage(clinicLogo);
    const dmrRatio = dmrImg.naturalWidth / dmrImg.naturalHeight;
    const dmrH = 15;
    doc.addImage(clinicLogo, 'PNG', margin, 13, dmrH * dmrRatio, dmrH);
  } catch { /* logo opcional */ }
  try {
    const symSize = 11;
    doc.addImage(nexoSymbol, 'PNG', pageWidth - margin - symSize, 13, symSize, symSize);
  } catch { /* logo opcional */ }

  doc.setDrawColor(37, 99, 135);
  doc.setLineWidth(0.6);
  doc.line(margin, 33, pageWidth - margin, 33);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(20, 41, 77);
  doc.text('CONSTANCIA DE ASISTENCIA', pageWidth / 2, 45, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(92, 108, 130);
  doc.text('Ecografía y Doppler · Diagnóstico Médico Reconquista', pageWidth / 2, 51, { align: 'center' });

  const [ay, am, ad] = appointment.date.split('-').map(Number);
  const fechaLarga = format(new Date(ay, am - 1, ad), "d 'de' MMMM 'de' yyyy", { locale: es });
  const dniTxt = appointment.patient.dni ? `, DNI ${appointment.patient.dni},` : ',';
  const bodyText =
    `Se deja constancia de que ${appointment.patient.name.toUpperCase()}${dniTxt} ` +
    `concurrió en el día de la fecha, ${fechaLarga}, a las ${appointment.time} hs, ` +
    `a realizarse un estudio de control en este consultorio.\n\n` +
    `Se extiende la presente a solicitud del paciente, para los fines que estime corresponder.`;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(28, 42, 63);
  doc.text(bodyText, margin, 66, { align: 'justify', maxWidth: contentWidth, lineHeightFactor: 1.55 } as any);

  // Firma: siempre la del médico del estudio, no la de quien genera el documento.
  // 1) El médico que ya informó el turno (reportedBy), si existe.
  // 2) Si no, el médico asignado/agendado al turno (doctorId) — cubre turnos
  //    pendientes o en estudio, donde todavía no hay informe.
  // 3) Solo como último recurso (turnos viejos sin médico asignado), el
  //    usuario logueado que está generando la constancia.
  let pdfProfile: SigningProfile | null | undefined = currentProfile;
  let pdfEmail = currentUserEmail || '';
  const signingDoctorId = appointment.reportedBy || appointment.doctorId || null;
  if (signingDoctorId && signingDoctorId !== currentUserId) {
    const { data: doctorProfile } = await supabase
      .from('profiles').select('*').eq('user_id', signingDoctorId).single();
    if (doctorProfile) { pdfProfile = doctorProfile as any; pdfEmail = (doctorProfile as any).email || ''; }
  }
  const signatureImgSrc = SIGNATURE_IMAGES[pdfEmail];

  const signBlockWidth = 58;
  const signX = pageWidth - margin - signBlockWidth;
  let y = pageHeight - 44;

  if (signatureImgSrc) {
    try {
      const sigImg = await loadImage(signatureImgSrc);
      const sigRatio = sigImg.naturalWidth / sigImg.naturalHeight;
      let sigW = 30;
      let sigH = sigW / sigRatio;
      if (sigH > 14) { sigH = 14; sigW = sigH * sigRatio; }
      doc.addImage(signatureImgSrc, 'PNG', signX + (signBlockWidth - sigW) / 2, y, sigW, sigH);
      y += sigH + 2;
    } catch { /* sin firma digital cargada para este médico */ }
  }

  doc.setDrawColor(20, 41, 77);
  doc.setLineWidth(0.3);
  doc.line(signX, y, signX + signBlockWidth, y);

  const sigText = pdfProfile?.signature_text || pdfProfile?.full_name || 'Dr. Salinas A. Marcelo';
  doc.setFont('times', 'bolditalic');
  doc.setFontSize(9.5);
  doc.setTextColor(20, 41, 77);
  doc.text(sigText, signX + signBlockWidth / 2, y + 5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(92, 108, 130);
  doc.text(pdfProfile?.license_numbers || 'MN 134217  MP 7298', signX + signBlockWidth / 2, y + 9.5, { align: 'center' });

  // Sin sello aparte: la firma digital + nombre + matrícula ya cumplen esa función.

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(134, 148, 168);
  doc.text('Reconquista, Santa Fe · Tel. 3482437948 · WhatsApp 3482244516', pageWidth / 2, pageHeight - 9, { align: 'center' });

  return doc;
}

export function normalizeArgPhone(rawPhone: string): string {
  let phone = rawPhone.replace(/[\s\-\(\)\.\+]/g, '');
  if (phone.startsWith('549')) {
    // ya correcto
  } else if (phone.startsWith('54')) {
    phone = '549' + phone.substring(2);
  } else {
    if (phone.startsWith('0')) phone = phone.substring(1);
    phone = phone.replace(/^(\d{2,4})15(\d{6,})$/, '$1$2');
    phone = '549' + phone;
  }
  return phone.replace(/\D/g, '');
}

export async function downloadConstanciaPDF(opts: BuildConstanciaOpts): Promise<void> {
  const doc = await buildConstanciaDoc(opts);
  doc.save(`Constancia_${opts.appointment.patient.name.replace(/\s/g, '_')}_${opts.appointment.date}.pdf`);
}

export async function sendConstanciaViaWhatsApp(opts: BuildConstanciaOpts): Promise<void> {
  const { appointment, supabase } = opts;
  if (!appointment.patient.phone) {
    throw new Error('Falta el teléfono del paciente. Completalo antes de enviar la constancia.');
  }

  const waWindow = window.open('about:blank', '_blank');
  try {
    const doc = await buildConstanciaDoc(opts);
    const storagePath = `constancia_${appointment.id}.pdf`;
    const pdfBlob = doc.output('blob');
    const { error: uploadError } = await supabase.storage
      .from('reports')
      .upload(storagePath, pdfBlob, { contentType: 'application/pdf', upsert: true });
    if (uploadError) throw uploadError;

    const { data: urlData, error: signError } = await supabase.storage
      .from('reports')
      .createSignedUrl(storagePath, 60 * 60 * 24 * 365 * 10);
    if (signError || !urlData) throw signError || new Error('No se pudo generar el link de la constancia.');

    const phone = normalizeArgPhone(appointment.patient.phone);
    const [wy, wm, wd] = appointment.date.split('-').map(Number);
    const whatsappDate = format(new Date(wy, wm - 1, wd), "d/MM/yyyy");
    const message = encodeURIComponent(
      `*ECOGRAFÍA Y DOPPLER*\n*Diagnóstico Médico Reconquista*\n\nConstancia de asistencia de ${appointment.patient.name}\nFecha: ${whatsappDate}\n\n📄 *Descargá tu constancia aquí:*\n${urlData.signedUrl}`
    );
    const waUrl = `https://wa.me/${phone}?text=${message}`;

    if (waWindow && !waWindow.closed) {
      waWindow.location.href = waUrl;
    } else {
      window.location.href = waUrl;
    }
  } catch (err) {
    if (waWindow && !waWindow.closed) waWindow.close();
    throw err;
  }
}
