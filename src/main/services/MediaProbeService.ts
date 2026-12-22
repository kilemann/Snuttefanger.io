import { msg } from '../../shared/i18n';
import { stat } from 'node:fs/promises';
import { basename } from 'node:path';
import type { MediaInfo, MediaStream } from '../../shared/types';
import { explainUnreadable } from './FileCheck';
import { runProcess } from './ProcessManager';

function parseRate(rate: unknown): number | undefined {
  if (typeof rate !== 'string') return undefined;
  const [a, b] = rate.split('/').map(Number);
  return a && b ? a / b : undefined;
}

/**
 * Varigheten til ett spor. For en avkortet AVI korter ffprobe ned varigheten til det som faktisk ligger i filen, men
 * antall bilder i hodet er fortsatt det hele filen skulle hatt. Matroska har den som merkelapp, for eksempel «00:44:10.123000000».
 */
function streamDuration(s: any, format: string): number | undefined {
  const rate = parseRate(s.avg_frame_rate);
  const header = format === 'avi' && s.codec_type === 'video' && rate ? Number(s.nb_frames) / rate || 0 : 0;
  const direct = Math.max(Number(s.duration) || 0, header);
  if (direct > 0) return direct;
  const m = /^(\d+):(\d{2}):(\d{2}(?:\.\d+)?)$/.exec(s.tags?.DURATION ?? '');
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) || undefined : undefined;
}

export function parseProbe(json: string, path: string, sizeBytes: number): MediaInfo {
  const data = JSON.parse(json);
  const streams: MediaStream[] = (data.streams ?? []).map((s: any): MediaStream => {
    const attached = s.disposition?.attached_pic === 1;
    const type = attached ? 'other' : (['video', 'audio', 'subtitle'].includes(s.codec_type) ? s.codec_type : 'other');
    return {
      index: s.index, type, attachedPic: attached, codec: s.codec_name ?? '?',
      width: s.width, height: s.height, frameRate: type === 'video' ? parseRate(s.avg_frame_rate) : undefined,
      channels: s.channels, sampleRate: s.sample_rate ? Number(s.sample_rate) : undefined,
      bits: Number(s.bits_per_raw_sample) || Number(s.bits_per_sample) || undefined,
      pixFmt: type === 'video' && typeof s.pix_fmt === 'string' ? s.pix_fmt : undefined,
      fieldOrder: type === 'video' && typeof s.field_order === 'string' ? s.field_order : undefined,
      durationSeconds: streamDuration(s, data.format?.format_name ?? ''),
      language: typeof s.tags?.language === 'string' && s.tags.language !== 'und' ? s.tags.language.toLowerCase() : undefined,
      commentary: type === 'audio' && (s.disposition?.comment === 1 || /comment|kommentar/i.test(s.tags?.title ?? '')) ? true : undefined,
    };
  });
  const duration = Number(data.format?.duration);
  if (!Number.isFinite(duration) || duration <= 0) throw new Error(msg('err.noDuration'));
  return {
    path, fileName: basename(path), sizeBytes, durationSeconds: duration,
    startSeconds: Number(data.format?.start_time) || 0,
    formatName: data.format?.format_name ?? '?',
    bitrate: data.format?.bit_rate ? Number(data.format.bit_rate) : null,
    streams,
  };
}

export async function probeMedia(ffprobe: string, path: string): Promise<MediaInfo> {
  const { size } = await stat(path).catch(() => { throw new Error(msg('err.fileMissing', { path })); });
  const r = await runProcess(ffprobe, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', path], { keepOutput: true, timeoutMs: 60_000 }).result;
  if (r.code !== 0) {
    const last = r.stderr.trim().split(/\r?\n/).at(-1)?.replace(`${path}: `, '');
    throw new Error(await explainUnreadable(path, size) ?? msg('err.read', { detail: last || '?' }));
  }
  return parseProbe(r.stdout, path, size);
}
