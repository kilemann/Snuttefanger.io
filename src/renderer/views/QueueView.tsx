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
  const [confirmCancel, setConfirmCancel] = useState(false);
  useEffect(() => {
    void api.isShutdownArmed().then(setShutdown);
    return api.onShutdownArmed(setShutdown);
  }, []);
  const active = jobs.some((j) => j.status === 'running' || j.status === 'queued');
  const count = (...s: Job['status'][]) => jobs.filter((j) => s.includes(j.status)).length;
  const paused = count('paused'), failed = count('failed'), finished = count('done', 'canceled'), waiting = count('running', 'queued', 'paused');
  useEffect(() => { if (waiting === 0) setConfirmCancel(false); }, [waiting]);
  return (
    <div className="narrow">
      <h1>{t('q.title')}</h1>
      {(active || shutdown) && (
        <label className="row small" style={{ marginBottom: 12 }}>
          <input type="checkbox" checked={shutdown} onChange={async (e) => setShutdown(await api.armShutdown(e.target.checked))} />
          {t('q.shutdown')}
        </label>
      )}
      {jobs.length > 0 && (confirmCancel ? (
        <div className="row queue-tools" role="alert">
          <span>{t('q.cancelAllAsk', { n: waiting })}</span>
          <button className="btn primary" onClick={() => { setConfirmCancel(false); void api.cancelAllJobs(); }}>{t('q.cancelAllYes')}</button>
          <button className="btn" onClick={() => setConfirmCancel(false)}>{t('q.cancelAllNo')}</button>
        </div>
      ) : (
        <div className="row queue-tools">
          {paused > 0 && <button className="btn primary" onClick={() => api.resumeAllJobs()}>{t('q.resumeAll', { n: paused })}</button>}
          {failed > 0 && <button className="btn" onClick={() => api.retryFailedJobs()}>{t('q.retryFailed', { n: failed })}</button>}
          {finished > 0 && <button className="btn" onClick={() => api.clearFinishedJobs()}>{t('q.clear', { n: finished })}</button>}
          {waiting > 1 && <button className="btn" onClick={() => setConfirmCancel(true)}>{t('q.cancelAll', { n: waiting })}</button>}
        </div>
      ))}
      {jobs.length === 0 && <p className="muted">{t('q.empty')}</p>}
      {jobs.map((job) => (
        <div className="job" key={job.id} data-status={job.status}>
          <div className="job-head">
            <div className="job-title">{tm(job.title)}</div>
            <div className={job.status === 'failed' ? 'error' : job.warning ? 'warn' : job.status === 'done' ? 'ok' : 'muted'}>{t(job.warning ? 'q.doneCheck' : STATUS[job.status])}</div>
          </div>
          {(job.status === 'running' || (job.status === 'paused' && job.progress.percent != null)) && (
            <>
              <div className={`meter ${job.progress.percent == null ? 'unknown' : ''}`}>
                <div style={job.progress.percent != null ? { width: `${job.progress.percent}%` } : undefined} />
              </div>
              <div className="muted small num">{detail(job)}</div>
            </>
          )}
          {job.error && <p className="error small" style={{ marginTop: 6 }}>{tm(job.error)}</p>}
          {job.warning && <p className="warn small" style={{ marginTop: 6 }}>{tm(job.warning)}</p>}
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
