// Mapper i Konverter: alle mediefiler i mappen og undermappene, uten det som allerede er gjort.
import { existsSync, statSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';

export const VIDEO_EXTENSIONS = ['mp4', 'm4v', 'mkv', 'mov', 'avi', 'webm', 'wmv', 'asf', 'mpg', 'mpeg', 'vob', 'mts', 'm2ts', 'ts', 'dv', '3gp', '3g2', 'flv', 'divx', 'ogv'];
export const AUDIO_EXTENSIONS = ['mp3', 'flac', 'wav', 'aac', 'm4a', 'ogg', 'opus', 'wma'];
export const MEDIA_EXTENSIONS = [...VIDEO_EXTENSIONS, ...AUDIO_EXTENSIONS];

export type ConvertKind = 'tv' | 'subs';

/** Hindrer at en enorm mappe (for eksempel hele C:) fyller køen. */
export const MAX_FILES = 2000;

const TV_NAME = / \(TV\)(?: \d+)?$/;

function stem(path: string): string { return join(dirname(path), basename(path, extname(path))); }
function ext(path: string): string { return extname(path).slice(1).toLowerCase(); }

/** Hvor TV-filer lagres og hva de heter. Tom mappe betyr samme mappe som originalen. */
export interface TvTarget { dir: string; naming: 'suffix' | 'same' }
export const SAME_PLACE: TvTarget = { dir: '', naming: 'suffix' };

function samePath(a: string, b: string): boolean {
  return process.platform === 'win32' ? resolve(a).toLowerCase() === resolve(b).toLowerCase() : resolve(a) === resolve(b);
}

/**
 * TV-filen for en original, før eventuelt nummer: i TV-mappen (med samme undermapper som under mappen som ble valgt)
 * eller ved siden av originalen, og med « (TV)» bak navnet eller samme navn. Samme navn i samme mappe som en
 * MP4-original ville overskrevet den, så da brukes « (TV)» likevel.
 */
export function tvTargetPath(input: string, target: TvTarget = SAME_PLACE, root?: string): string {
  const sub = target.dir && root ? relative(root, dirname(input)) : '';
  const dir = target.dir ? join(target.dir, sub.startsWith('..') ? '' : sub) : dirname(input);
  const base = basename(input, extname(input));
  const plain = join(dir, `${base}.mp4`);
  return target.naming === 'same' && !samePath(plain, input) ? plain : join(dir, `${base} (TV).mp4`);
}

/** «Film (TV).mp4» og «Film (TV) 2.mp4» er laget av appen. */
export function isTvOutput(path: string): boolean { return TV_NAME.test(basename(path, extname(path))); }
export function hasTvVersion(path: string, target: TvTarget = SAME_PLACE, root?: string): boolean {
  const own = tvTargetPath(path, target, root);
  return !samePath(own, path) && existsSync(own);
}

/** Ligger filen i TV-mappen? Den hoppes over når en mappe gås gjennom, så TV-filer ikke blir originaler. */
export function insideDir(path: string, dir: string): boolean {
  if (!dir) return false;
  const rel = relative(resolve(dir), resolve(path));
  return !!rel && !rel.startsWith('..') && !/^[a-zA-Z]:/.test(rel);
}
export function hasSubtitles(path: string): boolean { return existsSync(`${stem(path)}.srt`) || existsSync(`${stem(path)}.en.srt`); }

/**
 * Er filen gjort fra før?
 * TV: TV-filer og filer som har en TV-versjon. Undertekster: filer med SRT, og originaler som har en TV-versjon,
 * siden det er TV-versjonen som skal ha tekst.
 */
export function alreadyDone(kind: ConvertKind, path: string, target: TvTarget = SAME_PLACE, root?: string): boolean {
  if (kind === 'tv') return isTvOutput(path) || hasTvVersion(path, target, root);
  return hasSubtitles(path) || (!isTvOutput(path) && hasTvVersion(path, target, root));
}

/** Alle filer med riktig filtype i mappen og undermappene, sortert. Skjulte filer og mapper hoppes over. */
export async function listMedia(folder: string, kind: ConvertKind, exclude = ''): Promise<string[]> {
  const allowed = kind === 'tv' ? VIDEO_EXTENSIONS : MEDIA_EXTENSIONS;
  const found: string[] = [];
  const walk = async (dir: string): Promise<void> => {
    let entries;
    try { entries = await readdir(dir, { withFileTypes: true }); } catch { return; }
    entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    for (const e of entries) {
      if (found.length >= MAX_FILES) return;
      if (e.name.startsWith('.') || e.name.startsWith('$')) continue;
      const p = join(dir, e.name);
      if (e.isDirectory()) { if (!(exclude && samePath(p, exclude))) await walk(p); }
      else if (e.isFile() && allowed.includes(ext(p))) found.push(p);
    }
  };
  await walk(folder);
  return found;
}

/** root er mappen som ble valgt, når filen ble funnet i en mappe. Undermappene under den gjenskapes i TV-mappen. */
export interface ExpandedFile { path: string; root?: string }
export interface Expanded { files: ExpandedFile[]; skipped: number }

/**
 * Valgte filer brukes som de er. Mapper gjøres om til filene i dem, uten det som er gjort fra før.
 * For TV gås ikke TV-mappen selv gjennom, så TV-filene ikke blir behandlet som originaler.
 */
export async function expandPaths(paths: string[], kind: ConvertKind, target: TvTarget = SAME_PLACE): Promise<Expanded> {
  const files: ExpandedFile[] = [];
  const seen = new Set<string>();
  const add = (f: ExpandedFile) => { if (!seen.has(f.path)) { seen.add(f.path); files.push(f); } };
  let skipped = 0;
  for (const p of paths) {
    let isDir = false;
    try { isDir = statSync(p).isDirectory(); } catch { /* finnes ikke: jobben gir feilmelding */ }
    if (!isDir) { add({ path: p }); continue; }
    // TV: TV-mappen gås ikke gjennom. Undertekster: TV-filene der skal også kunne få tekst.
    const exclude = kind === 'tv' ? target.dir : '';
    for (const f of await listMedia(p, kind, exclude)) {
      if (insideDir(f, exclude)) continue;
      if (alreadyDone(kind, f, target, p)) skipped++;
      else add({ path: f, root: p });
    }
  }
  return { files, skipped };
}
