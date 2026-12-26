import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, FileText, Mail, PlayCircle, Printer, X } from 'lucide-react';
import { VIDEO_COURSES } from './videoCorsi';
import type { VideoCourse, VideoModule } from './videoCorsi';

// Sezione «Video Corsi»: catalogo + player HTML5.
// I MP4 stanno su Supabase Storage, bucket `video-corsi`, percorso
// <slug-corso>/<nome-file>.mp4 — URL pubblico costruito da SUPABASE_URL.
// Il progresso («modulo visto») è salvato in localStorage su questo dispositivo:
// non è un tracciamento certificato e non sostituisce verifica finale/attestato.

const STORAGE_KEY = 'formasafe-video-progress-v1';

type Progress = Record<string, boolean>; // chiave: <slug>/<file>

function loadProgress(): Progress {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}


// --- Report di fine corso -------------------------------------------------
// A corso completato si genera un report da far controfirmare al corsista.
// Stampa/PDF via window.print (solo il report). Invio mail via mailto:
// si apre il client mail dell'utente con messaggio già compilato; nessun
// invio automatico dal sistema (non esiste un backend email).

function parseDuration(d: string): number {
  const parts = d.split(':').map((n) => parseInt(n, 10) || 0);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

function formatTotal(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return `${h} ore e ${m} minuti`;
}

const REPORT_EMAILS =
  'associazioneleonardoisernia@gmail.com,antoniodifranco1975@gmail.com';

function ReportFineCorso({
  course,
  onClose,
}: {
  course: VideoCourse;
  onClose: () => void;
}) {
  const [nome, setNome] = useState('');
  const [azienda, setAzienda] = useState('');
  const [data, setData] = useState(() => new Date().toISOString().slice(0, 10));
  const totalSeconds = course.modules.reduce(
    (acc, m) => acc + parseDuration(m.duration),
    0,
  );
  const dataIt = data
    ? new Date(`${data}T00:00:00`).toLocaleDateString('it-IT')
    : '';

  const mailto = () => {
    const subject = `Report fine corso video — ${course.title} — ${nome || 'corsista'}`;
    const lines = [
      'Report di fine corso video da controfirmare',
      '',
      `Corso: ${course.title}`,
      `Corsista: ${nome}`,
      `Azienda: ${azienda}`,
      `Data di completamento: ${dataIt}`,
      `Durata totale: ${formatTotal(totalSeconds)} (${course.modules.length} moduli)`,
      '',
      'Moduli fruiti integralmente:',
      ...course.modules.map((m) => `- ${m.title} (${m.duration})`),
      '',
      'Dichiaro di aver fruito integralmente di tutti i moduli video del corso sopra indicato.',
      '',
      'Firma del corsista: ______________________',
      '',
      'Controfirma datore di lavoro / ente di formazione:',
      'Avv. Antonio Di Franco — Associazione Leonardo — Federimpreseitalia',
      '',
      'Nota: allegare a questa mail il PDF del report salvato con «Stampa / Salva PDF», firmato e controfirmato.',
    ];
    return `mailto:${REPORT_EMAILS}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join('\n'))}`;
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 overflow-y-auto p-4">
      <style>{`@media print { body * { visibility: hidden; } #report-fine-corso, #report-fine-corso * { visibility: visible; } #report-fine-corso { position: absolute; left: 0; top: 0; width: 100%; box-shadow: none; } }`}</style>
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              Report fine corso — {course.title}
            </h3>
            <button type="button" onClick={onClose} className="cursor-pointer text-slate-500 hover:text-slate-800">
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <label className="text-xs font-semibold text-slate-600">
              Nome e cognome corsista
              <input value={nome} onChange={(e) => setNome(e.target.value)} className="mt-1 w-full border border-slate-300 rounded-lg px-2 py-1.5 text-sm font-normal" placeholder="Es. Mario Rossi" />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Azienda
              <input value={azienda} onChange={(e) => setAzienda(e.target.value)} className="mt-1 w-full border border-slate-300 rounded-lg px-2 py-1.5 text-sm font-normal" placeholder="Nome azienda" />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Data di completamento
              <input type="date" value={data} onChange={(e) => setData(e.target.value)} className="mt-1 w-full border border-slate-300 rounded-lg px-2 py-1.5 text-sm font-normal" />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 bg-blue-800 text-white px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer">
              <Printer className="w-4 h-4" /> Stampa / Salva PDF
            </button>
            <a href={mailto()} className="inline-flex items-center gap-1.5 bg-emerald-700 text-white px-3 py-2 rounded-lg text-xs font-semibold">
              <Mail className="w-4 h-4" /> Invia via mail ad Antonio
            </a>
          </div>
          <p className="text-[11px] text-slate-500">
            L'invio avviene dal client mail di questo dispositivo: si apre un
            messaggio già compilato verso Associazione Leonardo e Antonio,
            pronto da inviare. Allega il PDF del report firmato e
            controfirmato prima di inviare.
          </p>
        </div>

        <div id="report-fine-corso" className="bg-white rounded-xl border border-slate-200 p-6 space-y-4 text-sm text-slate-800">
          <div className="text-center space-y-1">
            <div className="font-bold text-slate-900">Associazione Leonardo — Federimpreseitalia</div>
            <div className="text-base font-bold text-slate-900">Report di fine corso video</div>
          </div>
          <div className="space-y-1">
            <div><strong>Corso:</strong> {course.title}</div>
            <div><strong>Corsista:</strong> {nome || '________________________'}</div>
            <div><strong>Azienda:</strong> {azienda || '________________________'}</div>
            <div><strong>Data di completamento:</strong> {dataIt}</div>
            <div><strong>Durata totale:</strong> {formatTotal(totalSeconds)} · {course.modules.length} moduli</div>
          </div>
          <div>
            <div className="font-semibold text-slate-900 mb-1">Moduli fruiti integralmente</div>
            <ol className="list-decimal ml-5 space-y-0.5 text-xs">
              {course.modules.map((m) => (
                <li key={m.file}>{m.title} — {m.duration}</li>
              ))}
            </ol>
          </div>
          <p>
            Il corsista dichiara di aver fruito integralmente di tutti i
            moduli video del corso sopra indicato, per una durata totale di{' '}
            {formatTotal(totalSeconds)}.
          </p>
          <div className="grid sm:grid-cols-2 gap-6 pt-4">
            <div>
              <div className="text-xs text-slate-500 mb-8">Firma del corsista</div>
              <div className="border-t border-slate-400 pt-1 text-xs">{nome}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500 mb-8">
                Controfirma datore di lavoro / ente di formazione
              </div>
              <div className="border-t border-slate-400 pt-1 text-xs">
                Avv. Antonio Di Franco — Associazione Leonardo — Federimpreseitalia
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function VideoCorsiSection({ supabaseUrl, onlySlug }: { supabaseUrl: string; onlySlug?: string }) {
  const courses = onlySlug ? VIDEO_COURSES.filter((c) => c.slug === onlySlug) : VIDEO_COURSES;
  const [courseSlug, setCourseSlug] = useState(courses[0]?.slug || VIDEO_COURSES[0].slug);
  const [current, setCurrent] = useState<VideoModule | null>(null);
  const [videoError, setVideoError] = useState(false);
  const [progress, setProgress] = useState<Progress>(loadProgress);
  const [showReport, setShowReport] = useState(false);

  const course: VideoCourse =
    courses.find((c) => c.slug === courseSlug) || courses[0] || VIDEO_COURSES[0];

  useEffect(() => {
    setCurrent(null);
    setVideoError(false);
    setShowReport(false);
  }, [courseSlug]);

  const toggleSeen = (mod: VideoModule) => {
    const key = `${course.slug}/${mod.file}`;
    setProgress((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  };

  const seenCount = (c: VideoCourse) =>
    c.modules.filter((m) => progress[`${c.slug}/${m.file}`]).length;

  const courseProgress = useMemo(() => {
    const seen = seenCount(course);
    return {
      seen,
      total: course.modules.length,
      pct: course.modules.length
        ? Math.round((seen / course.modules.length) * 100)
        : 0,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [course, progress]);

  const videoUrl = current
    ? `${supabaseUrl}/storage/v1/object/public/video-corsi/${course.folder || course.slug}/${current.file}`
    : '';

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 lg:p-6 space-y-5">
      <div>
        <h2 className="text-base font-bold text-slate-900">Video Corsi</h2>
        <p className="text-xs text-slate-500 mt-1">
          Lezioni video dei corsi di formazione. Seleziona un corso e un modulo
          per avviare la riproduzione; segna i moduli come visti per seguire
          l'avanzamento su questo dispositivo.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {courses.map((c) => {
          const active = c.slug === courseSlug;
          return (
            <button
              key={c.slug}
              type="button"
              onClick={() => setCourseSlug(c.slug)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                active
                  ? 'bg-blue-800 text-white border-blue-800'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {c.title} ({seenCount(c)}/{c.modules.length})
            </button>
          );
        })}
      </div>

      <div>
        <div className="flex justify-between text-xs text-slate-600 mb-1">
          <span className="font-semibold">{course.title}</span>
          <span>
            {courseProgress.seen}/{courseProgress.total} moduli visti ·{' '}
            {courseProgress.pct}%
          </span>
        </div>
        <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-emerald-600 transition-all"
            style={{ width: `${courseProgress.pct}%` }}
          />
        </div>
      </div>


      {courseProgress.total > 0 && courseProgress.seen === courseProgress.total && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-emerald-800">
            Corso completato: tutti i {courseProgress.total} moduli risultano visti.
          </span>
          <button
            type="button"
            onClick={() => setShowReport(true)}
            className="inline-flex items-center gap-1.5 bg-emerald-700 text-white px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer"
          >
            <FileText className="w-4 h-4" /> Genera report fine corso
          </button>
        </div>
      )}

      {showReport && (
        <ReportFineCorso course={course} onClose={() => setShowReport(false)} />
      )}

      {current && (
        <div className="space-y-2">
          <div className="text-sm font-semibold text-slate-900">
            {current.title}{' '}
            <span className="text-xs text-slate-500 font-normal">
              · {current.duration}
            </span>
          </div>
          {videoError ? (
            <div className="bg-amber-50 border border-amber-200 text-amber-900 text-sm rounded-xl p-4">
              Video non ancora caricato. Questo modulo sarà disponibile appena
              il file verrà caricato su Supabase Storage (bucket
              «video-corsi», cartella «{course.slug}»).
            </div>
          ) : (
            <video
              key={videoUrl}
              src={videoUrl}
              controls
              playsInline
              preload="metadata"
              className="w-full max-w-3xl rounded-xl bg-black"
              onError={() => setVideoError(true)}
              onEnded={() => {
                if (!progress[`${course.slug}/${current.file}`]) {
                  toggleSeen(current);
                }
              }}
            />
          )}
        </div>
      )}

      <ol className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
        {course.modules.map((mod) => {
          const seen = !!progress[`${course.slug}/${mod.file}`];
          const isCurrent = current?.file === mod.file;
          return (
            <li
              key={mod.file}
              className={`flex items-center gap-3 px-3 py-2.5 ${
                isCurrent ? 'bg-blue-50' : 'bg-white'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setCurrent(mod);
                  setVideoError(false);
                }}
                className="flex items-center gap-2 flex-1 text-left cursor-pointer"
              >
                <PlayCircle className="w-5 h-5 text-blue-800 shrink-0" />
                <span className="text-xs font-medium text-slate-800">
                  {mod.title}
                </span>
                <span className="text-[11px] text-slate-500 shrink-0">
                  {mod.duration}
                </span>
              </button>
              <button
                type="button"
                onClick={() => toggleSeen(mod)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer shrink-0 ${
                  seen
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {seen ? 'Visto' : 'Segna come visto'}
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
