// TV-vennlig MP4: H.264-video (8 bit 4:2:0) og AAC-lyd. Det spilles av nesten alle TV-er, telefoner og nettlesere.
// Samsungs spesifikasjon for 2021-TV-er viser for eksempel ikke VP9 i MP4, og det er det YouTube oftest gir.
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, rm } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import { msg } from '../../shared/i18n';
import type { Job, JobProgress, MediaInfo, TvQuality } from '../../shared/types';
import { parseOutTime } from './ExportService';
import type { JobHandle, JobRunner } from './JobQueue';
import { probeMedia } from './MediaProbeService';
import { runProcess } from './ProcessManager';
import { SAME_PLACE, tvTargetPath, type TvTarget } from './FolderScan';

export interface TvPlan {
  /** Strømmen som blir video i resultatet (aldri omslagsbildet). */
  videoIndex: number;
  encodeVideo: boolean;
  /** Mangler når filen ikke har lyd. */
  audioIndex?: number;
  encodeAudio: boolean;
  /** Omslagsbildet, som kopieres med. */
  coverIndex?: number;
  /** Linjeflettet video som kodes om, får linjeflettingen fjernet. Ellers blir det striper i bevegelse. */
  deinterlace?: boolean;
  /** Undertekstspor med tekst. De gjøres om til MPEG-4 Timed Text. Bildeundertekster (DVD, Blu-ray) kan ikke det, og hoppes over. */
  subtitleIndexes?: number[];
  /** Jevnt lydnivå (EBU R128). Krever at lyden kodes om. */
  normalize?: boolean;
}

/** Samme mål som Skjøt: -16 LUFS, toppnivå -1,5 dBTP. loudnorm gir 192 kHz, så lyden samples ned til 48 kHz igjen. */
export const LOUDNORM = 'loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000';

/** Med jevnt lydnivå kodes lyden alltid om, også når den allerede er AAC. */
export function withNormalize(plan: TvPlan, on: boolean): TvPlan {
  return on && plan.audioIndex !== undefined ? { ...plan, encodeAudio: true, normalize: true } : plan;
}

/** Undertekster som er tekst og kan bli mov_text i MP4. */
export const TEXT_SUBTITLES = ['subrip', 'srt', 'ass', 'ssa', 'mov_text', 'webvtt', 'text'];

const INTERLACED = ['tt', 'bb', 'tb', 'bt'];

const TV_PIX_FMTS = ['yuv420p', 'yuvj420p'];

/** Hva som må kodes om. undefined betyr at filen ikke har video. */
export function tvPlan(info: MediaInfo): TvPlan | undefined {
  const video = info.streams.find((s) => s.type === 'video');
  if (!video) return undefined;
  const audio = info.streams.find((s) => s.type === 'audio');
  const cover = info.streams.find((s) => s.attachedPic && ['mjpeg', 'png'].includes(s.codec));
  const encodeVideo = video.codec !== 'h264' || (!!video.pixFmt && !TV_PIX_FMTS.includes(video.pixFmt));
  return {
    videoIndex: video.index,
    encodeVideo,
    // Linjeflettet H.264 som kopieres, beholder merkingen, og TV-en fjerner linjeflettingen selv.
    deinterlace: encodeVideo && INTERLACED.includes(video.fieldOrder ?? ''),
    audioIndex: audio?.index,
    encodeAudio: !!audio && audio.codec !== 'aac',
    coverIndex: cover?.index,
    subtitleIndexes: info.streams.filter((s) => s.type === 'subtitle' && TEXT_SUBTITLES.includes(s.codec)).map((s) => s.index),
  };
}

export function tvReady(plan: TvPlan): boolean { return !plan.encodeVideo && !plan.encodeAudio; }

/**
 * x264-innstillinger. Etter FFmpegs H.264-veiledning: CRF 17–18 er visuelt tapsfritt eller nær det, og en tregere preset
 * gir samme kvalitet med mindre fil. Rask er det appen brukte før 0.15.0.
 */
export const TV_ENCODE: Record<TvQuality, { preset: string; crf: number }> = {
  fast: { preset: 'veryfast', crf: 20 },
  better: { preset: 'medium', crf: 18 },
  best: { preset: 'slow', crf: 17 },
};

export function tvVideoEncode(quality: TvQuality = 'better'): string[] {
  const q = TV_ENCODE[quality] ?? TV_ENCODE.better;
  return ['-c:v:0', 'libx264', '-preset', q.preset, '-crf', String(q.crf), '-pix_fmt', 'yuv420p', '-profile:v:0', 'high'];
}

/**
 * bwdif lager ett bilde per halvbilde, så 50i blir 50p og bevegelse blir like jevn som før. Bare bilder merket som linjeflettet endres.
 * H.264 med 4:2:0 krever partall bredde og høyde, som gamle filer ikke alltid har.
 */
export function tvVideoFilter(plan: TvPlan): string {
  return [...(plan.deinterlace ? ['bwdif=mode=send_field:parity=auto:deint=interlaced'] : []), 'scale=trunc(iw/2)*2:trunc(ih/2)*2'].join(',');
}
export const TV_AUDIO_ENCODE = ['-c:a', 'aac', '-b:a', '192k'];

/**
 * FFmpeg-argumenter for TV-vennlig MP4. Med range klippes det samtidig.
 * Ved omkoding av video er søk før -i nøyaktig. Ved kopi lander starten på en keyframe, som vanlig tapsfri klipping.
 */
export function buildTvArgs(input: string, output: string, plan: TvPlan, range?: { start: number; end: number }, quality: TvQuality = 'better'): string[] {
  // Omslaget må komme fra en egen inndata ved klipping, ellers beholder FFmpeg de opprinnelige tidene (se ExportService).
  const coverFrom = range ? 1 : 0;
  const cover = plan.coverIndex;
  return [
    '-hide_banner', '-loglevel', 'error', '-nostats', '-progress', 'pipe:1', '-n',
    ...(range ? ['-ss', range.start.toFixed(3), '-to', range.end.toFixed(3)] : []), '-i', input,
    ...(range && cover !== undefined ? ['-t', '1', '-i', input] : []),
    '-map', `0:${plan.videoIndex}`,
    ...(plan.audioIndex !== undefined ? ['-map', `0:${plan.audioIndex}`] : []),
    ...(cover !== undefined ? ['-map', `${coverFrom}:${cover}`] : []),
    // Undertekstene tas bare med for hele filer. Ved klipping blir de borte, som før.
    ...(range ? [] : (plan.subtitleIndexes ?? []).flatMap((i) => ['-map', `0:${i}`])),
    ...(plan.encodeVideo ? ['-filter:v:0', tvVideoFilter(plan), ...tvVideoEncode(quality)] : ['-c:v:0', 'copy']),
    ...(cover !== undefined ? ['-c:v:1', 'copy', '-disposition:v:1', 'attached_pic'] : []),
    ...(plan.audioIndex !== undefined && plan.normalize ? ['-filter:a:0', LOUDNORM] : []),
    ...(plan.audioIndex === undefined ? [] : plan.encodeAudio ? TV_AUDIO_ENCODE : ['-c:a', 'copy']),
    ...(!range && plan.subtitleIndexes?.length ? ['-c:s', 'mov_text'] : []),
    '-map_metadata', '0', '-movflags', '+faststart', '-avoid_negative_ts', 'make_zero',
    output,
  ];
}

/**
 * «Film.webm» blir «Film (TV).mp4» ved siden av, eller «Film.mp4» / «Film (TV).mp4» i TV-mappen, etter innstillingene.
 * Finnes filen, blir det «… 2.mp4», så ingenting overskrives.
 */
export function tvOutputPath(input: string, target: TvTarget = SAME_PLACE, root?: string): string {
  const first = tvTargetPath(input, target, root);
  const dir = dirname(first);
  const base = basename(first, '.mp4');
  let candidate = first;
  for (let n = 2; existsSync(candidate); n++) candidate = join(dir, `${base} ${n}.mp4`);
  return candidate;
}

/** Hva som faktisk ble gjort, til køen. */
export function tvNote(plan: TvPlan): string {
  if (plan.encodeVideo && plan.encodeAudio) return msg('note.tvEncoded');
  if (plan.encodeVideo) return msg('note.tvVideoOnly');
  if (plan.encodeAudio) return msg('note.tvAudioOnly');
  return msg('note.tvRemuxed');
}

/**
 * Undertekstfiler ved siden av originalen følger med TV-filen: «Film.srt» blir «Film (TV).srt», «Film.en.srt» blir
 * «Film (TV).en.srt». Da finner TV-en og Spellemannen dem. Filer som finnes fra før, røres ikke.
 */
export async function copySidecarSubtitles(input: string, output: string): Promise<number> {
  const dir = dirname(input);
  const base = basename(input, extname(input));
  const outBase = basename(output, extname(output));
  let names: string[];
  try { names = await readdir(dir); } catch { return 0; }
  let copied = 0;
  for (const name of names) {
    if (!name.startsWith(`${base}.`)) continue;
    const rest = name.slice(base.length);
    // «.srt» eller «.en.srt», «.no.forced.srt» osv. Ikke «Film 2.srt» eller «Film.mp4».
    if (!/^(\.[A-Za-z]{2,3}(-[A-Za-z0-9]+)?)?(\.forced)?\.(srt|vtt|ass|ssa)$/i.test(rest)) continue;
    const target = join(dirname(output), `${outBase}${rest}`);
    if (existsSync(target)) continue;
    try { await copyFile(join(dir, name), target); copied++; } catch { /* hoppes over */ }
  }
  return copied;
}

/** MP4 og M4V med H.264 og AAC er TV-vennlige fra før og hoppes over. */
export function alreadyTvFriendly(path: string, plan: TvPlan): boolean {
  return tvReady(plan) && ['.mp4', '.m4v'].includes(extname(path).toLowerCase());
}

export interface TvDeps { ffmpeg(): string; ffprobe(): string; quality?(): TvQuality; normalize?(): boolean; target?(): TvTarget }
/** root: mappen filen ble funnet i, når en mappe ble valgt. */
export interface TvRequest { input: string; root?: string }

export class TvRunner implements JobRunner<TvRequest> {
  constructor(private readonly deps: TvDeps) {}

  start(req: TvRequest, _job: Readonly<Job>, onProgress: (p: JobProgress) => void): JobHandle {
    let stopRequested = false;
    let stopCurrent = () => {};
    const done = (async () => {
      const source = await probeMedia(this.deps.ffprobe(), req.input);
      const found = tvPlan(source);
      if (!found) throw new Error(msg('err.noVideo'));
      const normalize = this.deps.normalize?.() === true;
      // Med jevnt lydnivå lages en TV-fil også av filer som ellers er TV-vennlige, så alle får samme lydnivå.
      const target = this.deps.target?.() ?? SAME_PLACE;
      // Med egen TV-mappe kopieres også filer som allerede er TV-vennlige dit (raskt, uten omkoding), så mappen blir komplett.
      if (!normalize && !target.dir && alreadyTvFriendly(req.input, found)) return { outputPath: req.input, note: msg('note.tvAlready') };
      const plan = withNormalize(found, normalize);
      if (stopRequested) throw new Error(msg('err.stopped'));
      const output = tvOutputPath(req.input, target, req.root);
      await mkdir(dirname(output), { recursive: true });
      const proc = runProcess(this.deps.ffmpeg(), buildTvArgs(req.input, output, plan, undefined, this.deps.quality?.()), {
        onStdoutLine: (line) => {
          const t = parseOutTime(line);
          if (t !== null && source.durationSeconds > 0) onProgress({ percent: Math.min(100, (t / source.durationSeconds) * 100), speedBps: null, etaSeconds: null, totalBytes: null });
        },
      });
      stopCurrent = proc.stop;
      if (stopRequested) proc.stop();
      const r = await proc.result;
      if (r.stopped) { await rm(output, { force: true }); throw new Error(msg('err.stopped')); }
      if (r.code !== 0) { await rm(output, { force: true }); throw new Error(msg('err.tv', { detail: r.stderr.trim().split(/\r?\n/).at(-1) ?? '?' })); }
      const copied = await copySidecarSubtitles(req.input, output);
      const tracks = plan.subtitleIndexes?.length ?? 0;
      const what = !plan.encodeVideo && !plan.encodeAudio && ['.mp4', '.m4v'].includes(extname(req.input).toLowerCase()) ? msg('note.tvCopied') : tvNote(plan);
      const main = plan.normalize ? msg('note.tvNormalized', { main: what }) : what;
      return { outputPath: output, note: tracks + copied > 0 ? msg('note.tvWithSubs', { main, subs: msg('note.tvSubs', { n: tracks, m: copied }) }) : main };
    })();
    return { done, stop: () => { stopRequested = true; stopCurrent(); } };
  }
}
