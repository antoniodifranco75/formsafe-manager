import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, FileText, Mail, PlayCircle, Printer, X } from 'lucide-react';
import { VIDEO_COURSES } from './videoCorsi';
import type { VideoCourse, VideoModule } from './videoCorsi';
import type { VideoProgressRow } from './videoProgress';

// Sezione «Video Corsi»: catalogo + player HTML5.
// I MP4 stanno su Supabase Storage, bucket `video-corsi`, percorso
// <slug-corso>/<nome-file>.mp4 — URL pubblico costruito da SUPABASE_URL.
// Il progresso («modulo visto») è salvato in localStorage come copia locale e,
// quando è noto il dipendente, anche centralmente su Supabase
// (tabella avanzamento_videocorsi) per la scheda nel back-office ente.
// Non sostituisce verifica finale/attestato.

const STORAGE_KEY = 'formasafe-video-progress-v1';

type Progress = Record<string, boolean>; // chiave: <slug>/<file>

export interface VideoTrackingIdentity {
  workerId: string;
  companyId: string;
  workerName: string;
  companyName: string;
}

function loadProgress(): Progress {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

// --- Protezione anti-scorrimento -------------------------------------------
// Il modulo conta come visto solo per il tempo realmente riprodotto:
// si registrano gli intervalli guardati, non la posizione raggiunta.
// Vietato saltare in avanti oltre il punto massimo guardato; consentito
// riavvolgere e rivedere. Velocità consentite 1x e 2x (massimo 2x,
// pulsante 2x nel player). A scheda nascosta il video
// va in pausa. L'avanzamento reale è salvato e ripreso alla riapertura.
const WATCH_KEY = 'formasafe-video-watch-v1';
type WatchState = { intervals: [number, number][]; maxWatched: number; duration: number };
type WatchMap = Record<string, WatchState>;
function loadWatch(): WatchMap { try { return JSON.parse(localStorage.getItem(WATCH_KEY) || '{}'); } catch { return {}; } }
function coverageSeconds(intervals: [number, number][]): number {
  const sorted=[...intervals].sort((a,b)=>a[0]-b[0]); let total=0, curS=-1, curE=-1;
  for (const [a,b] of sorted) { if (a>curE) { if (curE>curS) total+=curE-curS; curS=a; curE=b; } else curE=Math.max(curE,b); }
  if (curE>curS) total+=curE-curS; return total;
}
function addInterval(intervals:[number,number][], a:number, b:number):[number,number][] {
  const all=[...intervals,[a,b] as [number,number]].sort((x,y)=>x[0]-y[0]); const out:[number,number][]=[];
  for (const iv of all) { const last=out[out.length-1]; if (last && iv[0]<=last[1]+0.5) last[1]=Math.max(last[1],iv[1]); else out.push([...iv]); }
  return out;
}
function firstGap(intervals:[number,number][], duration:number):number {
  const sorted=[...intervals].sort((a,b)=>a[0]-b[0]); let pos=0;
  for (const [a,b] of sorted) { if (a>pos+2) return pos; pos=Math.max(pos,b); }
  return pos<duration-2?pos:duration;
}
const SEEN_THRESHOLD=0.95;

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
  initialNome = '',
  initialAzienda = '',
}: {
  course: VideoCourse;
  onClose: () => void;
  initialNome?: string;
  initialAzienda?: string;
}) {
  const [nome, setNome] = useState(initialNome);
  const [azienda, setAzienda] = useState(initialAzienda);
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


// Generazione automatica report fine corso: a ultimo modulo visto il report
// viene creato, caricato su Storage (bucket attestati, cartella
// report-fine-corso/<azienda_id>/) e registrato in documenti_aziendali
// categoria «Report fine corso online», così resta archiviato per azienda.
function reportHtml(course: VideoCourse, workerName: string, companyName: string, completedAt: string): string {
  const total = course.modules.reduce((a, m) => a + parseDuration(m.duration), 0);
  const dataIt = new Date(completedAt).toLocaleDateString('it-IT');
  const rows = course.modules.map((m, i) => `<li>${i + 1}. ${m.title} — ${m.duration}</li>`).join('');
  return `<!DOCTYPE html><html lang="it"><head><meta charset="utf-8"><title>Report fine corso — ${workerName}</title></head><body style="font-family:Arial,sans-serif;max-width:800px;margin:40px auto;color:#1e293b">
  <div style="text-align:center"><strong>Associazione Leonardo — Federimpreseitalia</strong><h1>Report di fine corso online</h1></div>
  <p><strong>Corso:</strong> ${course.title}</p><p><strong>Corsista:</strong> ${workerName}</p>
  <p><strong>Azienda:</strong> ${companyName}</p><p><strong>Data di completamento:</strong> ${dataIt}</p>
  <p><strong>Durata totale:</strong> ${formatTotal(total)} · ${course.modules.length} moduli</p>
  <h2>Moduli fruiti integralmente</h2><ol>${rows}</ol>
  <p>Il corsista dichiara di aver fruito integralmente di tutti i moduli video del corso sopra indicato.</p>
  <div style="display:flex;gap:60px;margin-top:60px"><div>Firma del corsista<br><br>______________________<br>${workerName}</div>
  <div>Controfirma datore di lavoro / ente di formazione<br><br>______________________<br>Avv. Antonio Di Franco — Associazione Leonardo — Federimpreseitalia</div></div>
  </body></html>`;
}

async function archiveReportAutomatically(supabaseClient: any, tracking: VideoTrackingIdentity, course: VideoCourse, completedAt: string): Promise<string> {
  const date = completedAt.slice(0, 10);
  const titolo = `Report fine corso online — ${tracking.workerName} — ${course.title} — ${date}`;
  const { data: existing } = await supabaseClient.from('documenti_aziendali').select('id').eq('azienda_id', tracking.companyId).eq('titolo', titolo).maybeSingle();
  if (existing) return 'Report fine corso già archiviato per questa azienda.';
  const path = `report-fine-corso/${tracking.companyId}/${tracking.workerId}-${course.slug}-${date}.html`;
  const blob = new Blob([reportHtml(course, tracking.workerName, tracking.companyName, completedAt)], { type: 'text/html' });
  const { error: upErr } = await supabaseClient.storage.from('attestati').upload(path, blob, { upsert: true, contentType: 'text/html' });
  const { error } = await supabaseClient.from('documenti_aziendali').insert({
    azienda_id: tracking.companyId, titolo, categoria: 'Report fine corso online',
    revisione: 'Automatico', data_caricamento: date,
    note: `Corsista: ${tracking.workerName} · Corso: ${course.title} · Moduli: ${course.modules.length} · Completato: ${date} · Da controfirmare`,
    file_url: upErr ? null : path,
  });
  if (error) return `Corso completato; report generato ma archivio non salvato: ${error.message}`;
  return upErr ? 'Report fine corso generato e registrato in archivio azienda (copia file non caricata).' : 'Report fine corso generato automaticamente e archiviato per azienda.';
}

export function VideoCorsiSection({
  supabaseUrl,
  supabaseClient,
  onlySlug,
  tracking,
  trackingCandidates = [],
}: {
  supabaseUrl: string;
  supabaseClient?: any;
  onlySlug?: string;
  tracking?: VideoTrackingIdentity | null;
  trackingCandidates?: VideoTrackingIdentity[];
}) {
  const courses = onlySlug ? VIDEO_COURSES.filter((c) => c.slug === onlySlug) : VIDEO_COURSES;
  const [courseSlug, setCourseSlug] = useState(courses[0]?.slug || VIDEO_COURSES[0].slug);
  const [current, setCurrent] = useState<VideoModule | null>(null);
  const [videoError, setVideoError] = useState(false);
  const [progress, setProgress] = useState<Progress>(loadProgress);
  const [showReport, setShowReport] = useState(false);
  const [selectedWorkerId, setSelectedWorkerId] = useState(tracking?.workerId || '');
  const [centralStatus, setCentralStatus] = useState('');
  const [watch, setWatch] = useState<WatchMap>(loadWatch);
  const [seekNotice, setSeekNotice] = useState('');
  const [playbackRate, setPlaybackRate] = useState<1 | 2>(1);
  const videoRef = useRef<HTMLVideoElement|null>(null);
  const lastTimeRef = useRef(0);
  const lastSaveRef = useRef(0);

  const activeTracking =
    tracking ||
    trackingCandidates.find((c) => c.workerId === selectedWorkerId) ||
    null;

  const course: VideoCourse =
    courses.find((c) => c.slug === courseSlug) || courses[0] || VIDEO_COURSES[0];

  useEffect(() => {
    setCurrent(null);
    setVideoError(false);
    setShowReport(false);
  }, [courseSlug]);

  // All'apertura, se il dipendente è noto, il progresso centrale Supabase
  // integra/sovrascrive la copia locale di questo dispositivo.
  useEffect(() => {
    if (!supabaseClient || !activeTracking) return;
    let cancelled = false;
    (async () => {
      const { data, error } = await supabaseClient
        .from('avanzamento_videocorsi')
        .select('*')
        .eq('lavoratore_id', activeTracking.workerId);
      if (cancelled) return;
      if (error) {
        setCentralStatus('Avanzamento centrale non ancora attivo: manca la tabella Supabase avanzamento_videocorsi.');
        return;
      }
      const central: Progress = {};
      (data as VideoProgressRow[] || []).forEach((r) => {
        central[`${r.corso_slug}/${r.modulo_file}`] = !!r.visto;
      });
      // Con dipendente noto vale il dato centrale: niente contaminazione
      // dal progresso locale di un altro corsista sullo stesso dispositivo.
      setProgress(central);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(central));
      setCentralStatus(`Avanzamento salvato centralmente per ${activeTracking.workerName}.`);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabaseClient, activeTracking?.workerId]);

  const saveCentralProgress = async (
    targetCourse: VideoCourse,
    mod: VideoModule,
    seen: boolean,
    nextProgress: Progress,
  ) => {
    if (!supabaseClient || !activeTracking) return;
    const now = new Date().toISOString();
    const seenInCourse = targetCourse.modules.filter(
      (m) => nextProgress[`${targetCourse.slug}/${m.file}`],
    ).length;
    const completed = seen && seenInCourse === targetCourse.modules.length;

    const { data: existing } = await supabaseClient
      .from('avanzamento_videocorsi')
      .select('iniziato_il')
      .eq('lavoratore_id', activeTracking.workerId)
      .eq('corso_slug', targetCourse.slug)
      .eq('modulo_file', mod.file)
      .maybeSingle();

    const { error } = await supabaseClient
      .from('avanzamento_videocorsi')
      .upsert(
        {
          lavoratore_id: activeTracking.workerId,
          azienda_id: activeTracking.companyId,
          corso_slug: targetCourse.slug,
          corso_titolo: targetCourse.title,
          modulo_file: mod.file,
          modulo_titolo: mod.title,
          visto: seen,
          iniziato_il: existing?.iniziato_il || (seen ? now : null),
          visto_il: seen ? now : null,
          completato_il: completed ? now : null,
          aggiornato_il: now,
        },
        { onConflict: 'lavoratore_id,corso_slug,modulo_file' },
      );

    if (error) {
      setCentralStatus('Avanzamento centrale non salvato: manca la tabella Supabase avanzamento_videocorsi.');
      return;
    }

    // Data di completamento coerente su tutti i moduli del corso;
    // se un modulo viene deselezionato, il completamento viene annullato.
    await supabaseClient
      .from('avanzamento_videocorsi')
      .update({ completato_il: completed ? now : null, aggiornato_il: now })
      .eq('lavoratore_id', activeTracking.workerId)
      .eq('corso_slug', targetCourse.slug);

    if (completed) {
      const msg = await archiveReportAutomatically(supabaseClient, activeTracking, targetCourse, now);
      setCentralStatus(`Corso completato per ${activeTracking.workerName}. ${msg}`);
      setShowReport(true);
    } else {
      setCentralStatus(`Avanzamento salvato centralmente per ${activeTracking.workerName}.`);
    }
  };

  const watchKey = (mod: VideoModule) => `${activeTracking?.workerId || 'anon'}/${course.slug}/${mod.file}`;
  const markSeen = (mod: VideoModule) => {
    const key = `${course.slug}/${mod.file}`;
    if (progress[key]) return;
    const next = { ...progress, [key]: true };
    setProgress(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    void saveCentralProgress(course, mod, true, next);
  };
  const persistWatch = (mod: VideoModule, state: WatchState) => {
    setWatch((prev) => { const next={...prev,[watchKey(mod)]:state}; localStorage.setItem(WATCH_KEY, JSON.stringify(next)); return next; });
  };
  const currentWatch = (): WatchState => (current ? watch[watchKey(current)] : undefined) || { intervals: [], maxWatched: 0, duration: 0 };
  const applyPlaybackRate = (rate: 1 | 2) => {
    setPlaybackRate(rate);
    const v=videoRef.current;
    if (v) v.playbackRate=rate;
  };
  const handleLoaded = () => {
    const v=videoRef.current; if(!v||!current) return;
    v.playbackRate=playbackRate;
    const st=currentWatch(); const duration=v.duration||st.duration||0;
    persistWatch(current,{...st,duration});
    const resume=Math.min(st.maxWatched, Math.max(0,duration-3));
    if (resume>3 && !progress[`${course.slug}/${current.file}`]) { v.currentTime=resume; lastTimeRef.current=resume; }
    else lastTimeRef.current=v.currentTime||0;
  };
  const handleSeeking = () => {
    const v=videoRef.current; if(!v||!current) return;
    if (progress[`${course.slug}/${current.file}`]) return; // già visto: libero
    const st=currentWatch();
    if (v.currentTime > st.maxWatched + 2) {
      v.currentTime=st.maxWatched; lastTimeRef.current=st.maxWatched;
      setSeekNotice('Non è possibile saltare in avanti: il modulo va guardato integralmente. Puoi riavvolgere e rivedere le parti già viste.');
    }
  };
  const handleTimeUpdate = () => {
    const v=videoRef.current; if(!v||!current||v.seeking) return;
    const t=v.currentTime; const last=lastTimeRef.current; const delta=t-last;
    lastTimeRef.current=t;
    if (v.paused || document.hidden || delta<=0 || delta>1.5*Math.max(1,v.playbackRate)) return;
    const st=currentWatch(); const duration=v.duration||st.duration||0;
    const intervals=addInterval(st.intervals,last,t);
    const next:WatchState={intervals,maxWatched:Math.max(st.maxWatched,t),duration};
    const now=Date.now();
    if (now-lastSaveRef.current>2000) { lastSaveRef.current=now; persistWatch(current,next); }
    else setWatch((prev)=>({...prev,[watchKey(current)]:next}));
    if (duration>0 && coverageSeconds(intervals) >= SEEN_THRESHOLD*duration) markSeen(current);
  };
  const handleEnded = () => {
    const v=videoRef.current; if(!v||!current) return;
    const st=currentWatch(); const duration=v.duration||st.duration||0;
    persistWatch(current,{...st,duration});
    if (duration>0 && coverageSeconds(st.intervals) >= SEEN_THRESHOLD*duration) { markSeen(current); return; }
    const gap=firstGap(st.intervals,duration);
    setSeekNotice('Modulo non ancora completo: mancano parti non guardate. Il video riparte dal primo punto da guardare.');
    v.currentTime=gap; lastTimeRef.current=gap;
  };
  useEffect(()=>{
    const onVis=()=>{ if(document.hidden) videoRef.current?.pause(); };
    document.addEventListener('visibilitychange',onVis);
    return ()=>document.removeEventListener('visibilitychange',onVis);
  },[]);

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
          per avviare la riproduzione; i moduli visti aggiornano
          l'avanzamento nella scheda del dipendente.
        </p>
      </div>

      {!tracking && trackingCandidates.length > 0 && (
        <label className="block text-xs font-semibold text-slate-600">
          Dipendente che sta seguendo il videocorso
          <select
            value={selectedWorkerId}
            onChange={(e) => setSelectedWorkerId(e.target.value)}
            className="mt-1 block w-full max-w-md border border-slate-300 rounded-lg px-3 py-2 text-sm font-normal bg-white"
          >
            <option value="">Seleziona il dipendente</option>
            {trackingCandidates.map((c) => (
              <option key={c.workerId} value={c.workerId}>{c.workerName}</option>
            ))}
          </select>
        </label>
      )}

      {centralStatus && (
        <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
          {centralStatus}
        </div>
      )}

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
        <ReportFineCorso course={course} onClose={() => setShowReport(false)} initialNome={activeTracking?.workerName || ''} initialAzienda={activeTracking?.companyName || ''} />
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
            <>
            <video
              ref={videoRef}
              key={videoUrl}
              src={videoUrl}
              controls
              controlsList="nodownload noplaybackrate"
              disablePictureInPicture
              playsInline
              preload="metadata"
              className="w-full max-w-3xl rounded-xl bg-black"
              onError={() => setVideoError(true)}
              onLoadedMetadata={handleLoaded}
              onSeeking={handleSeeking}
              onTimeUpdate={handleTimeUpdate}
              onRateChange={() => { const v=videoRef.current; if (!v) return; if (v.playbackRate>2) v.playbackRate=2; else if (v.playbackRate!==1 && v.playbackRate!==2) v.playbackRate=playbackRate; else if (v.playbackRate!==playbackRate) setPlaybackRate(v.playbackRate as 1 | 2); }}
              onPause={() => { if (current) persistWatch(current, currentWatch()); }}
              onEnded={handleEnded}
            />
            <div className="flex items-center gap-2" aria-label="Velocità di riproduzione">
              <span className="text-xs font-semibold text-slate-600">Velocità</span>
              {([1, 2] as const).map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => applyPlaybackRate(rate)}
                  aria-pressed={playbackRate===rate}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${playbackRate===rate ? 'bg-blue-800 text-white border-blue-800' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'}`}
                >
                  {rate}x
                </button>
              ))}
              <span className="text-[11px] text-slate-500">massimo 2x</span>
            </div>
            <p className="text-[11px] text-slate-500">Il modulo si segna visto solo dopo aver guardato almeno il 95% del video (velocità 1x o 2x, massimo 2x): non si può saltare in avanti, si può riavvolgere. L'avanzamento viene salvato e ripreso.</p>
            {seekNotice && <div className="bg-amber-50 border border-amber-200 text-amber-900 text-xs rounded-lg px-3 py-2">{seekNotice}</div>}
            </>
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
                  setSeekNotice('');
                  lastTimeRef.current=0;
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
              <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border shrink-0 ${seen ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : 'bg-white text-slate-600 border-slate-300'}`} title="Il modulo si segna visto automaticamente dopo aver guardato almeno il 95% del video">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {seen ? 'Visto' : (()=>{ const st=watch[`${activeTracking?.workerId||'anon'}/${course.slug}/${mod.file}`]; const pct=st&&st.duration>0?Math.min(100,Math.round(coverageSeconds(st.intervals)/st.duration*100)):0; return pct>0?`Guardato ${pct}%`:'Da guardare'; })()}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
