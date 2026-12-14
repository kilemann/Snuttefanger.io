import type { Job } from '../../shared/types';

export interface QueueSummary { done: number; failed: number }

/**
 * Følger køen og sier fra én gang når den blir tom: ingen jobber kjører eller venter.
 * Pausede jobber regnes ikke som aktive. Oppsummeringen gjelder jobbene som var med siden køen sist var tom.
 */
export class QueueWatch {
  private busy = false;
  private batch = new Set<string>();

  constructor(private readonly onIdle: (summary: QueueSummary) => void) {}

  update(jobs: Job[]): void {
    const active = jobs.filter((j) => j.status === 'running' || j.status === 'queued');
    for (const j of active) this.batch.add(j.id);
    if (active.length > 0) { this.busy = true; return; }
    if (!this.busy) return;
    this.busy = false;
    const mine = jobs.filter((j) => this.batch.has(j.id));
    this.batch.clear();
    const summary = { done: mine.filter((j) => j.status === 'done').length, failed: mine.filter((j) => j.status === 'failed').length };
    if (summary.done + summary.failed > 0) this.onIdle(summary);
  }
}
