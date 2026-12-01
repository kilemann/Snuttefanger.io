import { useEffect, useState, type DragEvent, type ReactNode } from 'react';
import type { TextKey } from '../../shared/i18n';
import type { Settings, SubtitleStatus } from '../../shared/types';
import { cleanError } from '../main';
import { t } from '../i18n';

const api = window.snutt;

/** Konverter: gjør mange filer TV-vennlige, eller lag engelske undertekster. Filene velges eller slippes på kortet. */
export function ConvertView({ settings, onQueued, onGoSettings }: { settings: Settings; onQueued(): void; onGoSettings(): void }) {
  const [subs, setSubs] = useState<SubtitleStatus | null>(null);
  useEffect(() => { void api.getSubtitleStatus().then(setSubs); }, []);
  const model = subs?.models.find((m) => m.name === settings.whisperModel);

  return (
    <div className="narrow">
      <h1>{t('conv.title')}</h1>
      <Card id="tv" accent="cv-tv" title={t('conv.tvTitle')} desc={t('cut.tvManyTip')} button={t('conv.tvButton')}
        start={(paths) => api.startTv(paths)} onQueued={onQueued}>
        <p className="muted small folder-info">
          {t('conv.quality')} <code>{t(`tvq.${settings.tvQuality}` as TextKey)}</code>.{' '}
          <button className="linkbtn" onClick={onGoSettings}>{t('dl.changeInSettings')}</button>
        </p>
      </Card>
      <Card id="subs" accent="cv-subs" title={t('conv.subsTitle')} desc={t('cut.subsTip')} button={t('conv.subsButton')}
        start={(paths) => api.startSubtitles(paths)} onQueued={onQueued}
        disabled={subs !== null && !subs.available} >
        {subs && !subs.available && <p className="error small">{t('set.subsMissing')}</p>}
        <p className="muted small folder-info">
          {t('conv.model')} <code>{t(`model.${settings.whisperModel}` as TextKey)}</code>
          {model && !model.downloaded ? `, ${t('conv.modelFirst')}` : ''}.{' '}
          <button className="linkbtn" onClick={onGoSettings}>{t('dl.changeInSettings')}</button>
        </p>
      </Card>
    </div>
  );
}

function Card({ id, accent, title, desc, button, start, onQueued, disabled, children }: {
  id: string; accent: string; title: string; desc: string; button: string; disabled?: boolean;
  start(paths: string[]): Promise<string[]>; onQueued(): void; children?: ReactNode;
}) {
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (paths: string[]) => {
    setError(null);
    if (paths.length === 0) return;
    try { await start(paths); onQueued(); }
    catch (e) { setError(cleanError(e)); }
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault(); setOver(false);
    if (disabled) return;
    void run([...e.dataTransfer.files].map((f) => api.pathForFile(f)).filter(Boolean));
  };
  return (
    <section className={`quick dl-card ${accent} ${over ? 'over' : ''}`} aria-labelledby={`${id}-title`}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={onDrop}>
      <h2 id={`${id}-title`}>{title}</h2>
      <p className="muted small dl-desc">{desc}</p>
      <div className="row">
        <button className="btn primary" disabled={disabled} onClick={async () => run(await api.pickMediaMany())}>{button}</button>
        <span className="muted small">{t('conv.orDrop')}</span>
      </div>
      {children}
      {error && <p className="error small" role="alert">{error}</p>}
    </section>
  );
}
