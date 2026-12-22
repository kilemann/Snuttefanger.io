import { randomUUID } from 'node:crypto';
import type { Job, JobKind, JobProgress } from '../../shared/types';

export interface JobHandle {
  /** Løses med resultat, eller avvises med en feil som kan vises til brukeren. */
  done: Promise<{ outputPath?: string; note?: string; warning?: string }>;
  stop(): void;
}

export interface JobRunner<P> {
  /** onTitle: kjøreren kan gi jobben en bedre tittel underveis, for eksempel videoens navn. */
  start(payload: P, job: Readonly<Job>, onProgress: (p: JobProgress) => void, onTitle?: (title: string) => void): JobHandle;
  /** Rydder delfiler etter avbrutt jobb. Kalles ikke ved pause. */
  cleanup?(job: Readonly<Job>, payload: P): Promise<void>;
}

/** En jobb slik den lagres på disk. */
export interface SavedJob { job: Job; payload: unknown }

const EMPTY: JobProgress = { percent: null, speedBps: null, etaSeconds: null, totalBytes: null };

interface Entry { job: Job; kind: JobKind; payload: unknown; handle?: JobHandle; intent?: 'pause' | 'cancel'; }

export class JobQueue {
  private entries = new Map<string, Entry>();
  private runners: Partial<Record<JobKind, JobRunner<any>>> = {};
  private limits: Record<JobKind, number> = { download: 3, export: 1, join: 1, tv: 1, subs: 1 };

  /** onPersist kalles når noe som skal huskes er endret, altså ikke ved ren fremdrift. */
  constructor(private readonly onChange: (jobs: Job[]) => void, private readonly onPersist: () => void = () => {}) {}

  register<P>(kind: JobKind, runner: JobRunner<P>): void { this.runners[kind] = runner; }

  setLimit(kind: JobKind, limit: number): void {
    this.limits[kind] = Math.max(1, Math.floor(limit));
    this.pump();
  }

  list(): Job[] { return [...this.entries.values()].map((e) => ({ ...e.job })).reverse(); }

  enqueue<P>(kind: JobKind, title: string, payload: P): string {
    const id = randomUUID();
    const job: Job = { id, kind, title, status: 'queued', progress: { ...EMPTY }, createdAt: Date.now() };
    this.entries.set(id, { job, kind, payload });
    this.changed();
    this.pump();
    return id;
  }

  pause(id: string): void {
    const e = this.entries.get(id);
    if (!e) return;
    if (e.job.status === 'queued') { e.job.status = 'paused'; this.changed(); return; }
    if (e.job.status === 'running' && e.kind === 'download') { e.intent = 'pause'; e.handle?.stop(); }
  }

  resume(id: string): void {
    const e = this.entries.get(id);
    if (e?.job.status !== 'paused') return;
    e.job.status = 'queued';
    this.changed();
    this.pump();
  }

  cancel(id: string): void {
    const e = this.entries.get(id);
    if (!e) return;
    if (e.job.status === 'running') { e.intent = 'cancel'; e.handle?.stop(); return; }
    if (e.job.status === 'queued' || e.job.status === 'paused') {
      e.job.status = 'canceled';
      this.changed();
      this.cleanup(e);
    }
  }

  retry(id: string): void {
    const e = this.entries.get(id);
    if (e?.job.status !== 'failed' && e?.job.status !== 'canceled') return;
    this.reset(e);
    this.changed();
    this.pump();
  }

  remove(id: string): void {
    const e = this.entries.get(id);
    if (!e || e.job.status === 'running' || e.job.status === 'queued') return;
    this.entries.delete(id);
    if (e.job.status === 'paused' || e.job.status === 'failed') this.cleanup(e);
    this.changed();
  }

  /** Fjerner ferdige og avbrutte jobber fra listen. Feilede blir stående. */
  clearFinished(): void {
    for (const [id, e] of this.entries) if (e.job.status === 'done' || e.job.status === 'canceled') this.entries.delete(id);
    this.changed();
  }

  retryFailed(): void {
    for (const e of this.entries.values()) if (e.job.status === 'failed') this.reset(e);
    this.changed();
    this.pump();
  }

  resumeAll(): void {
    for (const e of this.entries.values()) if (e.job.status === 'paused') e.job.status = 'queued';
    this.changed();
    this.pump();
  }

  /** De som venter avbrytes først, så ingen av dem starter når de som kjører stopper. */
  cancelAll(): void {
    const waiting = [...this.entries.values()].filter((e) => e.job.status === 'queued' || e.job.status === 'paused');
    for (const e of waiting) { e.job.status = 'canceled'; this.cleanup(e); }
    for (const e of this.entries.values()) if (e.job.status === 'running') { e.intent = 'cancel'; e.handle?.stop(); }
    this.changed();
  }

  /** Køen med det som trengs for å kjøre jobbene igjen, eldste først. */
  snapshot(): SavedJob[] { return [...this.entries.values()].map((e) => ({ job: { ...e.job }, payload: e.payload })); }

  /** Legger inn køen fra forrige gang. Det som kjørte eller ventet, blir pauset, så brukeren velger når det fortsetter. */
  restore(saved: SavedJob[]): void {
    for (const { job, payload } of saved) {
      const interrupted = job.status === 'running' || job.status === 'queued';
      const keepProgress = job.kind === 'download' && job.status !== 'queued';
      this.entries.set(job.id, {
        kind: job.kind, payload,
        job: {
          ...job, status: interrupted ? 'paused' : job.status, restored: interrupted || job.restored,
          progress: { ...EMPTY, ...(keepProgress || !interrupted ? job.progress : {}), speedBps: null, etaSeconds: null },
        },
      });
    }
    this.changed();
  }

  /** Stopper alt og venter til jobbene har ryddet etter seg, men ikke lenger enn timeoutMs. */
  async stopAll(timeoutMs = 4000): Promise<void> {
    this.closing = true;
    const running = [...this.entries.values()].flatMap((e) => (e.handle ? [e.handle] : []));
    for (const h of running) h.stop();
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([Promise.allSettled(running.map((h) => h.done)), new Promise((r) => { timer = setTimeout(r, timeoutMs); })]);
    clearTimeout(timer);
  }

  private closing = false;

  private cleanup(e: Entry): void { void this.runners[e.kind]?.cleanup?.(e.job, e.payload); }

  private reset(e: Entry): void {
    Object.assign(e.job, { status: 'queued', progress: { ...EMPTY }, error: undefined, note: undefined, warning: undefined, restored: undefined });
  }

  private changed(): void { this.onChange(this.list()); this.onPersist(); }

  private pump(): void {
    if (this.closing) return;
    for (const e of this.entries.values()) {
      if (e.job.status !== 'queued') continue;
      const running = [...this.entries.values()].filter((o) => o.kind === e.kind && o.job.status === 'running').length;
      if (running < this.limits[e.kind]) this.run(e);
    }
  }

  private run(e: Entry): void {
    const runner = this.runners[e.kind];
    if (!runner) throw new Error(`No runner for ${e.kind}`);
    e.job.status = 'running';
    e.job.restored = undefined;
    e.intent = undefined;
    this.changed();
    let last = 0;
    let handle: JobHandle;
    try {
      handle = runner.start(e.payload, e.job, (progress) => {
        e.job.progress = progress;
        const now = Date.now();
        if (now - last > 200) { last = now; this.onChange(this.list()); }
      }, (title) => {
        if (title && title !== e.job.title) { e.job.title = title; this.changed(); }
      });
    } catch (err) {
      this.finishFailed(e, err);
      return;
    }
    e.handle = handle;
    handle.done.then((result) => {
      if (e.intent) return this.finishStopped(e);
      e.job.status = 'done';
      e.job.outputPath = result.outputPath;
      e.job.note = result.note;
      e.job.warning = result.warning;
      e.job.progress = { ...EMPTY, percent: 100, totalBytes: e.job.progress.totalBytes };
      e.handle = undefined;
      this.changed();
      this.pump();
    }, (err) => {
      if (e.intent) return this.finishStopped(e);
      this.finishFailed(e, err);
    });
  }

  private finishStopped(e: Entry): void {
    e.handle = undefined;
    e.job.status = e.intent === 'pause' ? 'paused' : 'canceled';
    e.job.progress = { ...e.job.progress, speedBps: null, etaSeconds: null };
    if (e.intent === 'cancel') e.job.progress = { ...EMPTY };
    const wasCancel = e.intent === 'cancel';
    e.intent = undefined;
    this.changed();
    if (wasCancel) this.cleanup(e);
    this.pump();
  }

  private finishFailed(e: Entry, err: unknown): void {
    e.handle = undefined;
    e.job.status = 'failed';
    e.job.error = err instanceof Error ? err.message : String(err);
    e.job.progress = { ...e.job.progress, speedBps: null, etaSeconds: null };
    this.changed();
    this.pump();
  }
}
