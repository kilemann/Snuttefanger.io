import { msg } from '../../shared/i18n';
import { mkdir, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { DownloadRequest, Job, JobProgress, PlaylistEntry, TvQuality, UrlInfo, YtSubs } from '../../shared/types';
import type { JobHandle, JobRunner } from './JobQueue';
import { probeMedia } from './MediaProbeService';
import { runProcess } from './ProcessManager';
import { buildTvArgs, tvNote, tvPlan, tvReady } from './TvService';

const PROGRESS = 'SNUTTPROG';
const FILE = 'SNUTTFILE';
const TITLE = 'SNUTTTITLE';

export function assertHttpUrl(value: string): string {
  let url: URL;
  try { url = new URL(value.trim()); } catch { throw new Error(msg('err.badUrl')); }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error(msg('err.httpOnly'));
  return url.href;
}

export interface ToolPaths { ffmpeg: string; deno: string | null; ffprobe?: string; }

function commonArgs(tools: ToolPaths): string[] {
  const args = ['--ignore-config', '--no-playlist', '--encoding', 'utf-8', '--ffmpeg-location', dirname(tools.ffmpeg)];
  if (tools.deno) args.push('--js-runtimes', `deno:${tools.deno}`);
  return args;
}

/** Med playlist hentes spillelisten når lenken peker på en video i den. --flat-playlist gjør at bare listen hentes, ikke hver video. */
export function buildInfoArgs(url: string, tools: ToolPaths, playlist = false): string[] {
  return [...commonArgs(tools), ...(playlist ? ['--yes-playlist'] : []), '--flat-playlist', '--no-warnings', '-J', '--', url];
}

/** Filnavn: «01 - Tittel» for spillelister, ellers «Tittel [id]». */
export function outputTemplate(req: DownloadRequest): string {
  const n = req.playlistIndex;
  if (n === undefined) return '%(title).150B [%(id)s].%(ext)s';
  const width = Math.max(2, String(req.playlistCount ?? n).length);
  return `${String(n).padStart(width, '0')} - %(title).150B.%(ext)s`;
}

export interface DownloadOptions { embedThumbnail: boolean; removeSponsors: boolean; ytSubs?: YtSubs }

/**
 * Undertekster fra nettstedet, lagret som SRT ved siden av videoen med samme navn («Tittel.en.srt»).
 * Ekte: engelske og norske som noen har laget. Automatiske: også YouTubes egne engelske. Bare engelsk, for automatiske
 * norske er maskinoversatt. SponsorBlock klipper SRT-filene likt med videoen (ModifyChaptersPP i yt-dlp).
 * --ignore-errors gjør at en undertekst som ikke kan hentes (for eksempel HTTP 429), bare blir en advarsel
 * i stedet for å stoppe hele nedlastingen. Andre feil gir fortsatt feilkode og ERROR-linje.
 */
export function subtitleArgs(mode: YtSubs | undefined): string[] {
  if (!mode || mode === 'off') return [];
  return mode === 'auto'
    ? ['--write-subs', '--write-auto-subs', '--sub-langs', 'en,en-GB,en-US', '--sub-format', 'srt/vtt/best', '--convert-subs', 'srt', '--ignore-errors']
    : ['--write-subs', '--sub-langs', 'en,en-GB,en-US,no,nb,nn', '--sub-format', 'srt/vtt/best', '--convert-subs', 'srt', '--ignore-errors'];
}

export function buildDownloadArgs(req: DownloadRequest, tools: ToolPaths, tempDir: string, options: DownloadOptions): string[] {
  const { embedThumbnail } = options;
  const args = [
    ...commonArgs(tools), '--newline', '--progress', '--no-mtime',
    '--progress-template', `download:${PROGRESS} %(progress)j`,
    '--print', `before_dl:${TITLE} %(title)s`,
    '--print', `after_move:${FILE} %(filepath)s`,
    '-P', `home:${req.destination}`, '-P', `temp:${tempDir}`,
    '-o', outputTemplate(req), '--embed-metadata',
    // Hver jobb er én video. Er lenken en ren spilleliste, tas bare første video, ikke hele listen.
    '--playlist-items', '1',
  ];
  // SponsorBlock gjelder bare YouTube. Delen klippes bort uten omkoding, så kuttet havner på en keyframe.
  if (options.removeSponsors) args.push('--sponsorblock-remove', 'sponsor');
  if (req.mode === 'audio') {
    args.push('-f', 'ba/b', '-x', '--audio-format', req.audioFormat, '--audio-quality', '0');
    if (embedThumbnail && !['wav', 'aac'].includes(req.audioFormat)) args.push('--embed-thumbnail');
  } else {
    args.push('-f', 'bv*+ba/b', '--merge-output-format', req.container, '--remux-video', req.container);
    const res = req.quality !== 'best' ? `res:${req.quality}` : '';
    // MP4 skal spilles på TV: H.264 og AAC går foran oppløsning. «vcodec:h264» betyr beste kodek som ikke er bedre enn H.264.
    // Finnes ikke H.264, kodes filen om etterpå (se DownloadRunner).
    const sort = req.container === 'mp4' ? ['vcodec:h264', res, 'acodec:aac'] : [res];
    if (sort.some(Boolean)) args.push('-S', sort.filter(Boolean).join(','));
    if (embedThumbnail) args.push('--embed-thumbnail');
    args.push(...subtitleArgs(options.ytSubs));
  }
  args.push('--', req.url);
  return args;
}

export function parseProgressLine(line: string): JobProgress | null {
  if (!line.startsWith(`${PROGRESS} `)) return null;
  try {
    const p = JSON.parse(line.slice(PROGRESS.length + 1));
    const total = p.total_bytes ?? p.total_bytes_estimate ?? null;
    return {
      percent: total && p.downloaded_bytes != null ? Math.min(100, (p.downloaded_bytes / total) * 100) : (p.status === 'finished' ? 100 : null),
      speedBps: p.speed ?? null,
      etaSeconds: p.eta ?? null,
      totalBytes: total,
    };
  } catch { return null; }
}

const UNAVAILABLE = /^\[(private|deleted|unavailable) video\]$/i;

function parseEntries(entries: unknown): PlaylistEntry[] {
  if (!Array.isArray(entries)) return [];
  return entries.flatMap((e: any) => {
    let url = typeof e?.url === 'string' ? e.url : typeof e?.webpage_url === 'string' ? e.webpage_url : null;
    // Eldre yt-dlp ga bare video-id-en for YouTube.
    if (url && !/^https?:\/\//i.test(url) && e.ie_key === 'Youtube' && /^[\w-]{11}$/.test(url)) url = `https://www.youtube.com/watch?v=${url}`;
    if (!url || !/^https?:\/\//i.test(url)) return [];
    const title = typeof e.title === 'string' && e.title ? e.title : url;
    return [{ url, title, durationSeconds: typeof e.duration === 'number' ? e.duration : null, unavailable: UNAVAILABLE.test(title) }];
  });
}

export function parseInfoJson(json: string, url = ''): UrlInfo {
  const d = JSON.parse(json);
  if (d._type === 'playlist') {
    const entries = parseEntries(d.entries);
    if (entries.length === 0) throw new Error(msg('err.playlistEmpty'));
    const title = d.title ?? '?';
    const uploader = d.uploader ?? d.channel ?? null;
    return { title, uploader, durationSeconds: null, thumbnail: null, heights: [], playlist: { title, uploader, entries } };
  }
  const heights = [...new Set<number>((d.formats ?? [])
    .filter((f: any) => f.vcodec && f.vcodec !== 'none' && typeof f.height === 'number')
    .map((f: any) => f.height as number))].sort((a, b) => b - a);
  return {
    title: d.title ?? '?', uploader: d.uploader ?? null,
    durationSeconds: typeof d.duration === 'number' ? d.duration : null,
    thumbnail: typeof d.thumbnail === 'string' && d.thumbnail.startsWith('https://') ? d.thumbnail : null,
    heights,
    inPlaylist: hasPlaylistParam(url),
  };
}

/** YouTube-lenker med list= peker både på en video og en spilleliste. */
export function hasPlaylistParam(url: string): boolean {
  try { return new URL(url).searchParams.has('list'); } catch { return false; }
}

/** Plukker yt-dlps egen feilmelding ut av stderr. */
export function extractError(stderr: string): string {
  const lines = stderr.split(/\r?\n/).filter((l) => l.startsWith('ERROR:'));
  const message = lines.at(-1)?.replace(/^ERROR:\s*/, '') ?? stderr.trim().split(/\r?\n/).at(-1);
  return message || msg('err.ytdlpSilent');
}

export interface DownloaderDeps {
  ytDlp(): string;
  tools(): ToolPaths;
  tempRoot: string;
  embedThumbnail(): boolean;
  removeSponsors?(): boolean;
  tvQuality?(): TvQuality;
  ytSubs?(): YtSubs;
}

export async function fetchUrlInfo(deps: DownloaderDeps, url: string, playlist = false): Promise<UrlInfo> {
  const safe = assertHttpUrl(url);
  const r = await runProcess(deps.ytDlp(), buildInfoArgs(safe, deps.tools(), playlist), { keepOutput: true, timeoutMs: 120_000 }).result;
  if (r.stopped) throw new Error(msg('err.timeout'));
  if (r.code !== 0) throw new Error(extractError(r.stderr));
  return parseInfoJson(r.stdout, safe);
}

export class DownloadRunner implements JobRunner<DownloadRequest> {
  constructor(private readonly deps: DownloaderDeps) {}

  private tempDir(job: Readonly<Job>): string { return join(this.deps.tempRoot, job.id); }

  start(req: DownloadRequest, job: Readonly<Job>, onProgress: (p: JobProgress) => void, onTitle?: (title: string) => void): JobHandle {
    const tempDir = this.tempDir(job);
    const args = buildDownloadArgs(req, this.deps.tools(), tempDir, { embedThumbnail: this.deps.embedThumbnail(), removeSponsors: this.deps.removeSponsors?.() ?? false, ytSubs: req.ytSubs ?? this.deps.ytSubs?.() });
    let outputPath: string | undefined;
    const proc = runProcess(this.deps.ytDlp(), args, {
      onStdoutLine: (line) => {
        const p = parseProgressLine(line);
        if (p) onProgress(p);
        else if (line.startsWith(`${FILE} `)) outputPath = line.slice(FILE.length + 1).trim();
        else if (line.startsWith(`${TITLE} `)) onTitle?.(line.slice(TITLE.length + 1).trim());
      },
    });
    let stopped = false;
    let stopCurrent = proc.stop;
    const done = (async () => {
      await mkdir(req.destination, { recursive: true });
      const r = await proc.result;
      if (r.stopped) throw new Error(msg('err.stopped'));
      if (r.code !== 0) throw new Error(extractError(r.stderr));
      await rm(tempDir, { recursive: true, force: true });
      if (!outputPath) throw new Error(msg('err.noFile'));
      const tools = this.deps.tools();
      if (req.mode !== 'video' || req.container !== 'mp4' || !tools.ffprobe) return { outputPath };
      return this.makeTvFriendly(outputPath, tools.ffmpeg, tools.ffprobe, onProgress, (stop) => { stopCurrent = stop; }, () => stopped);
    })();
    return { done, stop: () => { stopped = true; stopCurrent(); } };
  }

  /** Koder om til H.264 og AAC bare det som trengs. Filen byttes ut først når omkodingen er ferdig. */
  private async makeTvFriendly(path: string, ffmpeg: string, ffprobe: string, onProgress: (p: JobProgress) => void,
    setStop: (stop: () => void) => void, isStopped: () => boolean): Promise<{ outputPath: string; note?: string }> {
    const info = await probeMedia(ffprobe, path);
    const plan = tvPlan(info);
    if (!plan || tvReady(plan)) return { outputPath: path };
    if (isStopped()) throw new Error(msg('err.stopped'));
    const temp = join(dirname(path), `.snutt-tv-${process.pid}-${Date.now()}.mp4`);
    onProgress({ percent: 0, speedBps: null, etaSeconds: null, totalBytes: null });
    const step = runProcess(ffmpeg, buildTvArgs(path, temp, plan, undefined, this.deps.tvQuality?.()), {
      onStdoutLine: (line) => {
        const m = line.match(/^out_time_us=(\d+)/);
        if (m) onProgress({ percent: Math.min(100, (Number(m[1]) / 1e6 / info.durationSeconds) * 100), speedBps: null, etaSeconds: null, totalBytes: null });
      },
    });
    setStop(step.stop);
    const r = await step.result;
    if (r.stopped || r.code !== 0) {
      await rm(temp, { force: true });
      if (r.stopped) throw new Error(msg('err.stopped'));
      throw new Error(msg('err.tv', { detail: r.stderr.trim().split(/\r?\n/).at(-1) ?? '?' }));
    }
    await rm(path, { force: true });
    await rename(temp, path);
    return { outputPath: path, note: tvNote(plan) };
  }

  async cleanup(job: Readonly<Job>): Promise<void> {
    // Sletter bare jobbens egen midlertidige mappe, aldri noe i målmappen.
    await rm(this.tempDir(job), { recursive: true, force: true }).catch(() => {});
  }
}
