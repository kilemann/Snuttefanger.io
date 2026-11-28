// TV-vennlig MP4: H.264-video (8 bit 4:2:0) og AAC-lyd. Det spilles av nesten alle TV-er, telefoner og nettlesere.
// Samsungs spesifikasjon for 2021-TV-er viser for eksempel ikke VP9 i MP4, og det er det YouTube oftest gir.
import type { MediaInfo } from '../../shared/types';

export interface TvPlan {
  /** Strømmen som blir video i resultatet (aldri omslagsbildet). */
  videoIndex: number;
  encodeVideo: boolean;
  /** Mangler når filen ikke har lyd. */
  audioIndex?: number;
  encodeAudio: boolean;
  /** Omslagsbildet, som kopieres med. */
  coverIndex?: number;
}

const TV_PIX_FMTS = ['yuv420p', 'yuvj420p'];

/** Hva som må kodes om. undefined betyr at filen ikke har video. */
export function tvPlan(info: MediaInfo): TvPlan | undefined {
  const video = info.streams.find((s) => s.type === 'video');
  if (!video) return undefined;
  const audio = info.streams.find((s) => s.type === 'audio');
  const cover = info.streams.find((s) => s.attachedPic && ['mjpeg', 'png'].includes(s.codec));
  return {
    videoIndex: video.index,
    encodeVideo: video.codec !== 'h264' || (!!video.pixFmt && !TV_PIX_FMTS.includes(video.pixFmt)),
    audioIndex: audio?.index,
    encodeAudio: !!audio && audio.codec !== 'aac',
    coverIndex: cover?.index,
  };
}

export function tvReady(plan: TvPlan): boolean { return !plan.encodeVideo && !plan.encodeAudio; }

export const TV_VIDEO_ENCODE = ['-c:v:0', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-profile:v:0', 'high'];
export const TV_AUDIO_ENCODE = ['-c:a', 'aac', '-b:a', '192k'];

/**
 * FFmpeg-argumenter for TV-vennlig MP4. Med range klippes det samtidig.
 * Ved omkoding av video er søk før -i nøyaktig. Ved kopi lander starten på en keyframe, som vanlig tapsfri klipping.
 */
export function buildTvArgs(input: string, output: string, plan: TvPlan, range?: { start: number; end: number }): string[] {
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
    ...(plan.encodeVideo ? TV_VIDEO_ENCODE : ['-c:v:0', 'copy']),
    ...(cover !== undefined ? ['-c:v:1', 'copy', '-disposition:v:1', 'attached_pic'] : []),
    ...(plan.audioIndex === undefined ? [] : plan.encodeAudio ? TV_AUDIO_ENCODE : ['-c:a', 'copy']),
    '-map_metadata', '0', '-movflags', '+faststart', '-avoid_negative_ts', 'make_zero',
    output,
  ];
}
