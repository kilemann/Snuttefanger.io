import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { TextKey } from '../shared/i18n';
import type { Job, OpenedMedia, Settings, SnuttApi, UpdateInfo } from '../shared/types';
import { ytDlpAgeDays } from '../shared/versions';
import { setLanguage, t, tm } from './i18n';
import { ConvertView } from './views/ConvertView';
import { DownloadView } from './views/DownloadView';
import { EditorView } from './views/EditorView';
import { InfoDialog } from './views/InfoDialog';
import { NO_EFFECTS } from '../shared/types';
import { JoinView, type JoinState } from './views/JoinView';
import { QueueView } from './views/QueueView';
import { SettingsView } from './views/SettingsView';

declare global { interface Window { snutt: SnuttApi; } }
const api = window.snutt;
/** yt-dlp eldre enn dette gir en påminnelse. YouTube endrer seg ofte. */
const YTDLP_MAX_AGE = 30;

export type View = 'download' | 'editor' | 'join' | 'convert' | 'queue' | 'settings';
const NAV: { id: View; label: TextKey }[] = [
  { id: 'download', label: 'nav.download' }, { id: 'editor', label: 'nav.cut' }, { id: 'join', label: 'nav.join' }, { id: 'convert', label: 'nav.convert' },
  { id: 'queue', label: 'nav.queue' }, { id: 'settings', label: 'nav.settings' },
];

function App() {
  const [view, setView] = useState<View>('download');
  const [jobs, setJobs] = useState<Job[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [media, setMedia] = useState<OpenedMedia | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [toolsMissing, setToolsMissing] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  // Skjøt-listen og valgene ligger her, så de overlever bytte mellom menyene.
  const [joinState, setJoinState] = useState<JoinState>({ items: [], format: null, effects: { ...NO_EFFECTS } });
  const joinItems = joinState.items;
  const setJoinItems = (f: (old: JoinState['items']) => JoinState['items']) => setJoinState((s) => ({ ...s, items: f(s.items) }));
  const addToJoin = (path: string) => {
    setJoinItems((old) => [...old, { path }]);
    api.probeMedia(path).then(
      (info) => setJoinItems((old) => old.map((it) => (it.path === path && !it.info ? { ...it, info } : it))),
      (e) => setJoinItems((old) => old.map((it) => (it.path === path && !it.info ? { ...it, error: cleanError(e) } : it))),
    );
  };

  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [ytDlpAge, setYtDlpAge] = useState<number | null>(null);
  const [ytDlpBusy, setYtDlpBusy] = useState(false);
  // Klipp som er sendt til Skjøt, i klippenes rekkefølge. De legges til når jobbene er ferdige.
  const [pendingJoin, setPendingJoin] = useState<string[]>([]);
  const [joinFailed, setJoinFailed] = useState(0);
  // Hurtig nedlastinger som skal åpnes i Klipp når de er ferdige.
  const [openWhenDone, setOpenWhenDone] = useState<string[]>([]);

  // Avslåing er satt i gang av Windows: vis det med en knapp som avbryter.
  const [hideRestored, setHideRestored] = useState(false);
  const [shutdownPending, setShutdownPending] = useState(false);
  useEffect(() => api.onShutdown((s) => setShutdownPending(s.pending)), []);
  const refreshTools = async () => {
    const tools = await api.getTools();
    setToolsMissing(tools.some((tool) => tool.name !== 'deno' && !tool.version));
    const yt = tools.find((tool) => tool.name === 'ytDlp');
    setYtDlpAge(yt && yt.source !== 'custom' ? ytDlpAgeDays(yt.version) : null);
  };

  useEffect(() => {
    void api.getSettings().then((s) => {
      setSettings(s);
      if (s.checkUpdates) void api.checkUpdate().then(setUpdate);
    });
    void api.getJobs().then(setJobs);
    void refreshTools();
    // yt-dlp kan bli oppdatert i bakgrunnen ved oppstart. Da forsvinner varselet om gammel versjon.
    const offTools = api.onToolsChanged(() => { void refreshTools(); });
    const offJobs = api.onJobs(setJobs);
    return () => { offJobs(); offTools(); };
  }, []);

  useEffect(() => {
    if (pendingJoin.length === 0) return;
    const mine = pendingJoin.map((id) => jobs.find((j) => j.id === id));
    if (mine.some((j) => !j || ['queued', 'running', 'paused'].includes(j.status))) return;
    const done = mine.filter((j) => j?.status === 'done' && j.outputPath);
    for (const j of done) addToJoin(j!.outputPath!);
    setJoinFailed(mine.length - done.length);
    setPendingJoin([]);
  }, [jobs, pendingJoin]);

  useEffect(() => {
    if (openWhenDone.length === 0) return;
    const finished = openWhenDone.map((id) => jobs.find((j) => j.id === id)).filter((j) => j && ['done', 'failed', 'canceled'].includes(j.status));
    if (finished.length === 0) return;
    setOpenWhenDone((old) => old.filter((id) => !finished.some((j) => j!.id === id)));
    // Er flere ferdige samtidig, åpnes den siste som ble limt inn.
    const last = finished.filter((j) => j!.status === 'done' && j!.outputPath).at(-1);
    if (last) void openMedia(last.outputPath!);
  }, [jobs, openWhenDone]);

  const sendToJoin = (ids: string[]) => {
    setJoinFailed(0);
    setPendingJoin(ids);
    setView('join');
  };
  const updateYtDlp = async () => {
    setYtDlpBusy(true);
    try { await api.updateYtDlp(); } catch { /* feilen vises under Innstillinger */ }
    finally { setYtDlpBusy(false); void refreshTools(); }
  };

  // Bytter til Klipp først når den nye filen er lest, så forrige fil ikke vises et øyeblikk.
  const openMedia = async (path: string) => {
    setMediaError(null);
    try { setMedia(await api.openMedia(path)); }
    catch (e) { setMediaError(cleanError(e)); }
    setView('editor');
  };

  const active = jobs.filter((j) => j.status === 'running' || j.status === 'queued').length;
  const restored = jobs.filter((j) => j.restored && j.status === 'paused').length;
  if (!settings) return null;
  setLanguage(settings.language);
  document.documentElement.dataset.skin = settings.skin;

  return (
    <div className="app">
      <nav className="side" aria-label={t('app.menu')}>
        <div className="brand-row">
          <div className="brand">Snuttefanger</div>
          <div className="ver">v{api.version}</div>
          <button className="infobtn" aria-label={t('app.about')} title={t('app.about')} onClick={() => setInfoOpen(true)}>i</button>
        </div>
        {NAV.map((n) => (
          <button key={n.id} data-nav={n.id} aria-current={view === n.id ? 'page' : undefined} onClick={() => setView(n.id)}>
            <span className="nav-label">{t(n.label)}</span>{n.id === 'queue' && active > 0 && <span className="count">{active}</span>}
          </button>
        ))}
      </nav>
      <main className="main">
        {update?.newer && settings.checkUpdates && update.latest !== settings.dismissedVersion && (
          <div className="banner row" role="status">
            <div className="grow">{t('upd.new', { v: `v${update.latest}`, cur: `v${api.version}` })}</div>
            <button className="btn primary" onClick={() => api.openDownloadPage()}>{t('upd.download')}</button>
            <button className="btn" onClick={async () => setSettings(await api.saveSettings({ dismissedVersion: update.latest }))}>{t('upd.later')}</button>
          </div>
        )}
        {restored > 0 && !hideRestored && view !== 'queue' && (
          <div className="banner row" role="status">
            <div className="grow">{t('q.restored', { n: restored })}</div>
            <button className="btn primary" onClick={() => { setView('queue'); void api.resumeAllJobs(); }}>{t('q.resume')}</button>
            <button className="btn" onClick={() => setView('queue')}>{t('q.seeQueue')}</button>
            <button className="btn" onClick={() => setHideRestored(true)}>{t('upd.later')}</button>
          </div>
        )}
        {shutdownPending && (
          <div className="banner row" role="alert">
            <div className="grow">{t('q.shutdownPending')}</div>
            <button className="btn primary" onClick={() => api.cancelShutdown()}>{t('q.shutdownCancel')}</button>
          </div>
        )}
        {!toolsMissing && ytDlpAge !== null && ytDlpAge > YTDLP_MAX_AGE && view === 'download' && (
          <div className="banner row" role="status">
            <div className="grow">{t('upd.ytdlpOld', { d: String(ytDlpAge) })}</div>
            <button className="btn primary" disabled={ytDlpBusy} onClick={updateYtDlp}>{ytDlpBusy ? t('upd.updating') : t('set.update')}</button>
            <button className="btn" onClick={() => setYtDlpAge(null)}>{t('upd.later')}</button>
          </div>
        )}
        {toolsMissing && view !== 'settings' && (
          <div className="banner row">
            <div className="grow">{t('app.toolsBanner')}</div>
            <button className="btn primary" onClick={() => setView('settings')}>{t('app.goToTools')}</button>
          </div>
        )}
        {view === 'download' && <DownloadView settings={settings} onQueued={() => setView('queue')} onSettings={setSettings} onOpenWhenDone={(id) => setOpenWhenDone((old) => [...old, id])} onGoSettings={() => setView('settings')} />}
        {view === 'editor' && <EditorView media={media} error={mediaError} onOpen={openMedia} onQueued={() => setView('queue')} onSendToJoin={sendToJoin} />}
        {view === 'join' && <JoinView state={joinState} setState={setJoinState} onQueued={() => setView('queue')} pending={pendingJoin.length} failed={joinFailed}
          joinDir={settings.joinDir} onGoSettings={() => setView('settings')} />}
        {view === 'convert' && <ConvertView settings={settings} onQueued={() => setView('queue')} onGoSettings={() => setView('settings')} />}
        {view === 'queue' && <QueueView jobs={jobs} onOpen={openMedia} onAddToJoin={addToJoin} joinPaths={joinItems.map((it) => it.path)} />}
        {view === 'settings' && <SettingsView settings={settings} onChange={setSettings} onToolsChanged={refreshTools} />}
      </main>
      {infoOpen && <InfoDialog version={api.version} onClose={() => setInfoOpen(false)} />}
    </div>
  );
}

export function cleanError(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  return tm(m.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
}

createRoot(document.getElementById('root')!).render(<App />);
