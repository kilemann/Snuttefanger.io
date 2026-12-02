// Mapper i Konverter: alle mediefiler i mappen og undermappene, uten det som allerede er gjort.
import { existsSync, statSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';

export const VIDEO_EXTENSIONS = ['mp4', 'm4v', 'mkv', 'mov', 'avi', 'webm', 'wmv', 'asf', 'mpg', 'mpeg', 'vob', 'mts', 'm2ts', 'ts', 'dv', '3gp', '3g2', 'flv', 'divx', 'ogv'];
export const AUDIO_EXTENSIONS = ['mp3', 'flac', 'wav', 'aac', 'm4a', 'ogg', 'opus', 'wma'];
export const MEDIA_EXTENSIONS = [...VIDEO_EXTENSIONS, ...AUDIO_EXTENSIONS];

export type ConvertKind = 'tv' | 'subs';

/** Hindrer at en enorm mappe (for eksempel hele C:) fyller køen. */
export const MAX_FILES = 2000;

const TV_NAME = / \(TV\)(?: \d+)?$/;

function stem(path: string): string { return join(dirname(path), basename(path, extname(path))); }
function ext(path: string): string { return extname(path).slice(1).toLowerCase(); }

/** «Film (TV).mp4» og «Film (TV) 2.mp4» er laget av appen. */
export function isTvOutput(path: string): boolean { return TV_NAME.test(basename(path, extname(path))); }
export function hasTvVersion(path: string): boolean { return existsSync(`${stem(path)} (TV).mp4`); }
export function hasSubtitles(path: string): boolean { return existsSync(`${stem(path)}.srt`) || existsSync(`${stem(path)}.en.srt`); }

/**
 * Er filen gjort fra før?
 * TV: TV-filer og filer som har en TV-versjon. Undertekster: filer med SRT, og originaler som har en TV-versjon,
 * siden det er TV-versjonen som skal ha tekst.
 */
export function alreadyDone(kind: ConvertKind, path: string): boolean {
  if (kind === 'tv') return isTvOutput(path) || hasTvVersion(path);
  return hasSubtitles(path) || (!isTvOutput(path) && hasTvVersion(path));
}

/** Alle filer med riktig filtype i mappen og undermappene, sortert. Skjulte filer og mapper hoppes over. */
export async function listMedia(folder: string, kind: ConvertKind): Promise<string[]> {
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
      if (e.isDirectory()) await walk(p);
      else if (e.isFile() && allowed.includes(ext(p))) found.push(p);
    }
  };
  await walk(folder);
  return found;
}

export interface Expanded { files: string[]; skipped: number }

/** Valgte filer brukes som de er. Mapper gjøres om til filene i dem, uten det som er gjort fra før. */
export async function expandPaths(paths: string[], kind: ConvertKind): Promise<Expanded> {
  const files: string[] = [];
  let skipped = 0;
  for (const p of paths) {
    let isDir = false;
    try { isDir = statSync(p).isDirectory(); } catch { /* finnes ikke: jobben gir feilmelding */ }
    if (!isDir) { files.push(p); continue; }
    for (const f of await listMedia(p, kind)) {
      if (alreadyDone(kind, f)) skipped++;
      else files.push(f);
    }
  }
  return { files: [...new Set(files)], skipped };
}
