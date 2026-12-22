// Køen på disk, så den overlever at appen lukkes eller maskinen starter på nytt.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { SavedJob } from './JobQueue';

/** Ferdige, feilede og avbrutte jobber som huskes. Jobber som venter, huskes alltid. */
export const MAX_FINISHED = 200;
const DELAY_MS = 400;
const KINDS = ['download', 'export', 'join', 'tv', 'subs'];
const STATUSES = ['queued', 'running', 'paused', 'done', 'failed', 'canceled'];

function isSavedJob(v: any): v is SavedJob {
  return !!v && typeof v === 'object' && !!v.payload && typeof v.payload === 'object' && !!v.job && typeof v.job.id === 'string' && /^[\w-]+$/.test(v.job.id)
    && typeof v.job.title === 'string' && KINDS.includes(v.job.kind) && STATUSES.includes(v.job.status);
}

export function trimFinished(jobs: SavedJob[], max = MAX_FINISHED): SavedJob[] {
  const finished = jobs.filter((s) => ['done', 'failed', 'canceled'].includes(s.job.status));
  const drop = new Set(finished.slice(0, Math.max(0, finished.length - max)));
  return jobs.filter((s) => !drop.has(s));
}

export class QueueStore {
  private readonly file: string;
  private timer: NodeJS.Timeout | null = null;
  private closed = false;

  constructor(dir: string, private readonly snapshot: () => SavedJob[]) { this.file = join(dir, 'queue.json'); }

  load(): SavedJob[] {
    try {
      const data = JSON.parse(readFileSync(this.file, 'utf8'));
      return Array.isArray(data?.jobs) ? data.jobs.filter(isSavedJob) : [];
    } catch { return []; } // første oppstart eller skadet fil
  }

  /** Lagrer om litt, så mange endringer på en gang gir én skriving. */
  schedule(): void {
    if (this.closed || this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; this.write(); }, DELAY_MS);
  }

  /** Lagrer køen slik den er nå, og ingenting etterpå. Kalles før jobbene stoppes når appen avsluttes. */
  close(): void {
    if (this.closed) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.closed = true;
    this.write();
  }

  private write(): void {
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      writeFileSync(tmp, JSON.stringify({ version: 1, jobs: trimFinished(this.snapshot()) }));
      renameSync(tmp, this.file);
    } catch { /* Full disk eller låst fil skal ikke stoppe jobbene. Neste endring prøver igjen. */ }
  }
}
