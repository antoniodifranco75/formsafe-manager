import { VIDEO_COURSES } from './videoCorsi';
import type { VideoCourse } from './videoCorsi';

export interface VideoProgressRow {
  id?: string;
  lavoratore_id: string;
  azienda_id: string;
  corso_slug: string;
  corso_titolo: string;
  modulo_file: string;
  modulo_titolo: string;
  visto: boolean;
  iniziato_il?: string | null;
  visto_il?: string | null;
  completato_il?: string | null;
  aggiornato_il?: string | null;
}

export interface VideoCourseSummary {
  course: VideoCourse;
  seen: number;
  total: number;
  pct: number;
  status: 'Non iniziato' | 'In corso' | 'Completato';
  startedAt: string | null;
  completedAt: string | null;
  lastSeenAt: string | null;
}

function normalize(value: string) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Collega il titolo dell'attestato già presente nella scheda dipendente
 * al videocorso corrispondente. In questo modo anche un dipendente appena
 * creato compare subito con avanzamento 0, senza righe artificiali nel DB.
 */
export function videoCourseSlugForCertificate(title: string, area = ''): string | null {
  const t = normalize(`${title} ${area}`);
  if (t.includes('haccp') && t.includes('specific')) return 'haccp-specifico-6-ore';
  if (t.includes('haccp')) return 'haccp-base-6-ore';
  if (t.includes('antincendio') && (t.includes('livello 2') || t.includes('livello ii'))) return 'antincendio-livello-2';
  if (t.includes('antincendio') || t.includes('incendi')) return 'antincendio-livello-1';
  if (t.includes('primo soccorso')) return 'primo-soccorso';
  if (t.includes('dlspp') || (t.includes('rspp') && t.includes('modulo comune'))) return 'dlspp-8-ore';
  if (t.includes('datore')) return 'datore-16-ore';
  if (t.includes('rls') || t.includes('rappresentante dei lavoratori') || t.includes('rappresentante lavoratori')) return 'rls-32-ore';
  if (t.includes('preposto')) return 'preposto-12-ore';
  if (t.includes('cantieri')) return 'cantieri-6-ore';
  if (t.includes('lavoratori')) return 'lavoratori-art37';
  return null;
}

export function assignedVideoCourses(certificates: any[] = [], assignedSlugs: string[] = []): VideoCourse[] {
  const slugs = new Set<string>(assignedSlugs.filter(Boolean));
  certificates.forEach((c) => {
    const slug = videoCourseSlugForCertificate(c.title || c.titolo_corso || '', c.area || '');
    if (slug) slugs.add(slug);
  });
  return VIDEO_COURSES.filter((c) => slugs.has(c.slug));
}

/** Ricava i corsi assegnati dalla descrizione dell'accesso corsista
 * (es. "Corsista formazione lavoratori / HACCP — Azienda"), così la scheda
 * mostra subito l'avanzamento anche a 0%, prima dell'attestato. */
export function videoCourseSlugsForAssignmentText(text: string): string[] {
  const t = normalize(text);
  const slugs = new Set<string>();
  if (t.includes('haccp') && t.includes('specific')) slugs.add('haccp-specifico-6-ore');
  else if (t.includes('haccp')) slugs.add('haccp-base-6-ore');
  if (t.includes('antincendio') && (t.includes('livello 2') || t.includes('livello ii'))) slugs.add('antincendio-livello-2');
  else if (t.includes('antincendio') || t.includes('incendi')) slugs.add('antincendio-livello-1');
  if (t.includes('primo soccorso')) slugs.add('primo-soccorso');
  if (t.includes('dlspp') || (t.includes('rspp') && t.includes('modulo comune'))) slugs.add('dlspp-8-ore');
  if (t.includes('datore')) slugs.add('datore-16-ore');
  if (t.includes('rls') || t.includes('rappresentante dei lavoratori') || t.includes('rappresentante lavoratori')) slugs.add('rls-32-ore');
  if (t.includes('preposto')) slugs.add('preposto-12-ore');
  if (t.includes('cantieri')) slugs.add('cantieri-6-ore');
  if (t.includes('formazione lavoratori') || t.includes('lavoratori art 37') || t.includes('lavoratori rischio')) slugs.add('lavoratori-art37');
  return [...slugs];
}

function earliest(values: Array<string | null | undefined>) {
  const clean = values.filter(Boolean).sort() as string[];
  return clean[0] || null;
}

function latest(values: Array<string | null | undefined>) {
  const clean = values.filter(Boolean).sort() as string[];
  return clean[clean.length - 1] || null;
}

export function summarizeWorkerVideoProgress(
  certificates: any[] = [],
  rows: VideoProgressRow[] = [],
  assignedSlugs: string[] = [],
): VideoCourseSummary[] {
  const coursesBySlug = new Map<string, VideoCourse>();
  assignedVideoCourses(certificates, assignedSlugs).forEach((c) => coursesBySlug.set(c.slug, c));
  rows.forEach((r) => {
    const course = VIDEO_COURSES.find((c) => c.slug === r.corso_slug);
    if (course) coursesBySlug.set(course.slug, course);
  });

  return [...coursesBySlug.values()].map((course) => {
    const courseRows = rows.filter((r) => r.corso_slug === course.slug);
    const seenFiles = new Set(courseRows.filter((r) => r.visto).map((r) => r.modulo_file));
    const seen = course.modules.filter((m) => seenFiles.has(m.file)).length;
    const total = course.modules.length;
    const pct = total ? Math.round((seen / total) * 100) : 0;
    const completed = total > 0 && seen === total;
    return {
      course,
      seen,
      total,
      pct,
      status: completed ? 'Completato' : seen > 0 ? 'In corso' : 'Non iniziato',
      startedAt: earliest(courseRows.map((r) => r.iniziato_il || r.visto_il)),
      completedAt: completed ? latest(courseRows.map((r) => r.completato_il || r.visto_il)) : null,
      lastSeenAt: latest(courseRows.filter((r) => r.visto).map((r) => r.visto_il || r.aggiornato_il)),
    };
  });
}
