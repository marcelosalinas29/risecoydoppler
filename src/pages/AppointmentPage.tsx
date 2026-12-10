import { useState, useRef, useCallback, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { ArrowLeft, History, PanelRightClose, PanelRightOpen, Phone, Calendar, FileText, ImagePlus, Send, Download, Trash2, ChevronDown, ChevronLeft, ChevronRight, Edit2, Save, Pencil, Mic, Sparkles, X, ZoomIn, IdCard } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import PreviousStudiesSection from '@/components/PreviousStudiesSection';
import { useScheduleStore } from '@/store/useScheduleStore';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Input } from '@/components/ui/input';
import { calcularEdad, calcularEdadDetallada, formatEdad, cleanDniInput, normalizeDni } from '@/types/medical';
import AppLayout from '@/components/AppLayout';
import { useClinicStore } from '@/store/useClinicStore';
import { useAuth } from '@/contexts/AuthContext';
import { STATUS_LABELS, type StudyStatus, formatStudyType, isInactiveStatus, hasIncompleteData } from '@/types/medical';
import { verifyPlacement } from '@/lib/agendaCheck';
import TemplateSelector from '@/components/TemplateSelector';
import TemplateSuggestion from '@/components/TemplateSuggestion';
import ReportVersionsDialog from '@/components/ReportVersionsDialog';
import { suggestTemplates } from '@/data/studyTemplateMap';
import { fetchMyTemplates, type DoctorTemplate } from '@/lib/doctorTemplates';
import { EMPTY_SETTINGS, fetchMySettings, type DoctorSettings } from '@/lib/doctorSettings';
import { applyParagraphStyle } from '@/lib/reportStyle';
import { buildReportHtml, canAutoLoad, optionsForStudy } from '@/lib/templateResolve';
import StudyTypeSelector from '@/components/StudyTypeSelector';
import RichTextEditor from '@/components/RichTextEditor';
import DictationPanel from '@/components/DictationPanel';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import jsPDF from 'jspdf';
import QRCode from 'qrcode';
import clinicLogo from '@/assets/clinic-logo.png';
import nexoSymbol from '@/assets/nexo-symbol-dark.png';
import signatureMarceloSalinas from '@/assets/signatures/marcelosalinas29.png';
import signatureMarimar from '@/assets/signatures/marimarschreiber.png';
import { supabase } from '@/integrations/supabase/client';

const SIGNATURE_IMAGES: Record<string, string> = {
  'marcelosalinas29@gmail.com': signatureMarceloSalinas,
  'marimarschreiber@gmail.com': signatureMarimar,
};

const statusClass: Record<StudyStatus, string> = {
  'pending': 'status-badge-pending',
  'in-study': 'status-badge-in-study',
  'reported': 'status-badge-reported',
  'sent': 'status-badge-sent',
  'cancelled': 'bg-muted text-muted-foreground line-through',
  'no-show': 'bg-muted text-muted-foreground',
};

/** Convert HTML to plain text preserving paragraph breaks */
function htmlToPlainText(html: string): string {
  // Replace closing block tags with newlines before stripping
  let text = html
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/div>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/h[1-6]>/gi, '\n');
  // Strip remaining HTML tags
  const div = document.createElement('div');
  div.innerHTML = text;
  text = div.textContent || div.innerText || '';
  // Clean up multiple newlines but preserve paragraph spacing
  return text.replace(/\n{3,}/g, '\n\n').trim();
}

const AppointmentPage = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const appointment = useClinicStore((s) => s.appointments.find((a) => a.id === (id || '')));
  const fetchAppointmentDetail = useClinicStore((s) => s.fetchAppointmentDetail);
  const updateAppointmentStatus = useClinicStore((s) => s.updateAppointmentStatus);
  const updateAppointmentReport = useClinicStore((s) => s.updateAppointmentReport);
  const updateAppointmentStudyType = useClinicStore((s) => s.updateAppointmentStudyType);
  const updateAppointmentSchedule = useClinicStore((s) => s.updateAppointmentSchedule);
  const updatePatient = useClinicStore((s) => s.updatePatient);
  const addImagesToAppointment = useClinicStore((s) => s.addImagesToAppointment);
  const addStorageImagesToAppointment = useClinicStore((s) => s.addStorageImagesToAppointment);
  const removeImageFromAppointment = useClinicStore((s) => s.removeImageFromAppointment);
  const removeStorageImage = useClinicStore((s) => s.removeStorageImage);
  const getPatientAppointments = useClinicStore((s) => s.getPatientAppointments);
  const getAppointment = useClinicStore((s) => s.getAppointment);
  const { profile, isSecretary, isViewer, isAdmin, user } = useAuth();
  const isReadOnly = isSecretary || isViewer;
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Un informe ya realizado solo lo edita el médico que lo hizo (los informes viejos sin médico registrado quedan editables)
  const isOtherDoctorsReport = !!appointment?.reportedBy && !!user && appointment.reportedBy !== user.id;
  // Llave de administrador: puede corregir el informe de otro médico (el firmante original no cambia).
  const lockedByOther = isOtherDoctorsReport && !isAdmin;
  const [previousPanelOpen, setPreviousPanelOpen] = useState<boolean | null>(null);
  const [zoomedGallery, setZoomedGallery] = useState<{ images: string[]; index: number } | null>(null);
  const zoomedImage = zoomedGallery ? zoomedGallery.images[zoomedGallery.index] : null;
  const doctors = useScheduleStore((s) => s.doctors);
  const patients = useClinicStore((s) => s.patients);
  const [showTemplates, setShowTemplates] = useState(false);
  const [showStudySelector, setShowStudySelector] = useState(false);
  const isReportEmpty = (r: string) => !r || r === '<p></p>' || r.replace(/<[^>]*>/g, '').trim() === '';
  const [isEditing, setIsEditing] = useState(!appointment?.report || isReportEmpty(appointment?.report || ''));
  const [report, setReport] = useState(appointment?.report || '');
  const [reportLoadedFromDb, setReportLoadedFromDb] = useState(false);
  const [showDictation, setShowDictation] = useState(false);
  const [dictationAutoStart, setDictationAutoStart] = useState(false);
  const [detailLoading, setDetailLoading] = useState(true);
  const [editingPatient, setEditingPatient] = useState(false);
  const [patientForm, setPatientForm] = useState({
    name: '',
    dni: '',
    phone: '',
    obraSocial: '',
    fechaNacimiento: '',
  });

  useEffect(() => {
    if (!zoomedGallery) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomedGallery(null);
      if (e.key === 'ArrowRight') setZoomedGallery(g => g ? { ...g, index: (g.index + 1) % g.images.length } : g);
      if (e.key === 'ArrowLeft') setZoomedGallery(g => g ? { ...g, index: (g.index - 1 + g.images.length) % g.images.length } : g);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zoomedGallery]);

  useEffect(() => {
    if (appointment) {
      setPatientForm({
        name: appointment.patient.name,
        dni: appointment.patient.dni || '',
        phone: appointment.patient.phone,
        obraSocial: appointment.patient.obraSocial || '',
        fechaNacimiento: appointment.patient.fechaNacimiento || '',
      });
    }
  }, [appointment?.patient.id]);

  useEffect(() => {
    let cancelled = false;

    if (id) {
      setDetailLoading(true);
      setReportLoadedFromDb(false);
      fetchAppointmentDetail(id)
        .then(() => {
          // Registro de quién vio el estudio (no bloquea ni avisa si falla)
          if (user && !isViewer) {
            const patientId = useClinicStore.getState().appointments.find((a) => a.id === id)?.patientId ?? null;
            (supabase as any).from('audit_log').insert({ user_id: user.id, action: 'view', entity: 'appointments', entity_id: id, patient_id: patientId, details: {} })
              .then(({ error }: any) => { if (error) console.warn('audit view:', error.message); });
          }
        })
        .catch((error) => {
          console.error('Error loading appointment detail:', error);
        })
        .finally(() => {
          if (!cancelled) {
            setDetailLoading(false);
          }
        });
    } else {
      setDetailLoading(false);
    }

    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    if (appointment && !reportLoadedFromDb && appointment.report && !isReportEmpty(appointment.report)) {
      setReport(appointment.report);
      setReportLoadedFromDb(true);
      setIsEditing(false);
    }
  }, [appointment?.report, reportLoadedFromDb]);

  // Sugerencia de plantilla: una sola vez al abrir un estudio sin informe
  const [showSuggestion, setShowSuggestion] = useState(false);
  const [showVersions, setShowVersions] = useState(false);
  const suggestionAsked = useRef(false);
  const [ownTemplates, setOwnTemplates] = useState<DoctorTemplate[]>([]);
  const [mySettings, setMySettings] = useState<DoctorSettings>(EMPTY_SETTINGS);
  useEffect(() => {
    if (suggestionAsked.current || isReadOnly || detailLoading || !appointment) return;
    suggestionAsked.current = true;
    if (!(isReportEmpty(appointment.report || '') && isReportEmpty(report))) return;
    const hasBuiltIn = suggestTemplates(appointment.studyType).length > 0;
    if (isSecretary || isViewer) { if (hasBuiltIn) setShowSuggestion(true); return; }
    Promise.all([
      fetchMyTemplates().catch(() => [] as DoctorTemplate[]),
      fetchMySettings().catch(() => EMPTY_SETTINGS),
    ]).then(([mine, settings]) => {
      setOwnTemplates(mine);
      setMySettings(settings);
      const parts = appointment.studyType.split(' + ').map((x) => x.trim()).filter(Boolean);
      const anyTemplate = parts.some((p) => optionsForStudy(p, mine).length > 0);
      if (!anyTemplate) return;
      if (canAutoLoad(appointment.studyType, mine, settings)) {
        // Plantilla por defecto elegida por el médico: se carga sola, con aviso para cambiarla.
        applyTemplate(buildReportHtml(appointment.studyType, mine, settings));
        toast('Se cargó tu plantilla por defecto', { action: { label: 'Cambiar', onClick: () => setShowSuggestion(true) } });
      } else {
        setShowSuggestion(true);
      }
    });
  }, [detailLoading, appointment, isReadOnly]);

  // Estilo del médico (para el botón "Aplicar mi estilo" en informes ya escritos)
  useEffect(() => {
    if (isSecretary || isViewer) return;
    fetchMySettings().then(setMySettings).catch(() => {});
  }, [isSecretary, isViewer]);

  // Autoguardado: guarda el borrador 3 segundos después de dejar de escribir.
  // No cambia el estado del turno (eso sigue haciéndolo "Guardar Informe").
  const [autoSavedAt, setAutoSavedAt] = useState<Date | null>(null);
  useEffect(() => {
    if (!id || isReadOnly || isOtherDoctorsReport || !isEditing || detailLoading || !appointment) return;
    if (isReportEmpty(report) || report === appointment.report) return;
    const t = setTimeout(async () => {
      try {
        setReportLoadedFromDb(true); // evita que la respuesta pise lo que se siga escribiendo
        await updateAppointmentReport(id, report, user?.id);
        setAutoSavedAt(new Date());
      } catch (e) {
        console.error('Autosave failed:', e);
      }
    }, 3000);
    return () => clearTimeout(t);
  }, [report, id, isReadOnly, isEditing, detailLoading, appointment?.report]);

  const handleSaveReport = useCallback(async () => {
    if (!id) return;
    if (lockedByOther) return;
    if (isReportEmpty(report)) {
      console.warn('handleSaveReport: report is empty, skipping save');
      return;
    }
    // Store who reported (doctor's user_id)
    const reportedBy = !isReadOnly && user && !isOtherDoctorsReport ? user.id : undefined;
    await updateAppointmentReport(id, report, reportedBy);
    setReportLoadedFromDb(true);
    if (appointment?.status === 'pending' || appointment?.status === 'in-study') {
      await updateAppointmentStatus(id, 'reported');
    }
    toast.success('Informe guardado');
  }, [id, report, appointment?.status, isReadOnly, user, updateAppointmentReport, updateAppointmentStatus]);

  const handleSavePatient = async () => {
    if (!appointment) return;
    try {
      const dniChanged = patientForm.dni !== (appointment.patient.dni || '');
      const ownDni = dniChanged && !!appointment.patient.dniMaterno && !!patientForm.dni.trim()
        && window.confirm('Este paciente figura como recién nacido con el DNI de la madre.\n\n¿El DNI que cargaste es el DNI PROPIO del bebé?\n\nAceptar: se le saca la marca RN y queda con su DNI (conserva todo su historial).\nCancelar: sigue como RN.');
      await updatePatient(appointment.patient.id, {
        ...(ownDni ? { dniMaterno: false } : {}),
        name: patientForm.name.toUpperCase(),
        dni: patientForm.dni,
        phone: patientForm.phone,
        obraSocial: patientForm.obraSocial.toUpperCase(),
        fechaNacimiento: patientForm.fechaNacimiento || undefined,
      });
      setEditingPatient(false);
      toast.success('Datos del paciente actualizados');
    } catch {
      toast.error('Error al actualizar los datos');
    }
  };

  const handleStatusChange = async (status: StudyStatus) => {
    if (!id) return;
    // Reactivar un turno cancelado o ausente: el horario puede haber sido tomado mientras tanto
    if (appointment && isInactiveStatus(appointment.status) && !isInactiveStatus(status) && !appointment.esSobreturno) {
      const fit = await verifyPlacement({ id, date: appointment.date, time: appointment.time, studyType: appointment.studyType, doctorId: appointment.doctorId });
      if (!fit.ok) {
        toast.error(`No se puede reactivar el turno. ${fit.message}`);
        return;
      }
    }
    try {
      await updateAppointmentSchedule(id, { status });
      toast.success(`Estado actualizado a: ${STATUS_LABELS[status]}`);
    } catch (err: any) {
      toast.error(err?.message ? `No se pudo cambiar el estado: ${err.message}` : 'No se pudo cambiar el estado');
    }
  };

  const handleStudyTypeChange = async (studyType: string) => {
    if (!id) return;
    // Regla de 2 turnos: si el nuevo estudio es doble (Doppler...), el turno siguiente tiene que estar libre
    if (appointment && !appointment.esSobreturno && !isInactiveStatus(appointment.status)) {
      const fit = await verifyPlacement({ id, date: appointment.date, time: appointment.time, studyType, doctorId: appointment.doctorId });
      if (!fit.ok) {
        toast.error(`No se puede cambiar a ese estudio. ${fit.message}`);
        return;
      }
    }
    try {
      await updateAppointmentStudyType(id, studyType);
      toast.success('Tipo de estudio actualizado');
    } catch (err: any) {
      toast.error(err?.message ? `No se pudo cambiar el estudio: ${err.message}` : 'No se pudo cambiar el estudio');
    }
  };

  const compressImage = (file: File, maxWidth = 800, quality = 0.7): Promise<Blob> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('No se pudo leer el archivo de imagen (formato no soportado o archivo dañado).'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('No se pudo procesar la imagen (formato no soportado, por ejemplo HEIC de algunos celulares).'));
        img.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            const ratio = Math.min(maxWidth / img.width, 1);
            canvas.width = img.width * ratio;
            canvas.height = img.height * ratio;
            const ctx = canvas.getContext('2d');
            if (!ctx) { reject(new Error('No se pudo preparar la imagen para subir.')); return; }
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            canvas.toBlob((blob) => {
              if (!blob) { reject(new Error('No se pudo comprimir la imagen.')); return; }
              resolve(blob);
            }, 'image/jpeg', quality);
          } catch (e) {
            reject(e instanceof Error ? e : new Error('Error inesperado al procesar la imagen.'));
          }
        };
        img.src = reader.result as string;
      };
      reader.readAsDataURL(file);
    });
  };

  // Sin límite de cantidad. Se suben de a 3 en paralelo, se conserva el orden elegido,
  // y si alguna falla las demás igual se guardan (se avisa cuántas fallaron).
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0 || !id) return;
    const toastId = toast.loading(`Subiendo imágenes (0 de ${files.length})...`);
    const results: (string | null)[] = new Array(files.length).fill(null);
    const errors: string[] = [];
    let done = 0;
    let next = 0;

    const uploadOne = async (file: File): Promise<string> => {
      const compressed = await compressImage(file);
      const fileName = `${id}/${Date.now()}_${Math.random().toString(36).slice(2)}.jpg`;
      const { error: uploadError } = await supabase.storage
        .from('estudios_imagenes')
        .upload(fileName, compressed, { contentType: 'image/jpeg', upsert: false });
      if (uploadError) throw uploadError;
      // Bucket privado: URL firmada de larga duración (10 años)
      const { data: urlData, error: signError } = await supabase.storage
        .from('estudios_imagenes')
        .createSignedUrl(fileName, 60 * 60 * 24 * 365 * 10);
      if (signError || !urlData) throw signError || new Error('No se pudo generar el link de la imagen.');
      return urlData.signedUrl;
    };

    const worker = async () => {
      while (next < files.length) {
        const i = next++;
        try {
          results[i] = await uploadOne(files[i]);
        } catch (err: any) {
          console.error('Error uploading image:', files[i].name, err);
          errors.push(`${files[i].name}: ${err?.message || 'error desconocido'}`);
        }
        done++;
        toast.loading(`Subiendo imágenes (${done} de ${files.length})...`, { id: toastId });
      }
    };

    try {
      await Promise.all([worker(), worker(), worker()]);
      const urls = results.filter((u): u is string => !!u);
      if (urls.length > 0) await addStorageImagesToAppointment(id, urls);
      toast.dismiss(toastId);
      if (errors.length === 0) {
        toast.success(`${urls.length} imagen(es) cargada(s)`);
      } else {
        toast.error(`Se cargaron ${urls.length} de ${files.length}. No se pudieron cargar: ${errors.join('; ')}`);
      }
    } catch (err: any) {
      console.error('Error saving images:', err);
      toast.dismiss(toastId);
      toast.error(`Error al guardar las imágenes: ${err?.message || 'Error desconocido'}`);
    }
  };

  const applyTemplate = (content: string) => {
    setReport(content);
    setIsEditing(true);
  };

  const loadImage = (src: string): Promise<HTMLImageElement> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      // Only set crossOrigin for remote URLs, NOT for data URIs or blob URLs
      if (src && !src.startsWith('data:') && !src.startsWith('blob:')) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => resolve(img);
      img.onerror = (e) => {
        console.error('Image load error:', src.substring(0, 100), e);
        reject(new Error(`No se pudo cargar imagen: ${src.substring(0, 80)}`));
      };
      img.src = src;
    });
  };

  const buildPdfDoc = async (qrDataUrl?: string): Promise<jsPDF> => {
    if (!appointment) throw new Error('No appointment');
    const currentAppointment = getAppointment(id || '') || appointment;

    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 25; // 2.5 cm lateral margins
    const contentWidth = pageWidth - margin * 2;

    // The QR now appears ONLY on pages that contain study images (its
    // natural home), never on the report/signature pages. This frees up
    // vertical space there so the signature never gets pushed alone to a
    // near-empty extra page. If the report has NO images at all, the QR
    // falls back to the last report/signature page so the "scan to view
    // online" feature is never silently lost.
    const drawFooter = (withQr: boolean) => {
      const footerY = pageHeight - 18;

      if (withQr && qrDataUrl) {
        const qrSize = 18;
        const captionGap = 5; // space reserved for caption between QR and line
        const qrX = pageWidth - margin - qrSize;
        const qrY = footerY - 3 - captionGap - qrSize;
        try {
          doc.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);
          doc.setFontSize(6);
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(100, 100, 100);
          doc.text('Escaneá para ver online', qrX + qrSize / 2, footerY - 4.5, { align: 'center' });
        } catch {
          // ignore QR rendering errors
        }
      }

      doc.setDrawColor(37, 99, 135);
      doc.setLineWidth(0.3);
      doc.line(margin, footerY - 3, pageWidth - margin, footerY - 3);
      doc.setFontSize(8);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(37, 99, 135);
      doc.text('Rivadavia 465, reconquista Santa Fe', pageWidth / 2, footerY, { align: 'center' });
      doc.text('Tel.: 3482437948- WhatsApp: 3482244516', pageWidth / 2, footerY + 3.5, { align: 'center' });
      doc.text('www.dmrimagenes.com.ar', pageWidth / 2, footerY + 7, { align: 'center' });
      doc.setTextColor(0, 0, 0);
    };

    // Report/signature pages reserve only room for the plain text footer
    // (no QR there anymore), so much more content fits before a page break.
    // Report/signature pages: the space for the signature block is reserved
    // on EVERY page from the start — exactly like the QR used to be, always
    // in the same guaranteed spot. This removes the old "does the whole
    // signature block fit on this page?" guesswork entirely: since text
    // never uses more than this reduced limit in the first place, whichever
    // page the report text naturally ends on will always have this room
    // already set aside for the signature, with margin to spare.
    const footerTextZoneHeight = 18;
    // Keep the signature reservation conservative, but recover a small
    // amount of usable report space without changing the pagination model.
    const reservedSignatureHeight = 20 + 2 + 12 + 2 * 4 + 4 - 9;
    const signatureTopGap = 2;
    const footerSafeLimit = pageHeight - footerTextZoneHeight - 10;
    const bottomLimit = footerSafeLimit - signatureTopGap - reservedSignatureHeight;

    // ====== HEADER (logo + subtitle) ======
    try {
      const logoImg = await loadImage(clinicLogo);
      const logoHeight = 28;
      const logoWidth = (logoImg.width / logoImg.height) * logoHeight;
      doc.addImage(clinicLogo, 'PNG', (pageWidth - logoWidth) / 2, 6, logoWidth, logoHeight);
    } catch {
      // Fallback text if logo fails to load
      doc.setFontSize(20);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(37, 99, 135);
      doc.text('DIAGNOSTICO', pageWidth / 2, 18, { align: 'center' });
      doc.setFontSize(16);
      doc.text('MEDICO RECONQUISTA', pageWidth / 2, 26, { align: 'center' });
    }
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(37, 99, 135);
    doc.text('S E R V I C I O   D E   E C O G R A F I A   Y   D O P P L E R', pageWidth / 2, 36, { align: 'center' });
    doc.setTextColor(0, 0, 0);

    doc.setDrawColor(37, 99, 135);
    doc.setLineWidth(0.5);
    doc.line(margin, 39, pageWidth - margin, 39);

    // ====== PATIENT INFO ======
    let y = 47;
    const fontSize = 11;
    doc.setFontSize(fontSize);
    const valueX = margin + 30; // Fixed X position for all values

    const drawLabel = (label: string, x: number, yPos: number) => {
      doc.setFont('helvetica', 'bold');
      doc.text(label, x, yPos);
      const w = doc.getTextWidth(label);
      doc.setLineWidth(0.3);
      doc.setDrawColor(0, 0, 0);
      doc.line(x, yPos + 1, x + w, yPos + 1);
    };

    const drawValue = (value: string, x: number, yPos: number) => {
      doc.setFont('helvetica', 'bold');
      doc.text(value.toUpperCase(), x, yPos);
    };

    drawLabel('PACIENTE:', margin, y);
    drawValue(appointment.patient.name, valueX, y);

    y += 7;
    drawLabel('FECHA:', margin, y);
    // Parse date parts to avoid timezone offset (new Date('YYYY-MM-DD') is UTC, shifts day in AR)
    const [yy, mm, dd] = appointment.date.split('-').map(Number);
    const dateStr = format(new Date(yy, mm - 1, dd), "d 'de' MMMM yyyy", { locale: es });
    drawValue(dateStr, valueX, y);

    y += 7;
    drawLabel('EDAD:', margin, y);
    const ageText = (formatEdad(appointment.patient.fechaNacimiento, appointment.patient.age) || `${appointment.patient.age} AÑOS`).toUpperCase();
    drawValue(ageText, valueX, y);
    if (appointment.patient.dni) {
      const dniLabelX = valueX + doc.getTextWidth(ageText + '   ') + 10;
      drawLabel('DNI:', dniLabelX, y);
      drawValue(appointment.patient.dni, dniLabelX + 16, y);
    }

    y += 7;
    drawLabel('ESTUDIO:', margin, y);
    const studyText = formatStudyType(currentAppointment.studyType || appointment.studyType);
    const studyLines = doc.splitTextToSize(studyText, contentWidth - (valueX - margin));
    doc.setFont('helvetica', 'bold');
    doc.text(studyLines, valueX, y);
    y += studyLines.length * 5;

    y += 3;
    doc.setDrawColor(37, 99, 135);
    doc.setLineWidth(0.3);
    doc.line(margin, y, pageWidth - margin, y);

    // ====== REPORT BODY with rich formatting ======
    y += 8;

    interface TextSegment { text: string; bold: boolean; italic: boolean; underline: boolean; }
    interface PdfParagraph { segments: TextSegment[]; lineHeight: number; align: 'left' | 'center' | 'right' | 'justify'; }

    const parseHtmlToPdfParagraphs = (html: string): PdfParagraph[] => {
      const container = document.createElement('div');
      container.innerHTML = html;
      const paragraphs: PdfParagraph[] = [];

      const extractSegments = (node: Node, style: { bold: boolean; italic: boolean; underline: boolean }): TextSegment[] => {
        if (node.nodeType === Node.TEXT_NODE) {
          const text = node.textContent || '';
          if (!text) return [];
          return [{ text, ...style }];
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return [];
        const el = node as HTMLElement;
        const tag = el.tagName.toLowerCase();
        if (tag === 'br') return [{ text: '\n', ...style }];
        const newStyle = { ...style };
        if (tag === 'strong' || tag === 'b') newStyle.bold = true;
        if (tag === 'em' || tag === 'i') newStyle.italic = true;
        if (tag === 'u') newStyle.underline = true;
        if (el.style.fontWeight === 'bold' || parseInt(el.style.fontWeight) >= 700) newStyle.bold = true;
        if (el.style.fontStyle === 'italic') newStyle.italic = true;
        if (el.style.textDecoration?.includes('underline')) newStyle.underline = true;
        const segs: TextSegment[] = [];
        for (const child of Array.from(el.childNodes)) {
          segs.push(...extractSegments(child, newStyle));
        }
        return segs;
      };

      const processBlock = (el: HTMLElement) => {
        const lh = parseFloat(el.style.lineHeight) || 1.6;
        const align = (['center', 'right', 'justify'].includes(el.style.textAlign) ? el.style.textAlign : 'left') as 'left' | 'center' | 'right' | 'justify';
        const rawSegments = extractSegments(el, { bold: false, italic: false, underline: false });
        const subParas: TextSegment[][] = [[]];
        for (const seg of rawSegments) {
          if (seg.text.includes('\n')) {
            const parts = seg.text.split('\n');
            for (let i = 0; i < parts.length; i++) {
              if (i > 0) subParas.push([]);
              if (parts[i]) subParas[subParas.length - 1].push({ ...seg, text: parts[i] });
            }
          } else {
            subParas[subParas.length - 1].push(seg);
          }
        }
        for (const sub of subParas) {
          paragraphs.push({ segments: sub, lineHeight: lh, align });
        }
      };

      for (const child of Array.from(container.childNodes)) {
        if (child.nodeType === Node.ELEMENT_NODE) {
          const el = child as HTMLElement;
          const tag = el.tagName.toLowerCase();
          if (tag === 'ul' || tag === 'ol') {
            el.querySelectorAll('li').forEach((li, idx) => {
              const bullet = tag === 'ol' ? `${idx + 1}. ` : '• ';
              const segs = extractSegments(li, { bold: false, italic: false, underline: false });
              segs.unshift({ text: bullet, bold: false, italic: false, underline: false });
              paragraphs.push({ segments: segs, lineHeight: parseFloat((li as HTMLElement).style.lineHeight) || 1.6, align: 'left' });
            });
          } else {
            processBlock(el);
          }
        } else if (child.nodeType === Node.TEXT_NODE) {
          const txt = child.textContent?.trim();
          if (txt) paragraphs.push({ segments: [{ text: txt, bold: false, italic: false, underline: false }], lineHeight: 1.6, align: 'left' });
        }
      }
      return paragraphs;
    };

    // fontSize defaults to 10 — the ORIGINAL size, unchanged. It only ever
    // becomes 9 in the one specific case (decided further below, before this
    // is called) where a report's text overflows a single page by just a
    // small amount: rather than leave 1-4 orphaned lines on a near-empty
    // second page, we shrink text+spacing together (proportionally, so the
    // visual rhythm stays consistent) just enough to fit everything on one
    // page — still a fully professional, legible size for another reader.
    // If a report already fits at 10 (the overwhelming majority), or if it
    // overflows by a lot, this function's output is 100% identical to
    // before this change: same fontSize 10, same baseLine 5, same spacing.
    const renderPdfParagraphs = (paras: PdfParagraph[], fontSize: number = 10) => {
      const scale = fontSize / 10;
      const baseLine = 5 * scale;
      // Paragraph spacing in mm — equivalent to ~1.2em at 10pt font for
      // real multi-line prose. Short single-line "Órgano: hallazgo" entries
      // (very common in these reports) get a tighter gap — this is what a
      // professionally typeset report looks like, and it reclaims a large
      // amount of otherwise-wasted vertical space on long, list-like reports,
      // which is what was pushing the signature onto its own near-empty page.
      const paragraphSpacingLong = 4.2 * scale;
      const paragraphSpacingShort = 1.5 * scale;
      for (let pi = 0; pi < paras.length; pi++) {
        const para = paras[pi];
        if (para.segments.length === 0) {
          y += baseLine * (para.lineHeight / 1.6) * 0.6;
          continue;
        }
        const lineSpacing = baseLine * (para.lineHeight / 1.6);
        const fullText = para.segments.map(s => s.text).join('');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(fontSize);
        const wrappedLines = doc.splitTextToSize(fullText, contentWidth);
        let globalCharIdx = 0;

        // Un título (una línea corta, toda en negrita) no puede quedar solo al final de una hoja:
        // si no entran además al menos 2 renglones del texto que sigue, pasa a la hoja siguiente.
        const isHeading = wrappedLines.length === 1 && fullText.length < 90 && para.segments.every(sg => sg.bold || !sg.text.trim());
        if (isHeading && pi < paras.length - 1) {
          if (y + lineSpacing * 3 + paragraphSpacingShort > bottomLimit) { drawFooter(false); doc.addPage(); y = 20; }
        }

        for (let li = 0; li < wrappedLines.length; li++) {
          const wLine = wrappedLines[li];
          // Control de renglón suelto: nunca queda un solo renglón de un párrafo solo en la hoja siguiente
          // (así la firma siempre acompaña a por lo menos 2 renglones de texto).
          if (li === wrappedLines.length - 2 && wrappedLines.length >= 4 && y + lineSpacing > bottomLimit) { drawFooter(false); doc.addPage(); y = 20; }
          if (y > bottomLimit) { drawFooter(false); doc.addPage(); y = 20; }

          // Calculate actual line width for alignment
          let calcWidth = 0;
          let tci = globalCharIdx, tsi = 0, tso = 0, tt = 0;
          for (let i = 0; i < para.segments.length; i++) {
            if (tt + para.segments[i].text.length > tci) { tsi = i; tso = tci - tt; break; }
            tt += para.segments[i].text.length;
          }
          let tlp = 0;
          while (tlp < wLine.length) {
            const seg = para.segments[tsi];
            if (!seg) break;
            const rl = Math.min(seg.text.length - tso, wLine.length - tlp);
            const rt = wLine.substring(tlp, tlp + rl);
            const fs = seg.bold && seg.italic ? 'bolditalic' : seg.bold ? 'bold' : seg.italic ? 'italic' : 'normal';
            doc.setFont('helvetica', fs);
            calcWidth += doc.getTextWidth(rt);
            tlp += rl; tso += rl;
            if (tso >= seg.text.length) { tsi++; tso = 0; }
          }

          const isJustified = para.align === 'justify' && li < wrappedLines.length - 1 && wLine.includes(' ');
          const gaps = isJustified ? (wLine.match(/ /g) || []).length : 0;
          const extraPerGap = isJustified && gaps > 0 ? Math.max(0, (contentWidth - calcWidth) / gaps) : 0;

          let xStart = margin;
          if (para.align === 'center') xStart = margin + (contentWidth - calcWidth) / 2;
          else if (para.align === 'right') xStart = margin + contentWidth - calcWidth;

          // Find starting segment
          let segIdx = 0, segOff = 0;
          tt = 0;
          for (let i = 0; i < para.segments.length; i++) {
            if (tt + para.segments[i].text.length > globalCharIdx) { segIdx = i; segOff = globalCharIdx - tt; break; }
            tt += para.segments[i].text.length;
          }

          let xPos = xStart, linePos = 0;
          while (linePos < wLine.length) {
            const seg = para.segments[segIdx];
            if (!seg) break;
            const runLen = Math.min(seg.text.length - segOff, wLine.length - linePos);
            const runText = wLine.substring(linePos, linePos + runLen);
            const fontStyle = seg.bold && seg.italic ? 'bolditalic' : seg.bold ? 'bold' : seg.italic ? 'italic' : 'normal';
            doc.setFont('helvetica', fontStyle);
            let tw: number;
            if (extraPerGap > 0) {
              // Justificado: se reparte el espacio sobrante entre las palabras.
              const startX = xPos;
              const spaceW = doc.getTextWidth(' ');
              for (const tok of runText.split(/( )/)) {
                if (tok === '') continue;
                if (tok === ' ') { xPos += spaceW + extraPerGap; continue; }
                doc.text(tok, xPos, y);
                xPos += doc.getTextWidth(tok);
              }
              tw = xPos - startX;
              xPos = startX;
            } else {
              doc.text(runText, xPos, y);
              tw = doc.getTextWidth(runText);
            }
            if (seg.underline) {
              doc.setLineWidth(0.3);
              doc.setDrawColor(0, 0, 0);
              doc.line(xPos, y + 1, xPos + tw, y + 1);
            }
            xPos += tw;
            linePos += runLen; segOff += runLen; globalCharIdx += runLen;
            if (segOff >= seg.text.length) { segIdx++; segOff = 0; }
          }
          y += lineSpacing;
        }
        // Add inter-paragraph spacing only between paragraphs.
        // Never add trailing spacing after the final report paragraph:
        // that extra spacing can falsely cross bottomLimit and push the
        // signature onto an otherwise empty page.
        if (para !== paras[paras.length - 1]) {
          y += wrappedLines.length <= 1 ? paragraphSpacingShort : paragraphSpacingLong;
          if (y > bottomLimit) { drawFooter(false); doc.addPage(); y = 20; }
        }
      }
    };

    const pdfParagraphs = parseHtmlToPdfParagraphs(report || '<p>Sin informe</p>');

    // ====== Measure BEFORE drawing anything, to decide font size ======
    // This never changes what a report looks like unless it would otherwise
    // overflow onto a second page by only a small amount (a handful of
    // orphaned lines). We measure the report at the normal size first,
    // without drawing a single character — if it already fits, nothing
    // below this block has any effect and rendering proceeds exactly as
    // it always has.
    const measureParasHeight = (paras: PdfParagraph[], measureFontSize: number): number => {
      const scale = measureFontSize / 10;
      const mBaseLine = 5 * scale;
      const mSpacingLong = 4.2 * scale;
      const mSpacingShort = 1.5 * scale;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(measureFontSize);
      let h = 0;
      for (const para of paras) {
        if (para.segments.length === 0) {
          h += mBaseLine * (para.lineHeight / 1.6) * 0.6;
          continue;
        }
        const lineSpacing = mBaseLine * (para.lineHeight / 1.6);
        const fullText = para.segments.map(s => s.text).join('');
        const wrappedLines = doc.splitTextToSize(fullText, contentWidth);
        h += wrappedLines.length * lineSpacing;
        h += wrappedLines.length <= 1 ? mSpacingShort : mSpacingLong;
      }
      return h;
    };

    const firstPageCapacity = bottomLimit - y;
    const normalHeight = measureParasHeight(pdfParagraphs, 10);
    const overflow = normalHeight - firstPageCapacity;
    // Small overflow (roughly up to 4-5 short lines' worth) is exactly the
    // "orphaned paragraph on an almost-empty page 2" case — worth a modest,
    // still fully professional and legible compact size to avoid it. A
    // bigger overflow is a genuinely long report: leave it at full normal
    // size and let it use a second page generously, which looks intentional
    // rather than compressed.
    let bodyFontSize = 10;
    if (overflow > 0 && overflow <= 20) {
      const compactHeight = measureParasHeight(pdfParagraphs, 9);
      if (compactHeight <= firstPageCapacity) {
        bodyFontSize = 9;
      }
    }
    // Reset back to normal drawing state before actually rendering.
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);

    renderPdfParagraphs(pdfParagraphs, bodyFontSize);

    // ====== SIGNATURE - right-aligned, below report ======
    y += signatureTopGap;

    const signBlockWidth = 70;
    const signX = pageWidth - margin - signBlockWidth;

    // Determine which profile/email to use for signature
    // Siempre firma el médico que realizó el informe (reported_by), sea quien sea el que genere el PDF
    let pdfProfile = profile;
    let pdfEmail = user?.email || '';

    if (currentAppointment.reportedBy && currentAppointment.reportedBy !== user?.id) {
      // Fetch the doctor's profile (which now includes email)
      const { data: doctorProfile } = await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', currentAppointment.reportedBy)
        .single();
      if (doctorProfile) {
        pdfProfile = doctorProfile as any;
        pdfEmail = (doctorProfile as any).email || '';
      }
    }

    const signatureImgSrc = SIGNATURE_IMAGES[pdfEmail];

    // Precompute signature image dimensions to know full block height,
    // so we can move the whole block to the next page if it doesn't fit
    // above the fixed footer.
    let sigW = 0;
    let sigH = 0;
    if (signatureImgSrc) {
      try {
        const sigImg = await loadImage(signatureImgSrc);
        const sigRatio = sigImg.naturalWidth / sigImg.naturalHeight;
        sigW = 40;
        sigH = sigW / sigRatio;
        // Slightly more compact than before (was 25mm) — still perfectly
        // legible, and frees a bit more room for the signature block to
        // fit on the same page as the report text.
        if (sigH > 20) { sigH = 20; sigW = sigH * sigRatio; }
      } catch { sigW = 0; sigH = 0; }
    }

    const specialtyLinesPre = (pdfProfile?.specialty || 'Médico especialista en\nDiagnóstico por Imágenes').split('\n');
    // Total signature block height: image + 2 gap + line + 12 (to specialty start)
    // + n*4 specialty + 4 license padding.
    const signatureBlockHeight = sigH + (sigH > 0 ? 2 : 0) + 12 + specialtyLinesPre.length * 4 + 4;

    if (y + signatureBlockHeight > footerSafeLimit) {
      drawFooter(false);
      doc.addPage();
      y = 20;
    }

    if (signatureImgSrc && sigH > 0) {
      doc.addImage(signatureImgSrc, 'PNG', signX + (signBlockWidth - sigW) / 2, y, sigW, sigH);
      y += sigH + 2;
    }

    doc.setDrawColor(37, 99, 135);
    doc.setLineWidth(0.4);
    doc.line(signX, y, signX + signBlockWidth, y);

    const sigText = pdfProfile?.signature_text || pdfProfile?.full_name || 'Dr. Salinas A. Marcelo';
    doc.setFontSize(11);
    doc.setFont('times', 'bolditalic');
    doc.text(sigText, signX + signBlockWidth / 2, y + 6, { align: 'center' });

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    const specialtyLines = (pdfProfile?.specialty || 'Médico especialista en\nDiagnóstico por Imágenes').split('\n');
    specialtyLines.forEach((line, idx) => {
      doc.text(line, signX + signBlockWidth / 2, y + 12 + idx * 4, { align: 'center' });
    });

    doc.setFontSize(7);
    const licenseY = y + 12 + specialtyLines.length * 4;
    doc.text(pdfProfile?.license_numbers || 'MN 134217  MP 7298  Fº54  Lº4to', signX + signBlockWidth / 2, licenseY + 2, { align: 'center' });

    // Compute images list BEFORE the footer call below, so we know whether
    // this report/signature page is the last page of the whole document
    // (no images) — in that case, fall back to showing the QR here so the
    // "scan to view online" feature is never lost.
    const currentApp = getAppointment(id || '');
    const allImages = [
      ...(currentApp?.imageUrls || []),
      ...(currentApp?.images || []),
    ];
    drawFooter(allImages.length === 0);

    // ====== IMAGES (hybrid: Storage URLs + legacy base64) ======
    if (allImages.length > 0) {
      const maxImgW = (contentWidth - 8) / 2;
      const maxImgH = 80;
      let imgIndex = 0;

      while (imgIndex < allImages.length) {
        doc.addPage();
        let iy = 20;
        doc.setFontSize(12);
        doc.setFont('helvetica', 'bold');
        doc.text('Imágenes del Estudio', margin, iy);
        iy += 10;

        let countOnPage = 0;
        const imagesPerPage = 6;

        while (imgIndex < allImages.length && countOnPage < imagesPerPage) {
          const col = countOnPage % 2;

          try {
            const imgSrc = allImages[imgIndex];
            const imgEl = await loadImage(imgSrc);
            const imgRatio = imgEl.naturalWidth / imgEl.naturalHeight;

            let drawW = maxImgW;
            let drawH = drawW / imgRatio;
            if (drawH > maxImgH) {
              drawH = maxImgH;
              drawW = drawH * imgRatio;
            }

            const x = margin + col * (maxImgW + 8) + (maxImgW - drawW) / 2;
            doc.addImage(imgSrc, 'JPEG', x, iy, drawW, drawH);

            imgIndex++;
            countOnPage++;
            if (col === 1 || imgIndex >= allImages.length || countOnPage >= imagesPerPage) {
              iy += maxImgH + 5;
            }
          } catch {
            imgIndex++;
            countOnPage++;
          }
        }

        // El QR va solo en la última hoja del documento
        drawFooter(imgIndex >= allImages.length);
      }
    }

    return doc;
  };

  // Builds PDF with embedded QR, uploads it to Storage under a deterministic
  // path, and returns both the doc and the (signed, long-lived) URL.
  const buildAndPublishPdf = async (): Promise<{ doc: jsPDF; publicUrl: string }> => {
    if (!appointment) throw new Error('No appointment');
    // Deterministic, permanent path per appointment (overwritten on each save)
    const storagePath = `informe_${appointment.id}.pdf`;

    // Bucket privado: una URL firmada solo se puede generar para un objeto
    // que YA existe en Storage. Como el QR necesita conocer la URL final
    // ANTES de que el PDF (que lo contiene) esté armado, primero "reservamos"
    // el archivo con un placeholder mínimo en ese mismo path, generamos la
    // URL firmada sobre él, y recién después subimos el PDF real, pisando
    // el placeholder. El resultado final es idéntico al de antes, solo
    // cambia el orden interno de los pasos.
    const { error: placeholderError } = await supabase.storage
      .from('reports')
      .upload(storagePath, new Blob(['placeholder'], { type: 'application/pdf' }), {
        contentType: 'application/pdf',
        upsert: true,
      });
    if (placeholderError) throw placeholderError;

    const { data: urlData, error: signError } = await supabase.storage
      .from('reports')
      .createSignedUrl(storagePath, 60 * 60 * 24 * 365 * 10);
    if (signError || !urlData) throw signError || new Error('No se pudo generar el link del informe.');
    const publicUrl = urlData.signedUrl;

    // Generate QR pointing to the signed URL
    const qrDataUrl = await QRCode.toDataURL(publicUrl, {
      margin: 1,
      width: 400,
      errorCorrectionLevel: 'M',
      color: { dark: '#196B8A', light: '#FFFFFF' },
    });

    const doc = await buildPdfDoc(qrDataUrl);
    const pdfBlob = doc.output('blob');

    const { error: uploadError } = await supabase.storage
      .from('reports')
      .upload(storagePath, pdfBlob, { contentType: 'application/pdf', upsert: true });
    if (uploadError) throw uploadError;

    return { doc, publicUrl };
  };

  // ====== CONSTANCIA DE ASISTENCIA (A5) ======
  // Documento corto e independiente del informe: no lleva detalle del
  // estudio ni depende de que el informe ya esté escrito. Disponible
  // siempre, sea cual sea el estado del turno (pendiente, en estudio,
  // informado), porque el paciente puede necesitarla aunque el estudio
  // se haya pospuesto.
  const buildConstanciaDoc = async (): Promise<jsPDF> => {
    if (!appointment) throw new Error('No appointment');
    const currentAppointment = getAppointment(id || '') || appointment;

    const doc = new jsPDF({ unit: 'mm', format: 'a5' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 16;
    const contentWidth = pageWidth - margin * 2;

    // Encabezado: logo DMR a la izquierda, símbolo Nexo Imagen a la derecha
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

    // Cuerpo (texto justificado)
    const [ay, am, ad] = currentAppointment.date.split('-').map(Number);
    const fechaLarga = format(new Date(ay, am - 1, ad), "d 'de' MMMM 'de' yyyy", { locale: es });
    const dniTxt = currentAppointment.patient.dni ? `, DNI ${currentAppointment.patient.dni},` : ',';
    const bodyText =
      `Se deja constancia de que ${currentAppointment.patient.name.toUpperCase()}${dniTxt} ` +
      `concurrió en el día de la fecha, ${fechaLarga}, a las ${currentAppointment.time} hs, ` +
      `a realizarse un estudio de control en este consultorio.\n\n` +
      `Se extiende la presente a solicitud del paciente, para los fines que estime corresponder.`;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(28, 42, 63);
    doc.text(bodyText, margin, 66, { align: 'justify', maxWidth: contentWidth, lineHeightFactor: 1.55 } as any);

    // Firma: siempre la del médico que atiende (si el turno ya tiene un
    // informe de otro médico, firma ese; si no, firma el usuario logueado)
    let pdfProfile = profile;
    let pdfEmail = user?.email || '';
    if (currentAppointment.reportedBy && currentAppointment.reportedBy !== user?.id) {
      const { data: doctorProfile } = await supabase
        .from('profiles').select('*').eq('user_id', currentAppointment.reportedBy).single();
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

    // Sello: placeholder hasta que exista carga de sello propio por médico
    const stampR = 10.5;
    const stampCx = margin + stampR;
    const stampCy = pageHeight - 44 + 5;
    doc.setDrawColor(159, 179, 207);
    doc.setLineDashPattern([1, 1], 0);
    doc.circle(stampCx, stampCy, stampR, 'S');
    doc.setLineDashPattern([], 0);
    doc.setFontSize(6);
    doc.setTextColor(159, 179, 207);
    doc.text('SELLO', stampCx, stampCy - 1, { align: 'center' });
    doc.text('Y FIRMA', stampCx, stampCy + 3, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(134, 148, 168);
    doc.text('Reconquista, Santa Fe · Tel. 3482437948 · WhatsApp 3482244516', pageWidth / 2, pageHeight - 9, { align: 'center' });

    return doc;
  };

  const generateConstanciaPDF = async () => {
    if (!appointment) return;
    try {
      const doc = await buildConstanciaDoc();
      doc.save(`Constancia_${appointment.patient.name.replace(/\s/g, '_')}_${appointment.date}.pdf`);
      toast.success('Constancia generada');
    } catch (err: any) {
      console.error('Error al generar constancia:', err?.message || err, err?.stack || '');
      toast.error(`Error al crear la constancia: ${err?.message || 'Error desconocido'}`);
    }
  };

  const sendConstanciaWhatsApp = async () => {
    if (!appointment) return;
    if (!appointment.patient.phone) {
      toast.error('Falta el teléfono del paciente. Completalo antes de enviar la constancia.');
      return;
    }

    const waWindow = window.open('about:blank', '_blank');
    toast.info('Generando constancia...');

    try {
      const doc = await buildConstanciaDoc();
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

      let phone = appointment.patient.phone.replace(/[\s\-\(\)\.\+]/g, '');
      if (phone.startsWith('549')) {
        // ya correcto
      } else if (phone.startsWith('54')) {
        phone = '549' + phone.substring(2);
      } else {
        if (phone.startsWith('0')) phone = phone.substring(1);
        phone = phone.replace(/^(\d{2,4})15(\d{6,})$/, '$1$2');
        phone = '549' + phone;
      }
      phone = phone.replace(/\D/g, '');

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
      toast.success('WhatsApp abierto con la constancia');
    } catch (err: any) {
      console.error('Error al enviar constancia:', err?.message || err, err?.stack || '');
      if (waWindow && !waWindow.closed) waWindow.close();
      toast.error(`Error al generar o enviar la constancia: ${err?.message || 'Error desconocido'}`);
    }
  };

  const generatePDF = async () => {
    if (!appointment) return;
    try {
      await handleSaveReport();
      const { doc } = await buildAndPublishPdf();
      doc.save(`Informe_${appointment.patient.name.replace(/\s/g, '_')}_${appointment.date}.pdf`);
      toast.success('PDF generado exitosamente');
    } catch (err: any) {
      console.error('Error al generar PDF:', err?.message || err, err?.stack || '');
      toast.error(`Error al crear el PDF: ${err?.message || 'Error desconocido'}`);
    }
  };

  const sendWhatsApp = async () => {
    if (!appointment || !id) return;

    // La fecha de nacimiento es obligatoria antes de enviar el informe
    if (!appointment.patient.fechaNacimiento) {
      toast.error('Falta la fecha de nacimiento del paciente. Completala antes de enviar el informe.');
      if (!isReadOnly) setEditingPatient(true);
      return;
    }

    // Open WhatsApp window IMMEDIATELY (synchronous) to avoid popup blocker
    const waWindow = window.open('about:blank', '_blank');

    await handleSaveReport();
    toast.info('Generando PDF...');

    try {
      const { publicUrl } = await buildAndPublishPdf();

      // Normalize Argentine phone: +54 9 [area][number]
      let phone = appointment.patient.phone.replace(/[\s\-\(\)\.\+]/g, '');
      if (phone.startsWith('549')) {
        // Already correct: 549XXXXXXXXXX
      } else if (phone.startsWith('54')) {
        phone = '549' + phone.substring(2);
      } else {
        // Local: remove leading 0, then remove 15 after area code
        if (phone.startsWith('0')) phone = phone.substring(1);
        phone = phone.replace(/^(\d{2,4})15(\d{6,})$/, '$1$2');
        phone = '549' + phone;
      }
      phone = phone.replace(/\D/g, '');

      const [wy, wm, wd] = appointment.date.split('-').map(Number);
      const whatsappDate = format(new Date(wy, wm - 1, wd), "d/MM/yyyy");
      const message = encodeURIComponent(
        `*ECOGRAFÍA Y DOPPLER*\n*Diagnóstico Médico Reconquista*\n\nPaciente: ${appointment.patient.name}\nEstudio: ${formatStudyType(appointment.studyType)}\nFecha: ${whatsappDate}\n\n📄 *Descargá tu informe PDF aquí:*\n${publicUrl}`
      );

      const waUrl = `https://wa.me/${phone}?text=${message}`;

      // Navigate the pre-opened window to WhatsApp URL
      if (waWindow && !waWindow.closed) {
        waWindow.location.href = waUrl;
      } else {
        // Fallback: navigate current tab if popup was still blocked
        window.location.href = waUrl;
      }

      await updateAppointmentStatus(id, 'sent');
      toast.success('WhatsApp abierto con enlace al PDF');
    } catch (err: any) {
      console.error('Error al enviar WhatsApp:', err?.message || err, err?.stack || '');
      if (waWindow && !waWindow.closed) {
        waWindow.close();
      }
      toast.error(`Error al generar o enviar PDF: ${err?.message || 'Error desconocido'}`);
    }
  };

  if (detailLoading) {
    return (
      <AppLayout title="Cargando...">
        <div className="p-8 text-center text-muted-foreground">
          <p>Cargando cita...</p>
        </div>
      </AppLayout>
    );
  }

  if (!appointment) {
    return (
      <AppLayout title="No encontrado">
        <div className="p-8 text-center text-muted-foreground">
          <p>Cita no encontrada</p>
          <Button variant="outline" onClick={() => navigate('/')} className="mt-4">
            Volver a citas
          </Button>
        </div>
      </AppLayout>
    );
  }

  const currentAppointment = getAppointment(id || '') || appointment;

  return (
    <AppLayout title={appointment.patient.name}>
      <div className="appointment-workspace p-4 lg:p-6 max-w-[1600px] mx-auto space-y-4">
        {/* Volver a donde estabas (el mismo día de la agenda, la búsqueda o el historial) */}
        <Button
          variant="ghost" size="sm" className="-mb-2 -ml-2 text-muted-foreground"
          onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/'))}
        >
          <ArrowLeft className="w-4 h-4 mr-1" /> Volver
        </Button>
        {/* Action Buttons */}
        <div className="sticky top-14 lg:top-3 z-20 bg-card/95 backdrop-blur-sm rounded-2xl border border-border p-3 flex flex-wrap gap-2">
          <Button onClick={generatePDF} className="flex-1 min-w-0 text-xs sm:text-sm btn-action-primary" size="lg">
            <Download className="w-4 h-4 mr-2" />
            Informe PDF
          </Button>
          <Button onClick={sendWhatsApp} className="flex-1 min-w-0 text-xs sm:text-sm btn-whatsapp" size="lg">
            <Send className="w-4 h-4 mr-2" />
            Enviar WhatsApp
          </Button>
        </div>
        <div className="report-workspace-grid" data-panel-open={previousPanelOpen === null ? 'auto' : String(previousPanelOpen)}>
        <div className="min-w-0 space-y-5">
        {/* Patient Info Card */}
        <div className="bg-card text-card-foreground rounded-2xl border border-border p-4 sm:p-5 shadow-card space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex basis-full sm:basis-auto sm:flex-1 min-w-0 items-center gap-3">
              <Avatar className="h-12 w-12 shrink-0"><AvatarFallback className="bg-action-primary/10 text-action-primary font-semibold">{appointment.patient.name.split(' ').filter(Boolean).map(word => word[0]).slice(0, 2).join('')}</AvatarFallback></Avatar>
              {editingPatient ? (
                <Input
                  value={patientForm.name}
                  onChange={(e) => setPatientForm(f => ({ ...f, name: e.target.value.toUpperCase() }))}
                  className="uppercase font-semibold text-lg h-10 min-w-0"
                  placeholder="NOMBRE Y APELLIDO"
                />
              ) : (
                <h1 className="font-semibold text-2xl break-words min-w-0">{appointment.patient.name}</h1>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className={statusClass[currentAppointment.status]}>
                {STATUS_LABELS[currentAppointment.status]}
              </Badge>
              {!editingPatient && hasIncompleteData(appointment.patient) && (
                <Badge variant="destructive" title="Falta DNI y/o fecha de nacimiento del paciente">
                  ⚠ Datos incompletos
                </Badge>
              )}
              {editingPatient ? (
                <Button variant="ghost" size="icon" className="h-9 w-9" title="Guardar datos del paciente" aria-label="Guardar datos del paciente" onClick={handleSavePatient}>
                  <Save className="w-4 h-4 text-primary" />
                </Button>
              ) : !isReadOnly ? (
                <Button variant="ghost" size="icon" className="h-9 w-9" title="Editar datos del paciente" aria-label="Editar datos del paciente" onClick={() => setEditingPatient(true)}>
                  <Pencil className="w-4 h-4 text-muted-foreground" />
                </Button>
              ) : null}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-9 w-9" title="Constancia de asistencia" aria-label="Constancia de asistencia">
                    <IdCard className="w-4 h-4 text-primary" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={generateConstanciaPDF}>
                    <Download className="w-3.5 h-3.5 mr-2" />Descargar constancia (PDF)
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={sendConstanciaWhatsApp}>
                    <Send className="w-3.5 h-3.5 mr-2" />Enviar constancia por WhatsApp
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          {editingPatient ? (
            <div className="patient-fields grid grid-cols-2 gap-4 text-sm">
              <div>
                <label className="text-xs text-muted-foreground">DNI</label>
                <Input value={patientForm.dni} onChange={(e) => setPatientForm(f => ({ ...f, dni: cleanDniInput(e.target.value) }))} className="h-8" placeholder="DNI" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground">Fecha Nac.</label>
                <Input type="date" value={patientForm.fechaNacimiento} onChange={(e) => setPatientForm(f => ({ ...f, fechaNacimiento: e.target.value }))} className="h-8" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground">Teléfono</label>
                <Input value={patientForm.phone} onChange={(e) => setPatientForm(f => ({ ...f, phone: e.target.value }))} className="h-8" placeholder="Teléfono" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground">Obra Social</label>
                <Input value={patientForm.obraSocial} onChange={(e) => setPatientForm(f => ({ ...f, obraSocial: e.target.value.toUpperCase() }))} className="uppercase h-8" placeholder="Obra Social" />
              </div>
              <div className="col-span-2">
                {(() => {
                  const e = patientForm.fechaNacimiento
                    ? calcularEdadDetallada(patientForm.fechaNacimiento)
                    : { value: appointment.patient.age, unit: 'años' as const };
                  return <label className="text-xs text-muted-foreground">Edad calculada: <span className="font-bold text-foreground">{e.value}</span> {e.unit}</label>;
                })()}
              </div>
            </div>
          ) : (
            <div className="patient-fields grid grid-cols-2 gap-4 text-sm">
              {!appointment.patient.fechaNacimiento && (
                <div className="col-span-2 text-xs text-status-late bg-status-late/10 border border-status-late/25 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                  ⚠ Falta la fecha de nacimiento (obligatoria para enviar el informe)
                  {!isReadOnly && <Button variant="ghost" size="sm" className="h-8 text-status-late" onClick={() => setEditingPatient(true)}>Completar</Button>}
                </div>
              )}
              <div><p className="patient-field-label">{appointment.patient.dniTipo || 'DNI'}{appointment.patient.dniMaterno ? ' materno' : ''}</p><p className="tabular-nums">{appointment.patient.dni || '—'}</p></div>
              <div><p className="patient-field-label">Nacimiento / edad</p><p className="tabular-nums">{appointment.patient.fechaNacimiento ? appointment.patient.fechaNacimiento.split('-').reverse().join('/') : '—'}</p>{(() => { const e = appointment.patient.fechaNacimiento ? calcularEdadDetallada(appointment.patient.fechaNacimiento) : { value: appointment.patient.age, unit: 'años' as const }; return <p className="text-muted-foreground"><span className="font-semibold text-foreground">{e.value}</span> {e.unit}</p>; })()}</div>
              <div><p className="patient-field-label">Teléfono</p><p className="flex items-start gap-1.5 tabular-nums"><Phone className="w-3.5 h-3.5 shrink-0 mt-0.5" />{appointment.patient.phone || '—'}</p></div>
              <div><p className="patient-field-label">Obra social</p><p>{appointment.patient.obraSocial || '—'}</p></div>
            </div>
          )}

          <div className="patient-fields grid grid-cols-2 gap-4 border-t border-border pt-4 text-sm">
            <div className="col-span-2"><p className="patient-field-label">Estudio</p><div className="flex items-start gap-2"><p className="uppercase font-medium flex-1">{formatStudyType(currentAppointment.studyType)}</p>{!isReadOnly && <Button variant="ghost" size="icon" title="Editar estudio" aria-label="Editar estudio" className="h-8 w-8 shrink-0 text-primary" onClick={() => setShowStudySelector(true)}><Edit2 className="w-3.5 h-3.5" /></Button>}</div></div>
            <div><p className="patient-field-label">Fecha del turno</p><p className="tabular-nums">{(() => { const [y, m, d] = appointment.date.split('-').map(Number); return format(new Date(y, m - 1, d), 'd/MM/yyyy'); })()}</p></div>
            <div><p className="patient-field-label">Hora</p><p className="tabular-nums">{appointment.time}</p></div>
            <div className="col-span-2"><p className="patient-field-label">Médico</p><p>{doctors.find(doctor => doctor.userId === currentAppointment.doctorId)?.fullName || 'Sin médico asignado'}</p></div>
            <div className="col-span-2"><p className="patient-field-label">Observaciones</p><p>{currentAppointment.observations || '—'}</p></div>
            {currentAppointment.esSobreturno && <div className="col-span-2"><p className="patient-field-label">Sobreturno</p><p>{currentAppointment.sobreturnoAcordadoCon || 'Sí'}</p></div>}
          </div>

          <StudyTypeSelector
            open={showStudySelector}
            onOpenChange={setShowStudySelector}
            onApply={handleStudyTypeChange}
            currentValue={currentAppointment.studyType}
          />

          <p className="patient-field-label">Estado del turno</p>
          <Select value={currentAppointment.status} onValueChange={(v) => handleStatusChange(v as StudyStatus)} disabled={isReadOnly}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Cambiar estado" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="pending">Pendiente</SelectItem>
              <SelectItem value="in-study">En estudio</SelectItem>
              <SelectItem value="reported">Reportado</SelectItem>
              <SelectItem value="sent">Enviado</SelectItem>
              {(currentAppointment.status === 'pending' || currentAppointment.status === 'in-study' || currentAppointment.status === 'cancelled' || currentAppointment.status === 'no-show') && (
                <>
                  <SelectItem value="cancelled">Cancelado</SelectItem>
                  <SelectItem value="no-show">Ausente</SelectItem>
                </>
              )}
            </SelectContent>
          </Select>

          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            <Button variant="outline" size="sm" className="gap-2" onClick={sendWhatsApp}><Send className="h-4 w-4" />WhatsApp</Button>
            <Button variant="outline" size="sm" className="gap-2" aria-controls="previous-studies-panel" onClick={() => setPreviousPanelOpen(previousPanelOpen === null ? !window.matchMedia('(min-width: 1280px)').matches : !previousPanelOpen)}><History className="h-4 w-4" />Estudios previos</Button>
          </div>
        </div>

        {/* Report Section - Rich Text Editor */}
        <div className="bg-card text-card-foreground rounded-2xl border border-border p-4 sm:p-5 shadow-card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
            <h2 className="font-semibold flex items-center gap-2">
              <FileText className="w-4 h-4 text-primary" />
              Informe {isReadOnly && <span className="text-xs text-muted-foreground">(solo lectura)</span>}
            </h2>
            <div className="report-command-bar flex flex-wrap items-center gap-2">
              {!isViewer && (
                <Button variant="outline" size="sm" onClick={() => setShowVersions(true)}><History className="w-3.5 h-3.5 mr-1.5" />Versiones</Button>
              )}
              {!isReadOnly && (
                <>
                  <Button variant="outline" size="sm" disabled={lockedByOther} onClick={() => setShowTemplates(true)}>
                    Plantillas <ChevronDown className="w-3 h-3 ml-1" />
                  </Button>
                  <Button variant="outline" size="sm" disabled={lockedByOther} onClick={() => { setDictationAutoStart(true); setShowDictation(true); }}>
                    <Mic className="w-3 h-3 mr-1" /> Dictar
                  </Button>
                  <Button variant="outline" size="sm" disabled={lockedByOther} onClick={() => { setDictationAutoStart(false); setShowDictation(true); }}>
                    <Sparkles className="w-3 h-3 mr-1" /> IA
                  </Button>
                  {report && !isEditing && !lockedByOther && (
                    <Button variant="outline" size="sm" onClick={() => setIsEditing(true)}>
                      <Pencil className="w-3.5 h-3.5 mr-1.5" />Editar
                    </Button>
                  )}
                  {report && lockedByOther && (
                    <span className="text-xs text-muted-foreground self-center">Informe de otro médico: solo él puede editarlo</span>
                  )}
                  {report && isOtherDoctorsReport && isAdmin && (
                    <span className="text-xs text-amber-700 dark:text-amber-300 self-center">Informe de otro médico: lo editás con tu llave de administrador (el firmante no cambia y queda registrado)</span>
                  )}
                </>
              )}
            </div>
          </div>

          {!isReadOnly && (
            <DictationPanel
              open={showDictation}
              onOpenChange={setShowDictation}
              currentReport={report}
              autoStart={dictationAutoStart}
              onApply={(html) => { setReport(html); setIsEditing(true); }}
            />
          )}


          <ReportVersionsDialog
            appointmentId={id || ''}
            open={showVersions}
            onOpenChange={setShowVersions}
            canRestore={!isReadOnly && !lockedByOther}
            onRestore={(html) => { setReport(html); setIsEditing(true); }}
          />

          <TemplateSuggestion
            open={showSuggestion}
            onOpenChange={setShowSuggestion}
            studyType={appointment?.studyType || ''}
            own={ownTemplates}
            settings={mySettings}
            onApply={applyTemplate}
            onChooseOther={() => setShowTemplates(true)}
          />

          <TemplateSelector
            open={showTemplates}
            onOpenChange={setShowTemplates}
            onApply={applyTemplate}
            currentReport={report}
          />

          {isEditing || !report ? (
            <>
              {!isReadOnly && !isSecretary && !isViewer && !isReportEmpty(report) && (
                <div className="flex justify-end mb-1">
                  <Button
                    type="button" variant="ghost" size="sm" className="h-7 text-xs"
                    onClick={() => { setReport(applyParagraphStyle(report, mySettings.style)); toast.success('Estilo aplicado'); }}
                  >Aplicar mi estilo</Button>
                </div>
              )}
              <RichTextEditor
                content={report}
                onChange={setReport}
                disabled={isReadOnly}
                placeholder="Escriba el informe aquí..."
              />
              {!isReadOnly && autoSavedAt && (
                <p className="text-xs text-muted-foreground">
                  Borrador guardado automáticamente a las {autoSavedAt.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}
                </p>
              )}
              {!isReadOnly && (
                <div className="sticky bottom-20 lg:bottom-3 z-20 bg-card/95 backdrop-blur-sm border border-border rounded-xl p-2">
                  <Button onClick={async () => { await handleSaveReport(); setIsEditing(false); }} className="w-full btn-action-primary"><Save className="w-4 h-4 mr-2" />Guardar Informe</Button>
                </div>
              )}
            </>
          ) : (
            <div
              className="report-reading-area prose prose-sm dark:prose-invert text-foreground min-h-[320px] py-6 px-2 sm:px-4 max-w-[72ch] mx-auto"
              dangerouslySetInnerHTML={{ __html: report }}
            />
          )}
        </div>

        {/* Images Section */}
        <div className="bg-card text-card-foreground rounded-2xl border border-border p-4 sm:p-5 shadow-card space-y-4">
          <h2 className="font-semibold flex items-center gap-2">
            <ImagePlus className="w-4 h-4 text-primary" />
            Imágenes {isReadOnly && <span className="text-xs text-muted-foreground">(solo lectura)</span>}
          </h2>

          {!isReadOnly && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/bmp,image/gif,image/webp,image/tiff"
                multiple
                onChange={handleImageUpload}
                className="hidden"
              />
              <Button variant="outline" onClick={() => fileInputRef.current?.click()} className="w-full">
                <ImagePlus className="w-4 h-4 mr-2" />
                Cargar Imágenes
              </Button>
            </>
          )}

          {/* Storage images (new) */}
          {currentAppointment.imageUrls.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              {currentAppointment.imageUrls.map((url, i) => (
                <div key={`url-${i}`} className="relative group rounded-lg overflow-hidden border border-border cursor-zoom-in" onClick={() => setZoomedGallery({ images: currentAppointment.imageUrls, index: i })}>
                  <img src={url} alt={`Ecografía ${i + 1}`} className="w-full h-32 object-cover" crossOrigin="anonymous" />
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors flex items-center justify-center">
                    <ZoomIn className="w-5 h-5 text-white opacity-0 group-hover:opacity-90 drop-shadow transition-opacity" />
                  </div>
                  {!isReadOnly && (
                    <button
                      onClick={async (e) => { e.stopPropagation(); if (id) await removeStorageImage(id, i); }}
                      className="absolute top-1 right-1 bg-destructive text-destructive-foreground rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Legacy base64 images */}
          {currentAppointment.images.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              {currentAppointment.images.map((img, i) => (
                <div key={`legacy-${i}`} className="relative group rounded-lg overflow-hidden border border-border cursor-zoom-in" onClick={() => setZoomedGallery({ images: currentAppointment.images, index: i })}>
                  <img src={img} alt={`Ecografía legacy ${i + 1}`} className="w-full h-32 object-cover" />
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors flex items-center justify-center">
                    <ZoomIn className="w-5 h-5 text-white opacity-0 group-hover:opacity-90 drop-shadow transition-opacity" />
                  </div>
                  {!isReadOnly && (
                    <button
                      onClick={async (e) => { e.stopPropagation(); if (id) await removeImageFromAppointment(id, i); }}
                      className="absolute top-1 right-1 bg-destructive text-destructive-foreground rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>


        </div>
        <aside id="previous-studies-panel" className="previous-studies-panel min-w-0 self-start bg-card text-card-foreground border border-border rounded-2xl shadow-card p-4">
          <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold">Estudios previos</h2><Button variant="ghost" size="icon" className="h-8 w-8" title="Mostrar u ocultar estudios previos" aria-label="Mostrar u ocultar estudios previos" onClick={() => setPreviousPanelOpen(previousPanelOpen === null ? !window.matchMedia('(min-width: 1280px)').matches : !previousPanelOpen)}><PanelRightClose className="panel-hide-icon h-4 w-4" /><PanelRightOpen className="panel-show-icon h-4 w-4" /></Button></div>
          <div className="previous-studies-content">
            <PreviousStudiesSection patientIds={Array.from(new Set([appointment.patientId, ...patients.filter(patient => !appointment.patient.dniMaterno && !patient.dniMaterno && normalizeDni(appointment.patient.dni) && normalizeDni(patient.dni) === normalizeDni(appointment.patient.dni)).map(patient => patient.id)]))} primaryPatientId={appointment.patientId} canEdit={!isViewer} />
          </div>
        </aside>
        </div>
      </div>
      {zoomedGallery && (
        <div
          className="fixed top-16 inset-x-4 sm:inset-x-auto sm:right-4 z-[100] sm:w-[min(50vw,600px)] max-h-[55vh] bg-card border border-border rounded-xl shadow-2xl flex flex-col overflow-hidden animate-in fade-in-0 slide-in-from-right-2"
          role="dialog"
          aria-label="Imagen ampliada"
        >
          <div className="flex items-center justify-between px-3 py-1.5 border-b border-border bg-muted/50">
            <span className="text-xs font-medium text-muted-foreground">
              Imagen ampliada{zoomedGallery.images.length > 1 ? ` (${zoomedGallery.index + 1}/${zoomedGallery.images.length})` : ''}
            </span>
            <button
              onClick={() => setZoomedGallery(null)}
              className="text-muted-foreground hover:text-foreground rounded-full p-1 transition-colors"
              aria-label="Cerrar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="relative flex-1 min-h-0 bg-black/5 flex items-center justify-center p-2">
            <img
              src={zoomedImage}
              alt="Imagen ampliada"
              crossOrigin="anonymous"
              className="max-w-full max-h-[48vh] object-contain select-none"
            />
            {zoomedGallery.images.length > 1 && (
              <>
                <button
                  onClick={() => setZoomedGallery(g => g ? { ...g, index: (g.index - 1 + g.images.length) % g.images.length } : g)}
                  className="absolute left-1 top-1/2 -translate-y-1/2 bg-background/80 hover:bg-background text-foreground rounded-full p-1.5 shadow transition-colors"
                  aria-label="Imagen anterior"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  onClick={() => setZoomedGallery(g => g ? { ...g, index: (g.index + 1) % g.images.length } : g)}
                  className="absolute right-1 top-1/2 -translate-y-1/2 bg-background/80 hover:bg-background text-foreground rounded-full p-1.5 shadow transition-colors"
                  aria-label="Siguiente imagen"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </AppLayout>
  );
};

export default AppointmentPage;
