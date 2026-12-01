// TV-vennlig MP4: H.264-video (8 bit 4:2:0) og AAC-lyd. Det spilles av nesten alle TV-er, telefoner og nettlesere.
// Samsungs spesifikasjon for 2021-TV-er viser for eksempel ikke VP9 i MP4, og det er det YouTube oftest gir.
import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import { msg } from '../../shared/i18n';
import type { Job, JobProgress, MediaInfo, TvQuality } from '../../shared/types';
import { parseOutTime } from './ExportService';
import type { JobHandle, JobRunner } from './JobQueue';
import { probeMedia } from './MediaProbeService';
import { runProcess } from './ProcessManager';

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
}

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
    ...(plan.encodeVideo ? ['-filter:v:0', tvVideoFilter(plan), ...tvVideoEncode(quality)] : ['-c:v:0', 'copy']),
    ...(cover !== undefined ? ['-c:v:1', 'copy', '-disposition:v:1', 'attached_pic'] : []),
    ...(plan.audioIndex === undefined ? [] : plan.encodeAudio ? TV_AUDIO_ENCODE : ['-c:a', 'copy']),
    '-map_metadata', '0', '-movflags', '+faststart', '-avoid_negative_ts', 'make_zero',
    output,
  ];
}

/** «Film.webm» blir «Film (TV).mp4» i samme mappe. Finnes den, blir det «Film (TV) 2.mp4». */
export function tvOutputPath(input: string): string {
  const dir = dirname(input);
  const base = `${basename(input, extname(input))} (TV)`;
  let candidate = join(dir, `${base}.mp4`);
  for (let n = 2; existsSync(candidate); n++) candidate = join(dir, `${base} ${n}.mp4`);
  return candidate;
}

/** MP4 og M4V med H.264 og AAC er TV-vennlige fra før og hoppes over. */
export function alreadyTvFriendly(path: string, plan: TvPlan): boolean {
  return tvReady(plan) && ['.mp4', '.m4v'].includes(extname(path).toLowerCase());
}

export interface TvDeps { ffmpeg(): string; ffprobe(): string; quality?(): TvQuality }
export interface TvRequest { input: string }

export class TvRunner implements JobRunner<TvRequest> {
  constructor(private readonly deps: TvDeps) {}

  start(req: TvRequest, _job: Readonly<Job>, onProgress: (p: JobProgress) => void): JobHandle {
    let stopRequested = false;
    let stopCurrent = () => {};
    const done = (async () => {
      const source = await probeMedia(this.deps.ffprobe(), req.input);
      const plan = tvPlan(source);
      if (!plan) throw new Error(msg('err.noVideo'));
      if (alreadyTvFriendly(req.input, plan)) return { outputPath: req.input, note: msg('note.tvAlready') };
      if (stopRequested) throw new Error(msg('err.stopped'));
      const output = tvOutputPath(req.input);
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
      return { outputPath: output, note: plan.encodeVideo || plan.encodeAudio ? msg('note.tvEncoded') : msg('note.tvRemuxed') };
    })();
    return { done, stop: () => { stopRequested = true; stopCurrent(); } };
  }
}
