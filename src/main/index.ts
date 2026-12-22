import { app, BrowserWindow, dialog, ipcMain, Notification, shell } from 'electron';
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { ClipProject, CutBatch, CutRequest, DownloadRequest, JoinRequest, PreviewResult, InstallState, ConvertResult, Job, Settings, SubtitleStatus, ToolName } from '../shared/types';
import { CUT_MODES, YT_SUBS, type YtSubs } from '../shared/types';
import { languageFromLocale, msg, translate } from '../shared/i18n';
import { mediaSrc, registerMediaHandler, registerSchemePrivileges } from './protocol';
import { BinaryManager } from './services/BinaryManager';
import { DownloadRunner, assertHttpUrl, fetchUrlInfo, type DownloaderDeps } from './services/DownloaderService';
import { CutRunner, MAX_CLIPS, isAudioTarget, outputExtension, safeFileName, validateCut } from './services/ExportService';
import { JobQueue } from './services/JobQueue';
import { QueueStore } from './services/QueueStore';
import { TvRunner } from './services/TvService';
import { QueueWatch } from './services/QueueWatch';
import { spawn } from 'node:child_process';
import { ytDlpAgeDays } from '../shared/versions';
import { MEDIA_EXTENSIONS, expandPaths, type TvTarget } from './services/FolderScan';
import { MODELS, SubtitleRunner, WHISPER_MODELS, isWhisperModel, whisperExe } from './services/SubtitleService';
import { JoinRunner, MAX_JOIN, joinPlan, renderJoin, sanitizeEffects, type JoinDeps, type RenderControl } from './services/JoinService';
import { ProjectStore } from './services/ProjectStore';
import { getWaveform } from './services/WaveformService';
import { DOWNLOAD_PAGE, checkForUpdate } from './services/UpdateService';
import { probeMedia } from './services/MediaProbeService';
import { stopAllProcesses } from './services/ProcessManager';
import { SettingsService } from './services/SettingsService';

// Eldre videoformater er med, så de kan gjøres TV-vennlige: DVD, videokamera, gamle mobiler og Windows Media.

registerSchemePrivileges();
if (process.env.SNUTT_USER_DATA) app.setPath('userData', process.env.SNUTT_USER_DATA);

let win: BrowserWindow | null = null;
const send = (channel: string, value: unknown) => { if (win && !win.isDestroyed()) win.webContents.send(channel, value); };

function createWindow(): void {
  win = new BrowserWindow({
    width: 1240, height: 820, minWidth: 900, minHeight: 620,
    title: 'Snuttefanger', backgroundColor: '#1c1a26', autoHideMenuBar: true,
    webPreferences: { preload: join(__dirname, '../preload/index.js'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.setMenuBarVisibility(false);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  void win.loadFile(join(__dirname, '../renderer/index.html'));
  win.on('closed', () => { win = null; });
}

/** Sekunder Windows venter før avslåing. Windows viser selv en advarsel, og «shutdown /a» avbryter. */
const SHUTDOWN_DELAY = 60;
/** yt-dlp oppdateres av seg selv når den er eldre enn dette. YouTube endres ofte. */
const YTDLP_AUTO_DAYS = 7;

app.whenReady().then(() => {
  if (process.platform === 'win32') app.setAppUserModelId('io.github.kilemann.snuttefanger');
  const data = app.getPath('userData');
  const tempRoot = join(data, 'tmp');
  mkdirSync(data, { recursive: true });
  const settings = new SettingsService(data, {
    downloadDir: join(app.getPath('videos'), 'Snuttefanger'), exportDir: '', quality: 'best', container: 'mp4', audioFormat: 'mp3',
    maxDownloads: 3, embedThumbnail: true, ytDlpPath: '', ffmpegPath: '', ffprobePath: '', denoPath: '',
    language: languageFromLocale(app.getLocale()), checkUpdates: true, dismissedVersion: '',
    quickMp3Dir: join(app.getPath('music'), 'Snuttefanger'), cutDownloadDir: join(app.getPath('videos'), 'Snuttefanger'), cutDownloadMode: 'video', joinDir: '', removeSponsors: true, notifyDone: true, autoUpdateYtDlp: true, ytSubs: 'real', tvNormalize: false, tvDir: '', tvNaming: 'suffix', tvAudioLang: 'original', whisperModel: 'small.en', subsGpu: true, subsEmbed: true, subsVad: true, tvQuality: 'better', skin: 'dark',
  });
  const binaries = new BinaryManager(join(data, 'bin'), () => settings.get(), (s: InstallState) => send('install', s));
  // Varsel når køen er ferdig, og eventuelt avslåing av PC-en (bare Windows, med Windows' egen nedtelling som kan avbrytes).
  let shutdownArmed = false;
  const watch = new QueueWatch((summary) => {
    const lang = settings.get().language;
    if (settings.get().notifyDone && Notification.isSupported() && !win?.isFocused()) {
      new Notification({
        title: translate(lang, 'notify.title'),
        body: translate(lang, summary.failed > 0 ? 'notify.bodyFailed' : 'notify.body', { done: summary.done, failed: summary.failed }),
      }).show();
    }
    if (shutdownArmed) {
      shutdownArmed = false;
      if (process.platform === 'win32') {
        spawn('shutdown', ['/s', '/t', String(SHUTDOWN_DELAY), '/c', translate(lang, 'shutdown.windows')], { windowsHide: true, detached: true, stdio: 'ignore' }).unref();
        send('shutdown', { pending: true, seconds: SHUTDOWN_DELAY });
      }
      send('shutdown-armed', false);
    }
  });
  const queue = new JobQueue((jobs: Job[]) => { send('jobs', jobs); watch.update(jobs); }, () => store.schedule());
  const store: QueueStore = new QueueStore(data, () => queue.snapshot());
  queue.setLimit('download', settings.get().maxDownloads);

  const deps: DownloaderDeps = {
    ytDlp: () => binaries.require('ytDlp'),
    tools: () => ({ ffmpeg: binaries.require('ffmpeg'), ffprobe: binaries.require('ffprobe'), deno: binaries.locate('deno').path }),
    tempRoot,
    embedThumbnail: () => settings.get().embedThumbnail,
    removeSponsors: () => settings.get().removeSponsors,
    ytSubs: () => settings.get().ytSubs,
    tvQuality: () => settings.get().tvQuality,
  };
  queue.register('download', new DownloadRunner(deps));
  const joinDeps: JoinDeps = {
    ffmpeg: () => binaries.require('ffmpeg'), ffprobe: () => binaries.require('ffprobe'), exportDir: () => settings.get().joinDir, language: () => settings.get().language,
  };
  queue.register('join', new JoinRunner(joinDeps));
  const projects = new ProjectStore(data);
  // whisper-cli ligger i resources\whisper i den pakkede appen. SNUTT_WHISPER_DIR brukes under utvikling og testing.
  const whisperDir = () => {
    const dir = process.env.SNUTT_WHISPER_DIR || (app.isPackaged ? join(process.resourcesPath, 'whisper') : '');
    return dir && existsSync(whisperExe(dir)) ? dir : null;
  };
  const modelDir = join(data, 'models');
  const subtitles = new SubtitleRunner({
    ffmpeg: () => binaries.require('ffmpeg'), ffprobe: () => binaries.require('ffprobe'), whisperDir, modelDir, tempRoot,
    model: () => settings.get().whisperModel, gpu: () => settings.get().subsGpu, embed: () => settings.get().subsEmbed, vad: () => settings.get().subsVad,
    modelSource: process.env.SNUTT_MODEL_URL || undefined,
  });
  queue.register('subs', subtitles);
  const subtitleStatus = (): SubtitleStatus => ({
    available: whisperDir() !== null,
    models: WHISPER_MODELS.map((name) => ({ name, bytes: MODELS[name].bytes, downloaded: existsSync(subtitles.modelPath(name)) })),
  });
  const tvTarget = (): TvTarget => ({ dir: settings.get().tvDir, naming: settings.get().tvNaming });
  queue.register('tv', new TvRunner({ ffmpeg: () => binaries.require('ffmpeg'), ffprobe: () => binaries.require('ffprobe'), quality: () => settings.get().tvQuality, normalize: () => settings.get().tvNormalize, target: tvTarget, audioLang: () => settings.get().tvAudioLang }));
  queue.register('export', new CutRunner({
    ffmpeg: () => binaries.require('ffmpeg'), ffprobe: () => binaries.require('ffprobe'), exportDir: () => settings.get().exportDir, language: () => settings.get().language,
    tvQuality: () => settings.get().tvQuality, audioLang: () => settings.get().tvAudioLang,
  }));
  // Køen fra forrige gang. Halve nedlastinger som hører til den, beholdes, så yt-dlp kan fortsette der den slapp.
  const saved = store.load();
  const keep = new Set(saved.filter((s) => s.job.kind === 'download' && !['done', 'canceled'].includes(s.job.status)).map((s) => s.job.id));
  if (existsSync(tempRoot)) for (const name of readdirSync(tempRoot)) if (!keep.has(name)) {
    try { rmSync(join(tempRoot, name), { recursive: true, force: true }); } catch { /* låst fil: prøves neste gang */ }
  }
  queue.restore(saved);

  const pickFolder = async (current?: string) => {
    const r = await dialog.showOpenDialog(win!, { properties: ['openDirectory', 'createDirectory'], defaultPath: current || undefined });
    return r.canceled ? null : r.filePaths[0];
  };

  ipcMain.handle('settings:get', () => settings.get());
  ipcMain.handle('settings:save', (_e, patch: Partial<Settings>) => {
    const s = settings.save(patch);
    queue.setLimit('download', s.maxDownloads);
    return s;
  });
  ipcMain.handle('dialog:folder', (_e, current?: string) => pickFolder(current));
  ipcMain.handle('dialog:tool', async () => {
    const r = await dialog.showOpenDialog(win!, { properties: ['openFile'] });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('tools:get', () => binaries.status());
  ipcMain.handle('tools:install', async () => { await binaries.install(); return binaries.status(); });
  ipcMain.handle('shutdown:arm', (_e, on: unknown) => { shutdownArmed = on === true && process.platform === 'win32'; return shutdownArmed; });
  ipcMain.handle('shutdown:armed', () => shutdownArmed);
  ipcMain.handle('shutdown:cancel', () => {
    if (process.platform === 'win32') spawn('shutdown', ['/a'], { windowsHide: true, detached: true, stdio: 'ignore' }).unref();
    send('shutdown', { pending: false, seconds: 0 });
  });
  ipcMain.handle('tools:update-ytdlp', async () => { await binaries.install(['ytDlp' as ToolName]); return binaries.status(); });
  // yt-dlp oppdateres av seg selv ved oppstart når den er gammel. Nedlastinger venter til den nye er på plass.
  let ytDlpUpdate: Promise<void> | null = null;
  const autoUpdateYtDlp = async () => {
    if (!settings.get().autoUpdateYtDlp) return;
    const yt = (await binaries.status()).find((tool) => tool.name === 'ytDlp');
    const age = yt?.source === 'managed' ? ytDlpAgeDays(yt.version) : null;
    if (age === null || age < YTDLP_AUTO_DAYS) return;
    try { await binaries.install(['ytDlp' as ToolName]); send('tools-changed', null); }
    catch { /* Den gamle brukes videre, og varselet i Last ned står som før. */ }
  };
  ytDlpUpdate = autoUpdateYtDlp().finally(() => { ytDlpUpdate = null; });
  ipcMain.handle('url:info', async (_e, url: string, playlist?: boolean) => { await ytDlpUpdate; return fetchUrlInfo(deps, url, playlist === true); });
  ipcMain.handle('download:start', async (_e, req: DownloadRequest) => {
    await ytDlpUpdate;
    const safe = { ...req, url: assertHttpUrl(req.url) };
    // Spilleliste: undermappe med listens navn og nummer foran filnavnet.
    const sub = typeof req.subfolder === 'string' ? safeFileName(req.subfolder) : '';
    safe.subfolder = undefined;
    if (sub) safe.destination = join(req.destination, sub);
    const index = Number(req.playlistIndex), total = Number(req.playlistCount);
    const okIndex = Number.isInteger(index) && index >= 1 && index <= 99999;
    safe.playlistIndex = okIndex ? index : undefined;
    safe.ytSubs = YT_SUBS.includes(req.ytSubs as YtSubs) ? req.ytSubs : undefined;
    safe.playlistCount = okIndex && Number.isInteger(total) && total >= index && total <= 99999 ? total : undefined;
    binaries.require('ytDlp'); binaries.require('ffmpeg');
    return queue.enqueue('download', req.title || safe.url, safe);
  });
  ipcMain.handle('media:pick', async () => {
    const r = await dialog.showOpenDialog(win!, {
      properties: ['openFile'],
      filters: [{ name: translate(settings.get().language, 'dlg.media'), extensions: MEDIA_EXTENSIONS }, { name: translate(settings.get().language, 'dlg.all'), extensions: ['*'] }],
    });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('media:pick-many', async () => {
    const r = await dialog.showOpenDialog(win!, {
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: translate(settings.get().language, 'dlg.media'), extensions: MEDIA_EXTENSIONS }, { name: translate(settings.get().language, 'dlg.all'), extensions: ['*'] }],
    });
    return r.canceled ? [] : r.filePaths;
  });
  // Filer og mapper. Mapper gjøres om til filene i dem og undermappene, uten det som er gjort fra før.
  ipcMain.handle('tv:start', async (_e, paths: string[]): Promise<ConvertResult> => {
    if (!Array.isArray(paths) || paths.some((p) => typeof p !== 'string' || !p)) throw new Error(msg('err.mode'));
    binaries.require('ffmpeg'); binaries.require('ffprobe');
    const { files, skipped } = await expandPaths(paths, 'tv', tvTarget());
    const ids = files.map((f) => queue.enqueue('tv', msg('job.tv', { title: basename(f.path) }), { input: f.path, root: f.root }));
    return { queued: ids.length, skipped };
  });
  ipcMain.handle('subs:start', async (_e, paths: string[]): Promise<ConvertResult> => {
    if (!Array.isArray(paths) || paths.some((p) => typeof p !== 'string' || !p)) throw new Error(msg('err.mode'));
    if (!whisperDir()) throw new Error(msg('err.noWhisper'));
    binaries.require('ffmpeg'); binaries.require('ffprobe');
    const { files, skipped } = await expandPaths(paths, 'subs', tvTarget());
    const ids = files.map((f) => queue.enqueue('subs', msg('job.subs', { title: basename(f.path) }), { input: f.path }));
    return { queued: ids.length, skipped };
  });
  ipcMain.handle('subs:status', () => subtitleStatus());
  ipcMain.handle('subs:delete-model', async (_e, name: unknown) => {
    if (!isWhisperModel(name)) throw new Error(msg('err.mode'));
    if (queue.list().some((j) => j.kind === 'subs' && ['running', 'queued'].includes(j.status))) throw new Error(msg('err.subsBusy'));
    await rm(subtitles.modelPath(name), { force: true });
    return subtitleStatus();
  });
  ipcMain.handle('media:probe', (_e, path: string) => probeMedia(binaries.require('ffprobe'), path));
  ipcMain.handle('join:start', async (_e, req: JoinRequest) => {
    if (!Array.isArray(req.inputs) || req.inputs.length < 2 || req.inputs.length > MAX_JOIN) throw new Error(msg('err.joinCount', { max: MAX_JOIN }));
    if (!isAudioTarget(req.format)) throw new Error(msg('err.mode'));
    const effects = sanitizeEffects(req.effects, req.inputs.length);
    const infos = await Promise.all(req.inputs.map((p) => probeMedia(binaries.require('ffprobe'), p)));
    joinPlan(infos, req.format, effects); // Kaster forståelig feil før noe legges i køen.
    const fmt = req.format === 'original' ? msg('fmt.original') : req.format.toUpperCase();
    queue.enqueue('join', msg('job.join', { n: req.inputs.length, fmt }), { inputs: [...req.inputs], format: req.format, effects } satisfies JoinRequest);
  });
  // Forhåndsvisning: samme oppskrift som eksporten, men til en midlertidig fil. Ny forespørsel stopper den forrige.
  let preview: RenderControl | null = null;
  let previewFile: string | null = null;
  ipcMain.handle('join:preview', async (_e, req: JoinRequest): Promise<PreviewResult | null> => {
    if (preview) { preview.stopped = true; preview.current?.stop(); }
    if (previewFile) { await rm(previewFile, { force: true }).catch(() => {}); previewFile = null; }
    if (!Array.isArray(req.inputs) || req.inputs.length < 2 || req.inputs.length > MAX_JOIN) throw new Error(msg('err.joinCount', { max: MAX_JOIN }));
    if (!isAudioTarget(req.format)) throw new Error(msg('err.mode'));
    const control: RenderControl = { stopped: false };
    preview = control;
    try {
      const { output, length } = await renderJoin(joinDeps, { ...req, effects: sanitizeEffects(req.effects, req.inputs.length) },
        async (ext) => join(tempRoot, `preview-${Date.now()}${ext}`), (percent) => send('preview', percent), control);
      previewFile = output;
      return { src: mediaSrc(output), durationSeconds: length, path: output };
    } catch (err) {
      if (control.stopped) return null;
      throw err;
    } finally {
      if (preview === control) preview = null;
    }
  });
  ipcMain.handle('join:preview-stop', () => { if (preview) { preview.stopped = true; preview.current?.stop(); } });
  ipcMain.handle('waveform:get', (_e, path: string) => getWaveform(binaries.require('ffmpeg'), path));
  ipcMain.handle('project:load', (_e, path: string) => projects.load(path));
  ipcMain.handle('project:save', (_e, path: string, project: ClipProject) => projects.save(path, project));
  ipcMain.handle('project:forget', (_e, path: string) => projects.forget(path));
  ipcMain.handle('tools:update-ffmpeg', async () => { await binaries.install(['ffmpeg', 'ffprobe']); return binaries.status(); });
  ipcMain.handle('media:open', async (_e, path: string) => {
    const info = await probeMedia(binaries.require('ffprobe'), path);
    return { ...info, src: mediaSrc(path) };
  });
  ipcMain.handle('cut:start', async (_e, batch: CutBatch) => {
    const info = await probeMedia(binaries.require('ffprobe'), batch.input);
    const { clips } = batch;
    if (!Array.isArray(clips) || clips.length < 1 || clips.length > MAX_CLIPS) throw new Error(msg('err.clipCount', { max: MAX_CLIPS }));
    // Alle klipp kontrolleres før noe legges i køen, så en feil ikke gir halve eksporter.
    clips.forEach((c, i) => {
      try {
        if (!CUT_MODES.includes(c.mode)) throw new Error(msg('err.mode'));
        if (!isAudioTarget(c.audioFormat)) throw new Error(msg('err.mode'));
        validateCut(c.startSeconds, c.endSeconds, info.durationSeconds);
        outputExtension(info, c.mode, c.audioFormat);
      } catch (e) { throw new Error(msg('err.clipN', { n: i + 1, inner: (e as Error).message })); }
    });
    return clips.map((c, i) => {
      const name = typeof c.name === 'string' ? safeFileName(c.name) : '';
      const base = name || (clips.length > 1 ? msg('job.clipOf', { i: i + 1, n: clips.length, name: info.fileName }) : msg('job.clip', { name: info.fileName }));
      const fmt = c.audioFormat === 'original' ? msg('fmt.original') : c.audioFormat.toUpperCase();
      const title = c.mode === 'audio' ? msg('job.audio', { title: base, fmt }) : c.mode === 'tv' ? msg('job.tv', { title: base }) : base;
      return queue.enqueue('export', title, { input: batch.input, startSeconds: c.startSeconds, endSeconds: c.endSeconds, mode: c.mode, audioFormat: c.audioFormat, name } satisfies CutRequest);
    });
  });
  ipcMain.handle('update:check', () => checkForUpdate(app.getVersion()));
  // Bare nedlastingssiden kan åpnes herfra, aldri en adresse fra GUI-et.
  ipcMain.handle('update:open', () => shell.openExternal(DOWNLOAD_PAGE));
  ipcMain.handle('jobs:get', () => queue.list());
  ipcMain.handle('job:pause', (_e, id: string) => queue.pause(id));
  ipcMain.handle('job:resume', async (_e, id: string) => { await ytDlpUpdate; queue.resume(id); });
  ipcMain.handle('job:cancel', (_e, id: string) => queue.cancel(id));
  ipcMain.handle('job:retry', async (_e, id: string) => { await ytDlpUpdate; queue.retry(id); });
  ipcMain.handle('job:remove', (_e, id: string) => queue.remove(id));
  ipcMain.handle('jobs:clear', () => queue.clearFinished());
  ipcMain.handle('jobs:retry-failed', async () => { await ytDlpUpdate; queue.retryFailed(); });
  ipcMain.handle('jobs:resume-all', async () => { await ytDlpUpdate; queue.resumeAll(); });
  ipcMain.handle('jobs:cancel-all', () => {
    // Den som avbryter alt, vil ikke at PC-en slås av fordi køen ble tom.
    shutdownArmed = false;
    send('shutdown-armed', false);
    queue.cancelAll();
  });
  ipcMain.handle('shell:show', (_e, path: string) => {
    if (queue.list().some((j) => j.outputPath === path)) shell.showItemInFolder(path);
  });

  registerMediaHandler();
  createWindow();
  // Køen lagres før jobbene stoppes. Så får de litt tid til å slette halvferdige filer.
  let quitting = false;
  app.on('before-quit', (e) => {
    if (quitting) return;
    quitting = true;
    e.preventDefault();
    store.close();
    void queue.stopAll().finally(() => { stopAllProcesses(); app.quit(); });
  });
});

app.on('window-all-closed', () => app.quit());
