// Kontroll av filer: hvorfor en fil ikke kan leses, og om en konvertert fil ble like lang som originalen.
import { open } from 'node:fs/promises';
import { msg } from '../../shared/i18n';
import type { MediaInfo } from '../../shared/types';

const HEAD = 64 * 1024;

/** Forklarer en fil ffprobe ikke kan lese, ut fra starten av filen. undefined betyr at starten ikke sier noe. */
export function explainHead(head: Uint8Array, sizeBytes: number): string | undefined {
  if (sizeBytes === 0) return msg('err.fileEmpty');
  if (head.length > 0 && head.every((b) => b === 0)) return msg('err.fileZeros');
  const text = Buffer.from(head.subarray(0, 512)).toString('latin1');
  if (text.startsWith('Rar!') || text.startsWith('PK\x03\x04') || text.startsWith('7z\xbc\xaf\x27\x1c')) return msg('err.fileArchive');
  if (/^(\xef\xbb\xbf)?\s*<(!doctype html|html|head)/i.test(text)) return msg('err.fileWebPage');
  return undefined;
}

export async function explainUnreadable(path: string, sizeBytes: number): Promise<string | undefined> {
  if (sizeBytes === 0) return explainHead(new Uint8Array(), 0);
  try {
    const f = await open(path, 'r');
    try {
      const { bytesRead, buffer } = await f.read(Buffer.alloc(HEAD), 0, HEAD, 0);
      return explainHead(buffer.subarray(0, bytesRead), sizeBytes);
    } finally { await f.close(); }
  } catch { return undefined; }
}

/** MPEG-strømmer (VOB, MPG, TS) har ingen lagret varighet. ffprobe anslår den, så den kan ikke brukes som fasit. */
const ESTIMATED = ['mpeg', 'mpegts', 'mpegvideo'];

function videoLength(info: MediaInfo): number {
  return info.streams.find((s) => s.type === 'video')?.durationSeconds ?? info.durationSeconds;
}

/** Hvor mye som mangler av videoen i resultatet, når det er mer enn 5 sekunder og 1 %. Mindre avvik er vanlig. */
export function missingVideo(source: MediaInfo, output: MediaInfo): { got: number; expected: number } | undefined {
  if (source.formatName.split(',').some((f) => ESTIMATED.includes(f))) return undefined;
  const expected = videoLength(source);
  const got = videoLength(output);
  return expected - got > Math.max(5, expected * 0.01) ? { got, expected } : undefined;
}

/** 754 blir «12:34», 3754 blir «1:02:34». */
export function clock(seconds: number): string {
  const s = Math.round(seconds);
  const mm = Math.floor(s / 60) % 60, ss = String(s % 60).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
}
