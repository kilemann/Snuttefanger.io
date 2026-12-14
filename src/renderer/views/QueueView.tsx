import type { TextKey } from '../../shared/i18n';
import { useEffect, useState } from 'react';
import type { Job } from '../../shared/types';
import { formatBytes, formatEta } from '../format';
import { t, tm } from '../i18n';

const api = window.snutt;
const STATUS: Record<Job['status'], TextKey> = {
  queued: 'q.queued', running: 'q.running', paused: 'q.paused', done: 'q.done', failed: 'q.failed', canceled: 'q.canceled',
};

function detail(job: Job): string {
  const p = job.progress;
  const parts = [
    p.percent != null ? `${Math.floor(p.percent)} %` : null,
    p.totalBytes ? formatBytes(p.totalBytes) : null,
    p.speedBps ? `${formatBytes(p.speedBps)}/s` : null,
    formatEta(p.etaSeconds) || null,
  ];
  return parts.filter(Boolean).join(', ');
}

const AUDIO_EXT = /\.(mp3|m4a|opus|ogg|flac|wav|aac|mka)$/i;

export function QueueView({ jobs, onOpen, onAddToJoin, joinPaths }: { jobs: Job[]; onOpen(path: string): void; onAddToJoin(path: string): void; joinPaths: string[] }) {
  const [shutdown, setShutdown] = useState(false);
  useEffect(() => {
    void api.isShutdownArmed().then(setShutdown);
    return api.onShutdownArmed(setShutdown);
  }, []);
  const active = jobs.some((j) => j.status === 'running' || j.status === 'queued');
  return (
    <div className="narrow">
      <h1>{t('q.title')}</h1>
      {(active || shutdown) && (
        <label className="row small" style={{ marginBottom: 12 }}>
          <input type="checkbox" checked={shutdown} onChange={async (e) => setShutdown(await api.armShutdown(e.target.checked))} />
          {t('q.shutdown')}
        </label>
      )}
      {jobs.length === 0 && <p className="muted">{t('q.empty')}</p>}
      {jobs.map((job) => (
        <div className="job" key={job.id} data-status={job.status}>
          <div className="job-head">
            <div className="job-title">{tm(job.title)}</div>
            <div className={job.status === 'failed' ? 'error' : job.status === 'done' ? 'ok' : 'muted'}>{t(STATUS[job.status])}</div>
          </div>
          {(job.status === 'running' || job.status === 'paused') && (
            <>
              <div className={`meter ${job.progress.percent == null ? 'unknown' : ''}`}>
                <div style={job.progress.percent != null ? { width: `${job.progress.percent}%` } : undefined} />
              </div>
              <div className="muted small num">{detail(job)}</div>
            </>
          )}
          {job.error && <p className="error small" style={{ marginTop: 6 }}>{tm(job.error)}</p>}
          {job.note && <p className="muted small" style={{ marginTop: 6 }}>{tm(job.note)}</p>}
          <div className="job-actions">
            {job.status === 'done' && job.outputPath && (
              <>
                {!/\.srt$/i.test(job.outputPath) && <button className="btn" onClick={() => onOpen(job.outputPath!)}>{t('q.open')}</button>}
                <button className="btn" onClick={() => api.showInFolder(job.outputPath!)}>{t('q.show')}</button>
                {AUDIO_EXT.test(job.outputPath) && (joinPaths.includes(job.outputPath)
                  ? <span className="ok small" style={{ alignSelf: 'center' }}>{t('join.added')}</span>
                  : <button className="btn" onClick={() => onAddToJoin(job.outputPath!)}>{t('q.addToJoin')}</button>)}
              </>
            )}
            {job.kind === 'download' && (job.status === 'running' || job.status === 'queued') && <button className="btn" onClick={() => api.pauseJob(job.id)}>{t('q.pause')}</button>}
            {job.status === 'paused' && <button className="btn" onClick={() => api.resumeJob(job.id)}>{t('q.resume')}</button>}
            {(job.status === 'failed' || job.status === 'canceled') && <button className="btn" onClick={() => api.retryJob(job.id)}>{t('q.retry')}</button>}
            {['running', 'queued', 'paused'].includes(job.status) && <button className="btn" onClick={() => api.cancelJob(job.id)}>{t('q.cancel')}</button>}
            {!['running', 'queued'].includes(job.status) && <button className="btn" onClick={() => api.removeJob(job.id)}>{t('q.remove')}</button>}
          </div>
        </div>
      ))}
    </div>
  );
}
