// Ekte verktøy: laster ned yt-dlp, FFmpeg og Deno, lager testfiler og kjører hele kjeden lokalt.
// Kjører på Linux her og på Windows i GitHub Actions. Mappenavnet har æøå med vilje.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BinaryManager } from '../src/main/services/BinaryManager';
import { DownloadRunner, fetchUrlInfo, type DownloaderDeps } from '../src/main/services/DownloaderService';
import { CutRunner } from '../src/main/services/ExportService';
import { TvRunner } from '../src/main/services/TvService';
import { expandPaths } from '../src/main/services/FolderScan';
import { translateMessage } from '../src/shared/i18n';
import { SubtitleRunner } from '../src/main/services/SubtitleService';
import { JobQueue } from '../src/main/services/JobQueue';
import { JoinRunner } from '../src/main/services/JoinService';
import { ProjectStore } from '../src/main/services/ProjectStore';
import { getWaveform } from '../src/main/services/WaveformService';
import { checkForUpdate } from '../src/main/services/UpdateService';
import { NO_EFFECTS } from '../src/shared/types';
import { probeMedia } from '../src/main/services/MediaProbeService';
import { runProcess } from '../src/main/services/ProcessManager';
import type { AudioTarget, DownloadRequest, Job, Settings } from '../src/shared/types';

const root = mkdtempSync(join(tmpdir(), 'snutt-test-'));
const work = join(root, 'Blåbærsyltetøy med mellomrom');
mkdirSync(work);
const bigFile = join(work, 'stor.mp4');
const vp9File = join(work, 'vp9.webm');
const settings = { ytDlpPath: '', ffmpegPath: '', ffprobePath: '', denoPath: '' } as Settings;
const bin = new BinaryManager(process.env.SNUTT_TEST_BIN ?? join(root, 'bin'), () => settings);
let server: Server;
let base = '';
let throttle = false;
let resumedRanges = 0;

async function ffmpeg(...args: string[]) {
  const r = await runProcess(bin.require('ffmpeg'), ['-hide_banner', '-loglevel', 'error', '-y', ...args]).result;
  assert.equal(r.code, 0, r.stderr);
}

before(async () => {
  await bin.install(['ytDlp', 'ffmpeg', 'ffprobe', 'deno']);
  // 30 s video med keyframe hvert 5. sekund og tilfeldig innhold, så filen blir stor nok til å pause.
  await ffmpeg('-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '30',
    '-c:v', 'libx264', '-g', '125', '-keyint_min', '125', '-pix_fmt', 'yuv420p', '-c:a', 'aac', bigFile);
  // VP9 og Opus, som YouTube ofte gir. Samsung-TV-er spiller ikke VP9 i MP4.
  await ffmpeg('-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=300', '-t', '6',
    '-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-g', '150', '-c:a', 'libopus', vp9File);
  server = createServer((req, res) => {
    const file = req.url?.endsWith('.webm') ? vp9File : bigFile;
    const size = statSync(file).size;
    const m = req.headers.range?.match(/bytes=(\d+)-/);
    const start = m ? Number(m[1]) : 0;
    if (start > 0) resumedRanges++;
    res.writeHead(m ? 206 : 200, {
      'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': size - start,
      ...(m ? { 'Content-Range': `bytes ${start}-${size - 1}/${size}` } : {}),
    });
    res.on('error', () => {});
    void (async () => {
      for await (const chunk of createReadStream(file, { start, highWaterMark: 16 * 1024 })) {
        if (res.destroyed) return;
        res.write(chunk);
        if (throttle) await new Promise((r) => setTimeout(r, 40));
      }
      if (!res.destroyed) res.end();
    })().catch(() => {});
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}/klipp.mp4`;
}, { timeout: 600_000 });

after(() => { server?.close(); server?.closeAllConnections(); rmSync(root, { recursive: true, force: true }); });

test('alle verktøy er installert og virker', async () => {
  const status = await bin.status();
  for (const t of status) assert.ok(t.version, `${t.name} mangler versjon`);
});

test('tapsfri klipping lander på keyframe, bevarer kodek og lar originalen være', async () => {
  const before = statSync(bigFile).size;
  const queue = new JobQueue(() => {});
  queue.register('export', new CutRunner({ ffmpeg: () => bin.require('ffmpeg'), ffprobe: () => bin.require('ffprobe'), exportDir: () => '' }));
  queue.enqueue('export', 'k', { input: bigFile, startSeconds: 7, endSeconds: 15, mode: 'av' });
  const job = await waitFor(queue, (j) => ['done', 'failed'].includes(j.status));
  assert.equal(job.status, 'done', job.error ?? '');
  assert.ok(existsSync(job.outputPath!));
  assert.ok(job.outputPath!.includes('(clip 00.00.07-00.00.15)'));
  const out = await probeMedia(bin.require('ffprobe'), job.outputPath!);
  // Start 7 s faller tilbake til keyframen ved 5 s, så klippet blir omtrent 10 s.
  assert.ok(Math.abs(out.durationSeconds - 10) < 0.5, `varighet ${out.durationSeconds}`);
  assert.match(job.note ?? '', /keyframe/);
  assert.deepEqual(out.streams.map((s) => s.codec).sort(), ['aac', 'h264']);
  assert.equal(statSync(bigFile).size, before);
});

test('klipp starter på 0 i alle formater, også med omslagsbilde', async () => {
  const dir = join(work, 'formater');
  mkdirSync(dir);
  const cover = join(dir, 'omslag.png');
  await ffmpeg('-f', 'lavfi', '-i', 'testsrc2=size=64x64:rate=1', '-frames:v', '1', cover);
  const a = join(dir, 'a');
  const coverArgs = (out: string, audio: string) => [...['-i', bigFile, '-i', cover, '-map', '0:a', '-map', '1', '-c:a', audio, '-c:v', 'copy', '-disposition:v', 'attached_pic'], out];
  await ffmpeg('-i', bigFile, '-i', cover, '-map', '0', '-map', '1', '-c', 'copy', '-disposition:v:1', 'attached_pic', `${a}-omslag.mp4`);
  await ffmpeg('-i', bigFile, '-i', cover, '-map', '0:v', '-map', '0:a', '-map', '1', '-c', 'copy', `-attach`, cover, '-metadata:s:t', 'mimetype=image/png', '-map', '-1:v', `${a}.mkv`);
  await ffmpeg(...coverArgs(`${a}.mp3`, 'libmp3lame'));
  await ffmpeg(...coverArgs(`${a}.flac`, 'flac'));
  await ffmpeg(...coverArgs(`${a}.m4a`, 'aac'));
  await ffmpeg('-i', bigFile, '-map', '0:a', '-c:a', 'pcm_s16le', `${a}.wav`);
  await ffmpeg('-i', bigFile, '-map', '0:a', '-c:a', 'libopus', `${a}.opus`);
  await ffmpeg('-i', bigFile, '-c:v', 'libvpx-vp9', '-b:v', '200k', '-cpu-used', '8', '-deadline', 'realtime', '-g', '125', '-c:a', 'libopus', `${a}.webm`);
  for (const name of ['a-omslag.mp4', 'a.mkv', 'a.mp3', 'a.flac', 'a.m4a', 'a.wav', 'a.opus', 'a.webm']) {
    const input = join(dir, name);
    const queue = new JobQueue(() => {});
    queue.register('export', new CutRunner({ ffmpeg: () => bin.require('ffmpeg'), ffprobe: () => bin.require('ffprobe'), exportDir: () => join(dir) }));
    queue.enqueue('export', 'k', { input, startSeconds: 7, endSeconds: 15, mode: 'av' });
    const job = await waitFor(queue, (j) => ['done', 'failed'].includes(j.status));
    assert.equal(job.status, 'done', `${name}: ${job.error}`);
    const out = await probeMedia(bin.require('ffprobe'), job.outputPath!);
    assert.ok(out.startSeconds < 0.25, `${name} starter på ${out.startSeconds}`);
    assert.ok(out.durationSeconds >= 7.5 && out.durationSeconds < 11, `${name} varer ${out.durationSeconds}`);
    const src = await probeMedia(bin.require('ffprobe'), input);
    assert.equal(out.streams.some((s) => s.attachedPic), !name.endsWith('.mkv') && src.streams.some((s) => s.attachedPic), `${name} omslag`);
    assert.equal(out.streams.filter((s) => s.type === 'video').length, src.streams.filter((s) => s.type === 'video').length, `${name} videospor`);
  }
});

test('bare lyd: første lydspor kopieres uendret, starter på 0 og beholder omslag der beholderen tåler det', async () => {
  const dir = join(work, 'formater');
  const cases: [string, string, string, boolean][] = [
    ['a-omslag.mp4', '.m4a', 'aac', true], ['a.webm', '.opus', 'opus', false], ['a.mkv', '.m4a', 'aac', true],
  ];
  for (const [name, ext, codec, cover] of cases) {
    const queue = new JobQueue(() => {});
    queue.register('export', new CutRunner({ ffmpeg: () => bin.require('ffmpeg'), ffprobe: () => bin.require('ffprobe'), exportDir: () => join(dir, 'lyd') }));
    queue.enqueue('export', 'k', { input: join(dir, name), startSeconds: 7, endSeconds: 15, mode: 'audio' });
    const job = await waitFor(queue, (j) => ['done', 'failed'].includes(j.status));
    assert.equal(job.status, 'done', `${name}: ${job.error}`);
    assert.ok(job.outputPath!.endsWith(`(audio clip 00.00.07-00.00.15)${ext}`), job.outputPath ?? "");
    const out = await probeMedia(bin.require('ffprobe'), job.outputPath!);
    assert.deepEqual(out.streams.filter((s) => !s.attachedPic).map((s) => s.codec), [codec], name);
    assert.equal(out.streams.some((s) => s.attachedPic), cover, `${name} omslag`);
    assert.ok(out.startSeconds < 0.05, `${name} starter på ${out.startSeconds}`);
    assert.ok(Math.abs(out.durationSeconds - 8) < 0.1, `${name} varer ${out.durationSeconds}`);
    assert.equal(job.note, undefined);
  }
});

test('lydformat: omkoding gir riktig format, nøyaktig lengde, start på 0 og omslag der det passer', async () => {
  const dir = join(work, 'formater');
  const cases: [string, AudioTarget, string, string, boolean][] = [
    ['a.webm', 'mp3', '.mp3', 'mp3', false], ['a-omslag.mp4', 'mp3', '.mp3', 'mp3', true], ['a.flac', 'wav', '.wav', 'pcm_s24le', false],
    // Testfilen er 24-bit FLAC, så WAV blir 24-bit.
    ['a.mp3', 'm4a', '.m4a', 'aac', true], ['a-omslag.mp4', 'opus', '.opus', 'opus', false], ['a.wav', 'flac', '.flac', 'flac', false],
  ];
  for (const [name, target, ext, codec, cover] of cases) {
    const queue = new JobQueue(() => {});
    queue.register('export', new CutRunner({ ffmpeg: () => bin.require('ffmpeg'), ffprobe: () => bin.require('ffprobe'), exportDir: () => join(dir, 'format') }));
    queue.enqueue('export', 'k', { input: join(dir, name), startSeconds: 7, endSeconds: 15, mode: 'audio', audioFormat: target });
    const job = await waitFor(queue, (j) => ['done', 'failed'].includes(j.status));
    assert.equal(job.status, 'done', `${name} til ${target}: ${job.error}`);
    assert.ok(job.outputPath!.endsWith(ext), job.outputPath ?? '');
    const out = await probeMedia(bin.require('ffprobe'), job.outputPath!);
    assert.deepEqual(out.streams.filter((s) => !s.attachedPic).map((s) => s.codec), [codec], `${name} til ${target}`);
    assert.equal(out.streams.some((s) => s.attachedPic), cover, `${name} til ${target} omslag`);
    assert.ok(out.startSeconds < 0.05, `${name} til ${target} starter på ${out.startSeconds}`);
    assert.ok(Math.abs(out.durationSeconds - 8) < 0.1, `${name} til ${target} varer ${out.durationSeconds}`);
  }
});

test('skjøting av lyd: tapsfritt når formatene er like, ellers omkoding, med riktig samlet lengde', async () => {
  const dir = join(work, 'skjøt');
  mkdirSync(dir);
  const make = async (name: string, freq: number, codec: string[]) => {
    const p = join(dir, name);
    await ffmpeg('-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=4`, '-ar', '48000', '-ac', '2', ...codec, p);
    return p;
  };
  const o1 = await make("a1 Rock'n roll.opus", 300, ['-c:a', 'libopus']);
  const o2 = await make('a2.opus', 400, ['-c:a', 'libopus']);
  const o3 = await make('a3.opus', 500, ['-c:a', 'libopus']);
  const m = await make('b.mp3', 600, ['-c:a', 'libmp3lame']);
  const cases: [string[], AudioTarget, string, string, number][] = [
    [[o1, o2, o3], 'original', '.opus', 'opus', 12],
    [[o1, m, join(work, 'formater', 'a-omslag.mp4')], 'mp3', '.mp3', 'mp3', 38],
    [[m, o2], 'flac', '.flac', 'flac', 8],
  ];
  for (const [inputs, format, ext, codec, length] of cases) {
    const queue = new JobQueue(() => {});
    queue.register('join', new JoinRunner({ ffmpeg: () => bin.require('ffmpeg'), ffprobe: () => bin.require('ffprobe'), exportDir: () => join(dir, 'ut') }));
    queue.enqueue('join', 'j', { inputs, format });
    const job = await waitFor(queue, (j) => ['done', 'failed'].includes(j.status));
    assert.equal(job.status, 'done', `${format}: ${job.error}`);
    assert.ok(job.outputPath!.endsWith(`(joined)${ext}`), job.outputPath ?? '');
    const out = await probeMedia(bin.require('ffprobe'), job.outputPath!);
    assert.deepEqual(out.streams.filter((s) => !s.attachedPic).map((s) => s.codec), [codec], format);
    assert.ok(Math.abs(out.durationSeconds - length) < 0.2, `${format} varer ${out.durationSeconds}, ventet ${length}`);
    assert.match(job.note ?? '', format === 'original' ? /joinCopy/ : /joinEncode/);
  }
  assert.deepEqual(readdirSync(join(dir, 'ut')).filter((f) => f.startsWith('.snutt')), [], 'midlertidige lister er ryddet');
});

test('skjøt med effekter: stillhet fjernes, hastighet og krysstoning gir riktig lengde, tagger og omslag kommer med', async () => {
  const dir = join(work, 'effekter');
  mkdirSync(dir);
  // 1 s stillhet, 2 s tone, 1 s stillhet
  const padded = async (name: string, freq: number) => {
    const p = join(dir, name);
    await ffmpeg('-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=2`, '-af', 'adelay=1000:all=1,apad=pad_dur=1', '-ar', '44100', '-ac', '2', '-c:a', 'libmp3lame', p);
    return p;
  };
  const a = await padded('a.mp3', 440);
  const b = await padded('b.mp3', 660);
  const cover = join(work, 'formater', 'a-omslag.mp4');
  const run = async (inputs: string[], effects: typeof NO_EFFECTS, format: AudioTarget = 'mp3') => {
    const queue = new JobQueue(() => {});
    queue.register('join', new JoinRunner({ ffmpeg: () => bin.require('ffmpeg'), ffprobe: () => bin.require('ffprobe'), exportDir: () => join(dir, 'ut') }));
    queue.enqueue('join', 'j', { inputs, format, effects });
    const job = await waitFor(queue, (j) => ['done', 'failed'].includes(j.status));
    assert.equal(job.status, 'done', job.error ?? '');
    return { job, out: await probeMedia(bin.require('ffprobe'), job.outputPath!) };
  };
  const near = (v: number, want: number, tol: number, what: string) => assert.ok(Math.abs(v - want) < tol, `${what}: ${v}, ventet ${want}`);

  near((await run([a, b], { ...NO_EFFECTS, trimSilence: true })).out.durationSeconds, 4.4, 0.15, 'stillhet fjernet');
  near((await run([a, b], { ...NO_EFFECTS, speeds: [2, 2] })).out.durationSeconds, 4, 0.15, 'dobbel hastighet');
  near((await run([a, b], { ...NO_EFFECTS, speeds: [1, 1.25] })).out.durationSeconds, 7.2, 0.15, '1x og 1,25x');
  near((await run([a, b], { ...NO_EFFECTS, crossfade: 1, fadeIn: 1, fadeOut: 1, normalize: true })).out.durationSeconds, 7, 0.15, 'krysstoning');
  const tagged = await run([cover, a], { ...NO_EFFECTS, title: 'Min mix æøå', artist: 'Kilemann' });
  near(tagged.out.durationSeconds, 34, 0.2, 'med omslag');
  assert.ok(tagged.out.streams.some((s) => s.attachedPic), 'omslaget er med');
  const tags = await runProcess(bin.require('ffprobe'), ['-v', 'error', '-show_entries', 'format_tags=title,artist', '-of', 'json', tagged.job.outputPath!], { keepOutput: true }).result;
  assert.deepEqual(JSON.parse(tags.stdout).format.tags, { title: 'Min mix æøå', artist: 'Kilemann' });
  // Etter at stillheten er fjernet er filene 2,2 s, så 3 s krysstoning er for lang.
  await assert.rejects(run([a, b], { ...NO_EFFECTS, trimSilence: true, crossfade: 3 }), /crossfadeTooLong/);
});

test('bølgeform og lagrede klipp', async () => {
  const wave = await getWaveform(bin.require('ffmpeg'), bigFile);
  assert.ok(Math.abs(wave.peaks.length - 3000) <= 2, `topper: ${wave.peaks.length}`);
  // lavfi sine har amplitude 1/8. Kvadratrot-skalaen gir da cirka 90 av 255.
  assert.ok(Math.abs(wave.maxPeak - 90) < 5, `topp ${wave.maxPeak}`);
  const store = new ProjectStore(join(root, 'prosjekt'));
  await store.save(bigFile, { count: 2, active: 1, clips: [{ start: 1, end: 2, mode: 'audio', fmt: 'mp3' }, { start: 3, end: 4, mode: 'av', fmt: 'original' }] });
  const again = new ProjectStore(join(root, 'prosjekt'));
  assert.deepEqual((await again.load(bigFile))?.clips[0], { start: 1, end: 2, mode: 'audio', fmt: 'mp3' });
  assert.equal(await again.load(join(root, 'finnes-ikke.mp4')), null);
});

test('oppdateringssjekk mot en lokal server, og stille feil uten svar', async () => {
  const srv = createServer((_q, r) => { r.writeHead(200, { 'Content-Type': 'application/json' }); r.end(JSON.stringify({ tag_name: 'v9.1.0', html_url: 'x' })); });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(srv.address() as { port: number }).port}/latest`;
  assert.deepEqual(await checkForUpdate('0.7.0', url), { latest: '9.1.0', newer: true });
  assert.deepEqual(await checkForUpdate('9.1.0', url), { latest: '9.1.0', newer: false });
  srv.close(); srv.closeAllConnections();
  assert.equal(await checkForUpdate('0.7.0', 'http://127.0.0.1:9/finnes-ikke'), null);
});

function deps(tempRoot: string): DownloaderDeps {
  return {
    ytDlp: () => bin.require('ytDlp'),
    tools: () => ({ ffmpeg: bin.require('ffmpeg'), ffprobe: bin.require('ffprobe'), deno: bin.locate('deno').path }),
    tempRoot, embedThumbnail: () => false, removeSponsors: () => true,
  };
}

async function waitFor(queue: JobQueue, pred: (j: Job) => boolean, ms = 120_000): Promise<Job> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const j = queue.list()[0];
    if (j && pred(j)) return j;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`Tidsavbrudd: ${JSON.stringify(queue.list()[0])}`);
}

test('yt-dlp henter info og laster ned til mappe med æøå', async () => {
  throttle = false;
  const dest = join(work, 'ned 1');
  const d = deps(join(root, 'tmp1'));
  const info = await fetchUrlInfo(d, base);
  assert.ok(info.title.length > 0);
  const queue = new JobQueue(() => {});
  queue.register('download', new DownloadRunner(d));
  const req: DownloadRequest = { url: base, title: 'x', mode: 'video', quality: 'best', container: 'mp4', audioFormat: 'mp3', destination: dest };
  queue.enqueue('download', 'x', req);
  const job = await waitFor(queue, (j) => ['done', 'failed'].includes(j.status));
  assert.equal(job.status, 'done', job.error ?? '');
  assert.ok(job.outputPath!.startsWith(dest), job.outputPath ?? '');
  assert.equal(statSync(job.outputPath!).size > 0, true);
});

test('lydnedlasting omkoder til MP3', async () => {
  throttle = false;
  const dest = join(work, 'ned lyd');
  const queue = new JobQueue(() => {});
  queue.register('download', new DownloadRunner(deps(join(root, 'tmp3'))));
  queue.enqueue('download', 'x', { url: base, title: 'x', mode: 'audio', quality: 'best', container: 'mp4', audioFormat: 'mp3', destination: dest } satisfies DownloadRequest);
  const job = await waitFor(queue, (j) => ['done', 'failed'].includes(j.status));
  assert.equal(job.status, 'done', job.error ?? '');
  assert.ok(job.outputPath!.endsWith('.mp3'), job.outputPath ?? '');
  assert.equal(job.title, 'klipp', 'tittelen fra yt-dlp erstatter adressen');
  const out = await probeMedia(bin.require('ffprobe'), job.outputPath!);
  assert.ok(out.streams.some((s) => s.codec === 'mp3'));
});

test('pause stopper prosessen, fortsett fullfører, avbryt fjerner delfiler', async () => {
  throttle = true;
  const dest = join(work, 'ned 2');
  const tempRoot = join(root, 'tmp2');
  const queue = new JobQueue(() => {});
  queue.register('download', new DownloadRunner(deps(tempRoot)));
  const req: DownloadRequest = { url: base, title: 'x', mode: 'video', quality: 'best', container: 'mp4', audioFormat: 'mp3', destination: dest };
  const id = queue.enqueue('download', 'x', req);
  await waitFor(queue, (j) => (j.progress.percent ?? 0) > 30);
  queue.pause(id);
  const paused = await waitFor(queue, (j) => j.status === 'paused');
  const pausedAt = paused.progress.percent!;
  assert.ok(readdirSync(tempRoot).length > 0, 'delfil skal ligge igjen');
  throttle = false;
  queue.resume(id);
  const done = await waitFor(queue, (j) => ['done', 'failed'].includes(j.status));
  assert.equal(done.status, 'done', done.error ?? '');
  assert.ok(resumedRanges > 0, 'fortsett skal hente resten, ikke starte fra null');
  const resumed = await probeMedia(bin.require('ffprobe'), done.outputPath!);
  assert.ok(Math.abs(resumed.durationSeconds - 30) < 0.5, `varighet ${resumed.durationSeconds}`);
  assert.ok(pausedAt < 100);

  throttle = true;
  const q2 = new JobQueue(() => {});
  q2.register('download', new DownloadRunner(deps(join(root, 'tmp4'))));
  const id2 = q2.enqueue('download', 'y', { ...req, destination: join(work, 'ned 3') });
  await waitFor(q2, (j) => (j.progress.percent ?? 0) > 1);
  q2.cancel(id2);
  await waitFor(q2, (j) => j.status === 'canceled');
  await new Promise((r) => setTimeout(r, 500));
  assert.deepEqual(readdirSync(join(root, 'tmp4')), []);
  assert.equal(existsSync(join(work, 'ned 3')) && readdirSync(join(work, 'ned 3')).length > 0, false);
  throttle = false;
});

test('MP4-nedlasting blir TV-vennlig: VP9 og Opus kodes om til H.264 og AAC, H.264 og AAC kopieres', async () => {
  throttle = false;
  const queue = new JobQueue(() => {});
  queue.register('download', new DownloadRunner(deps(join(root, 'tmp5'))));
  const req: DownloadRequest = { url: base.replace('klipp.mp4', 'vp9.webm'), title: 'x', mode: 'video', quality: 'best', container: 'mp4', audioFormat: 'mp3', destination: join(work, 'ned tv') };
  queue.enqueue('download', 'x', req);
  const job = await waitFor(queue, (j) => ['done', 'failed'].includes(j.status));
  assert.equal(job.status, 'done', job.error ?? '');
  assert.ok(job.outputPath!.endsWith('.mp4'));
  assert.ok(job.note, 'køen sier fra om omkodingen');
  const out = await probeMedia(bin.require('ffprobe'), job.outputPath!);
  assert.deepEqual(out.streams.filter((s) => !s.attachedPic).map((s) => s.codec), ['h264', 'aac']);
  assert.equal(out.streams.find((s) => s.type === 'video')!.pixFmt, 'yuv420p');
  assert.ok(Math.abs(out.durationSeconds - 6) < 0.3, `varighet ${out.durationSeconds}`);
  assert.deepEqual(readdirSync(join(work, 'ned tv')), [job.outputPath!.split(/[\\/]/).pop()], 'ingen midlertidig fil blir liggende');

  const q2 = new JobQueue(() => {});
  q2.register('download', new DownloadRunner(deps(join(root, 'tmp6'))));
  q2.enqueue('download', 'y', { ...req, url: base, destination: join(work, 'ned tv 2') });
  const job2 = await waitFor(q2, (j) => ['done', 'failed'].includes(j.status));
  assert.equal(job2.status, 'done', job2.error ?? '');
  assert.equal(job2.note, undefined, 'H.264 og AAC kodes ikke om');
});

test('klipp som TV-vennlig MP4: omkoding gir nøyaktig lengde fra 0, kopi lander på keyframe', async () => {
  const queue = new JobQueue(() => {});
  queue.register('export', new CutRunner({ ffmpeg: () => bin.require('ffmpeg'), ffprobe: () => bin.require('ffprobe'), exportDir: () => join(work, 'tv klipp') }));
  queue.enqueue('export', 'a', { input: vp9File, startSeconds: 1.3, endSeconds: 3.8, mode: 'tv' });
  const a = await waitFor(queue, (j) => ['done', 'failed'].includes(j.status));
  assert.equal(a.status, 'done', a.error ?? '');
  assert.ok(a.outputPath!.endsWith('.mp4'));
  const outA = await probeMedia(bin.require('ffprobe'), a.outputPath!);
  assert.deepEqual(outA.streams.map((s) => s.codec), ['h264', 'aac']);
  assert.ok(Math.abs(outA.durationSeconds - 2.5) < 0.15, `varighet ${outA.durationSeconds}`);
  assert.ok(outA.startSeconds < 0.05, `start ${outA.startSeconds}`);

  const q2 = new JobQueue(() => {});
  q2.register('export', new CutRunner({ ffmpeg: () => bin.require('ffmpeg'), ffprobe: () => bin.require('ffprobe'), exportDir: () => join(work, 'tv klipp') }));
  q2.enqueue('export', 'b', { input: bigFile, startSeconds: 7, endSeconds: 12, mode: 'tv' });
  const b = await waitFor(q2, (j) => ['done', 'failed'].includes(j.status));
  assert.equal(b.status, 'done', b.error ?? '');
  const outB = await probeMedia(bin.require('ffprobe'), b.outputPath!);
  assert.deepEqual(outB.streams.map((s) => s.codec), ['h264', 'aac']);
  assert.ok(b.note, 'kopiert H.264 starter på keyframen ved 5 s');
});

test('flere filer TV-vennlige: VP9 kodes om ved siden av, H.264 og AAC i MP4 hoppes over', async () => {
  const queue = new JobQueue(() => {});
  queue.register('tv', new TvRunner({ ffmpeg: () => bin.require('ffmpeg'), ffprobe: () => bin.require('ffprobe') }));
  const dir = join(work, 'tv mange');
  mkdirSync(dir, { recursive: true });
  const webm = join(dir, 'Snutt æøå.webm');
  await ffmpeg('-i', vp9File, '-c', 'copy', webm);
  const a = queue.enqueue('tv', 'a', { input: webm });
  const b = queue.enqueue('tv', 'b', { input: bigFile });
  const done = await waitFor(queue, () => queue.list().every((j) => ['done', 'failed'].includes(j.status)));
  void done;
  const [ja, jb] = [a, b].map((id) => queue.list().find((j) => j.id === id)!);
  assert.equal(ja.status, 'done', ja.error ?? '');
  assert.equal(ja.outputPath, join(dir, 'Snutt æøå (TV).mp4'));
  const out = await probeMedia(bin.require('ffprobe'), ja.outputPath!);
  assert.deepEqual(out.streams.map((s) => s.codec), ['h264', 'aac']);
  assert.ok(Math.abs(out.durationSeconds - 6) < 0.3);
  assert.equal(jb.status, 'done', jb.error ?? '');
  assert.equal(jb.outputPath, bigFile, 'ingen ny fil for en fil som allerede er TV-vennlig');
  assert.match(jb.note ?? '', /tvAlready/);
});

test('gamle videoformater blir TV-vennlige: linjeflettet MPEG-2 i VOB, odde mål og WMV', async () => {
  const dir = join(work, 'gamle');
  mkdirSync(dir, { recursive: true });
  // DVD-lignende: linjeflettet MPEG-2 (25i, øverste halvbilde først) med MP2-lyd i MPEG-PS. Bredden er odde.
  const vob = join(dir, 'Ferie 1998.vob');
  await ffmpeg('-f', 'lavfi', '-i', 'testsrc2=size=721x576:rate=50', '-f', 'lavfi', '-i', 'sine', '-t', '4',
    '-vf', 'tinterlace=interleave_top,setfield=tff', '-c:v', 'mpeg2video', '-flags', '+ilme+ildct', '-b:v', '6M',
    '-c:a', 'mp2', '-f', 'vob', vob);
  const wmv = join(dir, 'Gammel mobil.wmv');
  await ffmpeg('-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=15', '-f', 'lavfi', '-i', 'sine', '-t', '3', '-c:v', 'wmv2', '-c:a', 'wmav2', wmv);
  const src = await probeMedia(bin.require('ffprobe'), vob);
  assert.equal(src.streams.find((s) => s.type === 'video')!.fieldOrder, 'tt', 'testfilen er linjeflettet');

  const queue = new JobQueue(() => {});
  queue.register('tv', new TvRunner({ ffmpeg: () => bin.require('ffmpeg'), ffprobe: () => bin.require('ffprobe') }));
  const ids = [vob, wmv].map((input) => queue.enqueue('tv', input, { input }));
  await waitFor(queue, () => queue.list().every((j) => ['done', 'failed'].includes(j.status)));
  const [jv, jw] = ids.map((id) => queue.list().find((j) => j.id === id)!);
  assert.equal(jv.status, 'done', jv.error ?? '');
  assert.equal(jw.status, 'done', jw.error ?? '');

  const out = await runProcess(bin.require('ffprobe'), ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height,field_order,avg_frame_rate', '-of', 'json', jv.outputPath!], { keepOutput: true }).result;
  const v = JSON.parse(out.stdout).streams[0];
  assert.deepEqual([v.codec_name, v.width, v.height, v.field_order, v.avg_frame_rate], ['h264', 720, 576, 'progressive', '50/1'], JSON.stringify(v));
  const ov = await probeMedia(bin.require('ffprobe'), jv.outputPath!);
  assert.deepEqual(ov.streams.map((s) => s.codec), ['h264', 'aac']);
  assert.ok(Math.abs(ov.durationSeconds - 4) < 0.3, `varighet ${ov.durationSeconds}`);
  const ow = await probeMedia(bin.require('ffprobe'), jw.outputPath!);
  assert.deepEqual(ow.streams.map((s) => s.codec), ['h264', 'aac']);
  assert.ok(jw.outputPath!.endsWith('Gammel mobil (TV).mp4'));
});

// Krever whisper-cli (SNUTT_TEST_WHISPER) og nett til Hugging Face. Kjøres i GitHub Actions.
test('undertekster: engelsk tale blir SRT ved siden av og legges inn i MP4 uten omkoding', { skip: !process.env.SNUTT_TEST_WHISPER }, async () => {
  const dir = join(work, 'tekst æøå');
  mkdirSync(dir, { recursive: true });
  const video = join(dir, 'Tale.mp4');
  await ffmpeg('-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=25', '-i', join(process.cwd(), 'tests', 'fixtures', 'jfk.mp3'), '-shortest',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', video);
  const before = await probeMedia(bin.require('ffprobe'), video);
  assert.ok(existsSync(join(process.cwd(), process.env.SNUTT_TEST_WHISPER!, 'ggml-silero-v6.2.0.bin')), 'stillhetsfilteret følger med og brukes');
  const runner = new SubtitleRunner({
    ffmpeg: () => bin.require('ffmpeg'), ffprobe: () => bin.require('ffprobe'), whisperDir: () => join(process.cwd(), process.env.SNUTT_TEST_WHISPER!),
    modelDir: join(root, 'models'), tempRoot: join(root, 'tmp-subs'), model: () => 'tiny.en' as never, gpu: () => true, embed: () => true,
    models: { 'tiny.en': { file: 'ggml-tiny.en.bin', sha1: 'c78c86eb1a8faa21b369bcd33207cc90d64ae9df', bytes: 75 * 2 ** 20 } },
  });
  const queue = new JobQueue(() => {});
  queue.register('subs', runner);
  queue.enqueue('subs', 'tale', { input: video });
  const job = await waitFor(queue, (j) => ['done', 'failed'].includes(j.status), 600_000);
  assert.equal(job.status, 'done', job.error ?? '');
  assert.equal(job.outputPath, video);
  const srt = readFileSync(join(dir, 'Tale.srt'), 'utf8');
  assert.match(srt, /^1\r?\n00:00:0\d,\d{3} --> /, srt);
  assert.match(srt.toLowerCase(), /country/, srt);
  const after = await probeMedia(bin.require('ffprobe'), video);
  assert.deepEqual(after.streams.map((s) => s.codec), ['h264', 'aac', 'mov_text']);
  assert.ok(Math.abs(after.durationSeconds - before.durationSeconds) < 0.1);
  assert.equal(readdirSync(dir).filter((f) => f.includes('snutt-old')).length, 0, 'ingen reservefil blir liggende');

  // Andre gang finnes Tale.srt, så den nye blir Tale.en.srt, og undertekstene i videoen byttes ut, ikke dobles.
  queue.enqueue('subs', 'tale 2', { input: video });
  const again = await waitFor(queue, (j) => ['done', 'failed'].includes(j.status), 600_000);
  assert.equal(again.status, 'done', again.error ?? '');
  assert.ok(existsSync(join(dir, 'Tale.en.srt')));
  assert.equal((await probeMedia(bin.require('ffprobe'), video)).streams.filter((s) => s.type === 'subtitle').length, 1);
});

test('TV-vennlig beholder undertekster: tekstspor blir mov_text, og SRT-filer ved siden av følger med', async () => {
  const dir = join(work, 'tv tekst');
  mkdirSync(dir, { recursive: true });
  const srt = join(dir, 'Serie.en.srt');
  writeFileSync(srt, '1\n00:00:00,500 --> 00:00:02,000\nHello there\n\n2\n00:00:02,500 --> 00:00:04,000\nGeneral Kenobi\n');
  writeFileSync(join(dir, 'Serie.srt'), '1\n00:00:00,500 --> 00:00:02,000\nHei\n');
  const mkv = join(dir, 'Serie.mkv');
  await ffmpeg('-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=25', '-f', 'lavfi', '-i', 'sine', '-i', srt, '-t', '5',
    '-map', '0', '-map', '1', '-map', '2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'ac3', '-c:s', 'srt', mkv);
  const queue = new JobQueue(() => {});
  queue.register('tv', new TvRunner({ ffmpeg: () => bin.require('ffmpeg'), ffprobe: () => bin.require('ffprobe') }));
  queue.enqueue('tv', 'serie', { input: mkv });
  const job = await waitFor(queue, (j) => ['done', 'failed'].includes(j.status));
  assert.equal(job.status, 'done', job.error ?? '');
  assert.match(job.note ?? '', /tvAudioOnly/, 'bare lyden kodes om');
  assert.equal(translateMessage('en', job.note ?? ''), 'Only the audio was re-encoded to AAC. The video was copied without loss. Subtitles: 1 tracks from the file and 2 subtitle files came along.');
  const out = await probeMedia(bin.require('ffprobe'), job.outputPath!);
  assert.deepEqual(out.streams.map((s) => s.codec), ['h264', 'aac', 'mov_text']);
  assert.ok(existsSync(join(dir, 'Serie (TV).srt')) && existsSync(join(dir, 'Serie (TV).en.srt')));
  const text = await runProcess(bin.require('ffmpeg'), ['-loglevel', 'error', '-i', job.outputPath!, '-map', '0:s:0', '-f', 'srt', '-'], { keepOutput: true }).result;
  assert.match(text.stdout, /General Kenobi/);
});

test('jevnt lydnivå: lav lyd i en TV-vennlig fil blir løftet til rundt -16 LUFS, og videoen kopieres', async () => {
  const dir = join(work, 'lydnivå');
  mkdirSync(dir, { recursive: true });
  const quiet = join(dir, 'Stille.mp4');
  await ffmpeg('-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=500,volume=0.02', '-t', '6',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', quiet);
  const queue = new JobQueue(() => {});
  queue.register('tv', new TvRunner({ ffmpeg: () => bin.require('ffmpeg'), ffprobe: () => bin.require('ffprobe'), normalize: () => true }));
  queue.enqueue('tv', 'stille', { input: quiet });
  const job = await waitFor(queue, (j) => ['done', 'failed'].includes(j.status));
  assert.equal(job.status, 'done', job.error ?? '');
  assert.equal(job.outputPath, join(dir, 'Stille (TV).mp4'), 'også en TV-vennlig fil får TV-versjon når lyden skal jevnes ut');
  assert.equal(translateMessage('en', job.note ?? ''), 'Only the audio was re-encoded to AAC. The video was copied without loss. The volume was evened out.');
  const measure = async (file: string) => {
    const r = await runProcess(bin.require('ffmpeg'), ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128', '-f', 'null', '-'], { keepOutput: true }).result;
    const m = [...r.stderr.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].at(-1);
    return Number(m?.[1]);
  };
  const before = await measure(quiet), after = await measure(job.outputPath!);
  assert.ok(before < -30, `testfilen er lav: ${before}`);
  assert.ok(Math.abs(after + 16) < 2.5, `etter utjevning: ${after} LUFS`);
  const out = await probeMedia(bin.require('ffprobe'), job.outputPath!);
  assert.deepEqual(out.streams.map((s) => s.codec), ['h264', 'aac']);
});

test('egen TV-mappe med samme navn: undermapper gjenskapes, TV-vennlige filer kopieres, og SRT følger med', async () => {
  const src = join(work, 'serie kilde'), s1 = join(src, 'Sesong 1'), tvDir = join(work, 'TV-mappe æøå');
  mkdirSync(s1, { recursive: true });
  const webm = join(s1, 'Ep 1.webm');
  await ffmpeg('-i', vp9File, '-c', 'copy', webm);
  writeFileSync(join(s1, 'Ep 1.en.srt'), '1\\n00:00:00,500 --> 00:00:02,000\\nHello\\n');
  const ready = join(s1, 'Ep 2.mp4');
  await ffmpeg('-i', bigFile, '-t', '3', '-c', 'copy', ready);
  const target = { dir: tvDir, naming: 'same' as const };
  const queue = new JobQueue(() => {});
  queue.register('tv', new TvRunner({ ffmpeg: () => bin.require('ffmpeg'), ffprobe: () => bin.require('ffprobe'), target: () => target, quality: () => 'fast' }));
  const { files } = await expandPaths([src], 'tv', target);
  for (const f of files) queue.enqueue('tv', f.path, { input: f.path, root: f.root });
  await waitFor(queue, () => queue.list().every((j) => ['done', 'failed'].includes(j.status)));
  for (const j of queue.list()) assert.equal(j.status, 'done', j.error ?? '');
  assert.deepEqual(readdirSync(join(tvDir, 'Sesong 1')).sort(), ['Ep 1.en.srt', 'Ep 1.mp4', 'Ep 2.mp4']);
  const copied = queue.list().find((j) => j.outputPath?.endsWith('Ep 2.mp4'))!;
  assert.equal(translateMessage('en', copied.note ?? ''), 'Already TV-friendly, so it was copied without re-encoding.');
  assert.deepEqual((await probeMedia(bin.require('ffprobe'), join(tvDir, 'Sesong 1', 'Ep 1.mp4'))).streams.map((s) => s.codec), ['h264', 'aac']);
  assert.ok(existsSync(webm) && existsSync(ready), 'originalene røres ikke');
  const again = await expandPaths([src], 'tv', target);
  assert.deepEqual([again.files.length, again.skipped], [0, 2], 'kjøres mappen igjen, er alt gjort');
});

test('alle lydspor blir med i TV-filen, med engelsk først, og språket beholdes', async () => {
  const mkv = join(work, 'To språk.mkv');
  await ffmpeg('-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=300', '-f', 'lavfi', '-i', 'sine=frequency=900', '-t', '6',
    '-map', '0', '-map', '1', '-map', '2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a:0', 'aac', '-c:a:1', 'ac3', '-metadata:s:a:0', 'language=ger', '-metadata:s:a:1', 'language=eng', mkv);
  const queue = new JobQueue(() => {});
  queue.register('tv', new TvRunner({ ffmpeg: () => bin.require('ffmpeg'), ffprobe: () => bin.require('ffprobe'), audioLang: () => 'eng' }));
  queue.enqueue('tv', 'x', { input: mkv });
  const job = await waitFor(queue, (j) => ['done', 'failed'].includes(j.status));
  assert.equal(job.status, 'done', job.error ?? '');
  assert.equal(job.warning, undefined);
  const out = await probeMedia(bin.require('ffprobe'), job.outputPath!);
  assert.deepEqual(out.streams.filter((s) => s.type === 'audio').map((s) => [s.codec, s.language]), [['aac', 'eng'], ['aac', 'ger']]);
  assert.match(translateMessage('en', job.note ?? ''), /2 audio tracks were kept/);
});

test('skadde filer: nuller, tom fil og nettside forklares, og en avkortet video gir advarsel', async () => {
  const dir = join(work, 'skadde');
  mkdirSync(dir);
  const queue = new JobQueue(() => {});
  queue.register('tv', new TvRunner({ ffmpeg: () => bin.require('ffmpeg'), ffprobe: () => bin.require('ffprobe'), quality: () => 'fast' }));
  const run = async (name: string, data: Buffer) => {
    const input = join(dir, name);
    writeFileSync(input, data);
    const id = queue.enqueue('tv', name, { input });
    return waitFor(queue, (j) => j.id === id && ['done', 'failed'].includes(j.status));
  };
  assert.match((await run('nuller.avi', Buffer.alloc(300_000))).error ?? '', /fileZeros/);
  assert.match((await run('tom.avi', Buffer.alloc(0))).error ?? '', /fileEmpty/);
  assert.match((await run('side.avi', Buffer.from('<!DOCTYPE html><html><body>404</body></html>'))).error ?? '', /fileWebPage/);
  for (const ext of ['avi', 'mkv']) {
    const whole = join(work, `hel.${ext}`);
    await ffmpeg('-i', bigFile, '-c:v', 'mpeg4', '-q:v', '5', '-c:a', 'libmp3lame', whole);
    const data = readFileSync(whole);
    const ok = await run(`hel.${ext}`, data);
    assert.deepEqual([ok.status, ok.warning], ['done', undefined], `${ext}: en hel fil gir ingen advarsel`);
    const cut = await run(`halv.${ext}`, data.subarray(0, Math.floor(data.length / 2)));
    assert.equal(cut.status, 'done', cut.error ?? '');
    assert.match(translateMessage('en', cut.warning ?? ''), /but the original should be 0:30/, ext);
    // Torrent som aldri ble ferdig: hodet og slutten finnes, men midten er nuller. MKV har tidsstempler, så der blir lengden riktig likevel.
    if (ext !== 'avi') continue;
    const holes = Buffer.from(data);
    holes.fill(0, Math.floor(data.length * 0.3), Math.floor(data.length * 0.9));
    const hole = await run(`hull.${ext}`, holes);
    assert.match(hole.warning ?? '', /tvShort/);
  }
  assert.deepEqual(readdirSync(dir).filter((f) => f.startsWith('.snutt')), [], 'ingen midlertidige filer står igjen');
});

test('avbrutt TV-jobb etterlater ingen halv fil, og stopAll venter på oppryddingen', async () => {
  const dir = join(work, 'avbrutt');
  mkdirSync(dir);
  const input = join(dir, 'Lang.webm');
  await ffmpeg('-stream_loop', '20', '-i', vp9File, '-c', 'copy', input);
  const queue = new JobQueue(() => {});
  queue.register('tv', new TvRunner({ ffmpeg: () => bin.require('ffmpeg'), ffprobe: () => bin.require('ffprobe'), quality: () => 'best' }));
  queue.enqueue('tv', 'x', { input });
  await waitFor(queue, () => readdirSync(dir).some((f) => f.startsWith('.snutt-tv-')));
  assert.ok(!existsSync(join(dir, 'Lang (TV).mp4')), 'navnet brukes først når filen er ferdig');
  await queue.stopAll(20_000);
  assert.deepEqual(readdirSync(dir), ['Lang.webm']);
});
