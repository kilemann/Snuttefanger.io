// Undertekster fra tale med whisper.cpp (engelsk). Alt skjer lokalt.
// whisper-cli følger med appen (bygget av GitHub Actions med Vulkan). Modellen lastes ned første gang.
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, rename, rm, stat } from 'node:fs/promises';
import { cpus } from 'node:os';
import { basename, dirname, extname, join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { msg } from '../../shared/i18n';
import type { Job, JobProgress, MediaInfo, WhisperModel } from '../../shared/types';
import type { JobHandle, JobRunner } from './JobQueue';
import { probeMedia } from './MediaProbeService';
import { runProcess } from './ProcessManager';
import { findAudio } from './TvService';

export interface ModelInfo { file: string; sha1: string; bytes: number }

/** SHA-1 fra models/README.md i whisper.cpp v1.9.6. Størrelsene er omtrentlige og brukes bare i GUI-et. */
export const MODELS: Record<WhisperModel, ModelInfo> = {
  'base.en': { file: 'ggml-base.en.bin', sha1: '137c40403d78fd54d454da0f9bd998f78703390c', bytes: 142 * 2 ** 20 },
  'small.en': { file: 'ggml-small.en.bin', sha1: 'db8a495a91d927739e50b3fc1cc4c6b8f6c2d022', bytes: 466 * 2 ** 20 },
  'medium.en': { file: 'ggml-medium.en.bin', sha1: '8c30f0e44ce9560643ebd10bbe50cd20eafd3723', bytes: 1.5 * 2 ** 30 },
  'large-v3-turbo': { file: 'ggml-large-v3-turbo.bin', sha1: '4af2b29d7ec73d781377bfd1758ca957a807e941', bytes: 1.5 * 2 ** 30 },
};
export const WHISPER_MODELS = Object.keys(MODELS) as WhisperModel[];
export const MODEL_SOURCE = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main';

export function isWhisperModel(v: unknown): v is WhisperModel {
  return typeof v === 'string' && Object.hasOwn(MODELS, v);
}

/** Lyden som whisper.cpp vil ha: 16 kHz, mono, 16 bit PCM. Uten index brukes første lydspor. */
export function buildAudioArgs(input: string, wav: string, index?: number): string[] {
  return ['-hide_banner', '-loglevel', 'error', '-nostats', '-progress', 'pipe:1', '-y', '-i', input, '-map', index === undefined ? '0:a:0' : `0:${index}`, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav];
}

export interface WhisperOptions { model: string; wav: string; outBase: string; gpu: boolean; threads: number; vadModel?: string | null }

/** Silero VAD 6.2.0 for whisper.cpp, fra ggml-org/whisper-vad. Følger med appen i samme mappe som whisper-cli. */
export const VAD_MODEL = 'ggml-silero-v6.2.0.bin';

/**
 * Engelsk tale til SRT. Korte linjer (maks 42 tegn, delt på ord) passer som undertekst på TV.
 * -sns undertrykker tegn som ikke er tale, som gir færre falske linjer i musikk og stillhet.
 */
export function buildWhisperArgs(o: WhisperOptions): string[] {
  return ['-m', o.model, '-f', o.wav, '-l', 'en', '-osrt', '-of', o.outBase, '-t', String(o.threads), '-pp', '-ml', '42', '-sow', '-sns',
    ...(o.gpu ? [] : ['-ng']),
    // Stillhetsfilter: bare partier med tale sendes til Whisper. Det gir færre falske linjer i musikk og stillhet.
    ...(o.vadModel ? ['--vad', '-vm', o.vadModel] : [])];
}

export function parseWhisperProgress(line: string): number | null {
  const m = line.match(/progress\s*=\s*(\d+)%/);
  return m ? Number(m[1]) : null;
}

/** «Film.mp4» får «Film.srt», som TV-er og spillere finner selv. Finnes den, blir det «Film.en.srt», så ingenting overskrives. */
export function srtPathFor(input: string): string {
  const base = join(dirname(input), basename(input, extname(input)));
  if (!existsSync(`${base}.srt`)) return `${base}.srt`;
  let candidate = `${base}.en.srt`;
  for (let n = 2; existsSync(candidate); n++) candidate = `${base}.en ${n}.srt`;
  return candidate;
}

/** Undertekster kan legges inni MP4, M4V og MOV (MPEG-4 Timed Text) og MKV (SubRip). */
export function embedCodec(path: string): 'mov_text' | 'srt' | null {
  const ext = extname(path).toLowerCase();
  if (['.mp4', '.m4v', '.mov'].includes(ext)) return 'mov_text';
  if (ext === '.mkv') return 'srt';
  return null;
}

/** Kopierer alt fra filen, bytter ut eventuelle undertekster og legger til den nye på engelsk. Ingen omkoding. */
export function buildEmbedArgs(input: string, srt: string, output: string, codec: 'mov_text' | 'srt'): string[] {
  return ['-hide_banner', '-loglevel', 'error', '-nostats', '-y', '-i', input, '-i', srt,
    '-map', '0', '-map', '-0:s?', '-map', '-0:d?', '-map', '1:0', '-c', 'copy', '-c:s', codec,
    '-metadata:s:s:0', 'language=eng', '-metadata:s:s:0', 'title=English', '-disposition:s:0', '0',
    ...(codec === 'mov_text' ? ['-movflags', '+faststart'] : []), output];
}

export interface SubtitleDeps {
  ffmpeg(): string;
  ffprobe(): string;
  /** Mappen med whisper-cli og bibliotekene. Mangler den, kan appen ikke lage undertekster. */
  whisperDir(): string | null;
  modelDir: string;
  tempRoot: string;
  model(): WhisperModel;
  gpu(): boolean;
  embed(): boolean;
  /** Stillhetsfilter (VAD). Brukes bare når modellen ligger ved whisper-cli. */
  vad?(): boolean;
  /** Overstyres i testene. */
  modelSource?: string;
  models?: Record<string, ModelInfo>;
}

export function whisperExe(dir: string): string {
  return join(dir, process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli');
}

export interface SubtitleRequest { input: string }

const progress = (percent: number | null): JobProgress => ({ percent, speedBps: null, etaSeconds: null, totalBytes: null });

export class SubtitleRunner implements JobRunner<SubtitleRequest> {
  constructor(private readonly deps: SubtitleDeps) {}

  modelPath(name: string): string {
    const info = (this.deps.models ?? (MODELS as Record<string, ModelInfo>))[name];
    return join(this.deps.modelDir, info.file);
  }

  /** Laster ned modellen og sjekker SHA-1 mot whisper.cpp. Lagres først når sjekksummen stemmer. */
  async ensureModel(name: string, onProgress: (p: JobProgress) => void, signal: AbortSignal): Promise<string> {
    const info = (this.deps.models ?? (MODELS as Record<string, ModelInfo>))[name];
    const target = this.modelPath(name);
    if (existsSync(target)) return target;
    await mkdir(this.deps.modelDir, { recursive: true });
    const part = `${target}.part`;
    const url = `${this.deps.modelSource ?? MODEL_SOURCE}/${info.file}`;
    const res = await fetch(url, { signal });
    if (!res.ok || !res.body) throw new Error(msg('err.download', { label: info.file, status: String(res.status) }));
    const total = Number(res.headers.get('content-length')) || info.bytes;
    const hash = createHash('sha1');
    let received = 0;
    let last = 0;
    const count = new Transform({
      transform(chunk: Buffer, _enc, done) {
        hash.update(chunk);
        received += chunk.length;
        const now = Date.now();
        if (now - last > 250) { last = now; onProgress(progress(Math.min(100, (received / total) * 100))); }
        done(null, chunk);
      },
    });
    try {
      await pipeline(Readable.fromWeb(res.body as never), count, createWriteStream(part), { signal });
    } catch (e) {
      await rm(part, { force: true });
      throw e;
    }
    const sum = hash.digest('hex');
    if (sum !== info.sha1) {
      await rm(part, { force: true });
      throw new Error(msg('err.badChecksum', { label: info.file }));
    }
    await rename(part, target);
    return target;
  }

  start(req: SubtitleRequest, job: Readonly<Job>, onProgress: (p: JobProgress) => void, onTitle?: (title: string) => void): JobHandle {
    const abort = new AbortController();
    let stopCurrent = () => {};
    const stopped = () => abort.signal.aborted;
    const work = join(this.deps.tempRoot, `subs-${job.id}`);
    const done = (async () => {
      const dir = this.deps.whisperDir();
      if (!dir || !existsSync(whisperExe(dir))) throw new Error(msg('err.noWhisper'));
      const source: MediaInfo = await probeMedia(this.deps.ffprobe(), req.input);
      if (!source.streams.some((s) => s.type === 'audio')) throw new Error(msg('err.noAudio'));
      await rm(work, { recursive: true, force: true });
      await mkdir(work, { recursive: true });
      try {
        const name = this.deps.model();
        if (!existsSync(this.modelPath(name))) onTitle?.(msg('job.subsModel', { title: basename(req.input), model: name }));
        const model = await this.ensureModel(name, onProgress, abort.signal);
        onTitle?.(msg('job.subs', { title: basename(req.input) }));
        if (stopped()) throw new Error(msg('err.stopped'));

        // 1. Lyden ut som WAV. Filnavnene i arbeidsmappen er rene ASCII, så whisper-cli finner dem uansett tegn i originalnavnet.
        const wav = join(work, 'audio.wav');
        onProgress(progress(0));
        const audio = runProcess(this.deps.ffmpeg(), buildAudioArgs(req.input, wav, findAudio(source.streams, 'eng')?.index));
        stopCurrent = audio.stop;
        if (stopped()) audio.stop();
        const ra = await audio.result;
        if (ra.stopped) throw new Error(msg('err.stopped'));
        if (ra.code !== 0) throw new Error(msg('err.subs', { detail: lastLine(ra.stderr) }));

        // 2. Tale til tekst.
        const outBase = join(work, 'subs');
        const threads = Math.max(1, Math.min(8, cpus().length));
        const whisper = runProcess(whisperExe(dir), buildWhisperArgs({ model, wav, outBase, gpu: this.deps.gpu(), threads,
          vadModel: this.deps.vad?.() !== false && existsSync(join(dir, VAD_MODEL)) ? join(dir, VAD_MODEL) : null }), {
          cwd: dir,
          onStderrLine: (line: string) => { const p = parseWhisperProgress(line); if (p !== null) onProgress(progress(p)); },
        });
        stopCurrent = whisper.stop;
        if (stopped()) whisper.stop();
        const rw = await whisper.result;
        if (rw.stopped) throw new Error(msg('err.stopped'));
        if (rw.code !== 0 || !existsSync(`${outBase}.srt`)) throw new Error(msg('err.subs', { detail: lastLine(rw.stderr) }));
        const text = await readFile(`${outBase}.srt`, 'utf8');
        const lines = countCues(text);

        // 3. SRT ved siden av videoen.
        const srt = srtPathFor(req.input);
        await copyFile(`${outBase}.srt`, srt);

        // 4. Inni videofilen, uten omkoding. Originalen byttes først når den nye filen er ferdig.
        const codec = this.deps.embed() ? embedCodec(req.input) : null;
        if (codec && lines > 0 && source.streams.some((s) => s.type === 'video')) {
          const temp = join(work, `embedded${extname(req.input)}`);
          const embed = runProcess(this.deps.ffmpeg(), buildEmbedArgs(req.input, `${outBase}.srt`, temp, codec));
          stopCurrent = embed.stop;
          if (stopped()) embed.stop();
          const re = await embed.result;
          if (re.stopped) throw new Error(msg('err.stopped'));
          if (re.code !== 0) throw new Error(msg('err.subs', { detail: lastLine(re.stderr) }));
          const check = await probeMedia(this.deps.ffprobe(), temp);
          if (Math.abs(check.durationSeconds - source.durationSeconds) > 1) throw new Error(msg('err.subs', { detail: 'length' }));
          await replaceFile(temp, req.input);
          return { outputPath: req.input, note: msg('note.subsEmbedded', { n: lines, srt: basename(srt) }) };
        }
        return { outputPath: srt, note: lines > 0 ? msg('note.subs', { n: lines }) : msg('note.subsNone') };
      } finally {
        await rm(work, { recursive: true, force: true });
      }
    })();
    return { done, stop: () => { abort.abort(); stopCurrent(); } };
  }
}

function lastLine(text: string): string {
  return text.trim().split(/\r?\n/).filter(Boolean).at(-1) ?? '?';
}

export function countCues(srt: string): number {
  return (srt.match(/^\d+\s*\r?\n\d{2}:\d{2}:\d{2},\d{3} --> /gm) ?? []).length;
}

/** Bytter filen ut. Går det ikke å flytte (annen disk), kopieres den. */
async function replaceFile(from: string, to: string): Promise<void> {
  const backup = `${to}.snutt-old`;
  await rename(to, backup);
  try {
    try { await rename(from, to); } catch { await copyFile(from, to); }
    const s = await stat(to);
    if (s.size === 0) throw new Error('empty');
    await rm(backup, { force: true });
  } catch (e) {
    await rm(to, { force: true });
    await rename(backup, to);
    throw e;
  }
}
