import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { assetsFor, parseChecksum } from '../src/main/services/BinaryManager';
import { assertHttpUrl, buildDownloadArgs, buildInfoArgs, extractError, hasPlaylistParam, outputTemplate, parseInfoJson, parseProgressLine, subtitleArgs } from '../src/main/services/DownloaderService';
import { audioExtension, audioPlan, buildCoverArgs, buildCutArgs, isAudioTarget, cutOptions, outputExtension, parseOutTime, validateCut } from '../src/main/services/ExportService';
import { QueueStore, trimFinished } from '../src/main/services/QueueStore';
import { clock, explainHead, missingVideo } from '../src/main/services/FileCheck';
import { JobQueue, type JobHandle } from '../src/main/services/JobQueue';
import { parseProbe } from '../src/main/services/MediaProbeService';
import { sanitizeSettings } from '../src/main/services/SettingsService';
import type { DownloadRequest, Job, MediaInfo, Settings } from '../src/shared/types';
import { compareVersions, ytDlpAgeDays } from '../src/shared/versions';
import { cutOutputPath, safeFileName } from '../src/main/services/ExportService';
import { buildJoinArgs, buildJoinGraph, concatList, hasEffects, joinPlan, outputLength, parseSilence, sanitizeEffects } from '../src/main/services/JoinService';
import { PeakCollector } from '../src/main/services/WaveformService';
import { snapToQuiet } from '../src/shared/waveform';
import { alreadyTvFriendly, buildTvArgs, copySidecarSubtitles, tvNote, tvOutputPath, tvPlan, tvReady, withNormalize } from '../src/main/services/TvService';
import { QueueWatch } from '../src/main/services/QueueWatch';
import { NO_EFFECTS } from '../src/shared/types';
import { alreadyDone, expandPaths, insideDir, isTvOutput, listMedia, tvTargetPath } from '../src/main/services/FolderScan';
import { buildAudioArgs, buildEmbedArgs, buildWhisperArgs, countCues, embedCodec, isWhisperModel, parseWhisperProgress, srtPathFor } from '../src/main/services/SubtitleService';
import { languageFromLocale, msg, translate, translateMessage } from '../src/shared/i18n';

const tools = { ffmpeg: '/x/ffmpeg', deno: '/x/deno' };
const req: DownloadRequest = { url: 'https://a.no/v', title: 't', mode: 'video', quality: 1080, container: 'mp4', audioFormat: 'mp3', destination: '/d' };

test('bare http og https godtas', () => {
  assert.equal(assertHttpUrl(' https://a.no/x '), 'https://a.no/x');
  assert.throws(() => assertHttpUrl('file:///etc/passwd'));
  assert.throws(() => assertHttpUrl('--exec=calc'));
});

test('URL står alltid etter -- så den ikke kan bli et yt-dlp-valg', () => {
  for (const a of [buildInfoArgs(req.url, tools), buildDownloadArgs(req, tools, '/t', { embedThumbnail: true, removeSponsors: false })]) {
    assert.deepEqual(a.slice(-2), ['--', req.url]);
  }
});

test('videovalg begrenser oppløsning og filformat', () => {
  const a = buildDownloadArgs(req, tools, '/t', { embedThumbnail: false, removeSponsors: false });
  assert.equal(a[a.indexOf('-S') + 1], 'vcodec:h264,res:1080,acodec:aac', 'MP4 foretrekker H.264 og AAC foran oppløsning');
  assert.equal(a[a.indexOf('--merge-output-format') + 1], 'mp4');
  assert.ok(!a.includes('--embed-thumbnail'));
  assert.equal(a[a.indexOf('before_dl:SNUTTTITLE %(title)s') - 1], '--print', 'tittelen skrives ut før nedlasting');
  const best = buildDownloadArgs({ ...req, quality: 'best' }, tools, '/t', { embedThumbnail: false, removeSponsors: false });
  assert.equal(best[best.indexOf('-S') + 1], 'vcodec:h264,acodec:aac');
  const mkv = buildDownloadArgs({ ...req, container: 'mkv' }, tools, '/t', { embedThumbnail: false, removeSponsors: false });
  assert.equal(mkv[mkv.indexOf('-S') + 1], 'res:1080', 'MKV henter beste kvalitet som før');
  assert.ok(!buildDownloadArgs({ ...req, container: 'mkv', quality: 'best' }, tools, '/t', { embedThumbnail: false, removeSponsors: false }).includes('-S'));
});

test('WAV får ikke innebygd miniatyrbilde', () => {
  const a = buildDownloadArgs({ ...req, mode: 'audio', audioFormat: 'wav' }, tools, '/t', { embedThumbnail: true, removeSponsors: false });
  assert.ok(a.includes('-x') && !a.includes('--embed-thumbnail'));
});

test('tolker fremdrift og feil fra yt-dlp', () => {
  const p = parseProgressLine('SNUTTPROG {"status":"downloading","downloaded_bytes":50,"total_bytes":200,"speed":10,"eta":15}');
  assert.deepEqual(p, { percent: 25, speedBps: 10, etaSeconds: 15, totalBytes: 200 });
  assert.equal(parseProgressLine('tilfeldig'), null);
  assert.equal(extractError('WARNING: x\nERROR: Video unavailable\n'), 'Video unavailable');
});

test('spilleliste avvises med forklaring og høyder sorteres', () => {
  assert.throws(() => parseInfoJson('{"_type":"playlist","entries":[]}'), /playlistEmpty/);
  const i = parseInfoJson(JSON.stringify({ title: 'T', formats: [{ vcodec: 'h264', height: 720 }, { vcodec: 'none', height: 999 }, { vcodec: 'vp9', height: 1080 }, { vcodec: 'h264', height: 720 }] }));
  assert.deepEqual(i.heights, [1080, 720]);
});

test('klippekommando kopierer strømmer og overskriver aldri', () => {
  const a = buildCutArgs('in.mp4', 1.5, 3, 'ut.mp4');
  assert.ok(a.includes('-n'));
  assert.equal(a[a.indexOf('-c') + 1], 'copy');
  assert.ok(a.indexOf('-ss') < a.indexOf('-i'));
  assert.equal(a.at(-1), 'ut.mp4');
  assert.equal(parseOutTime('out_time_us=2500000'), 2.5);
  assert.throws(() => validateCut(5, 5, 10));
  assert.throws(() => validateCut(0, 20, 10));
  validateCut(0, 10, 10);
});

test('omslagsbilde hentes fra egen inngang, og FLAC kodes tapsfritt på nytt', () => {
  const a = buildCutArgs('in.mp4', 1, 2, 'ut.mp4', { cover: { index: 2, outputVideoIndex: 1 } });
  assert.equal(a.filter((x) => x === '-i').length, 2);
  assert.ok(a.includes('1:2') && a.includes('0:V?') && !a.includes('0'.concat(':v?')));
  assert.equal(a[a.indexOf('-disposition:v:1') + 1], 'attached_pic');
  const plain = buildCutArgs('in.mp4', 1, 2, 'ut.mp4');
  assert.equal(plain.filter((x) => x === '-i').length, 1);
  const flac = buildCutArgs('in.flac', 1, 2, 'ut.flac', { encodeFlac: true });
  assert.equal(flac[flac.indexOf('-c:a') + 1], 'flac');
  const info = parseProbe(JSON.stringify({ format: { duration: '9' }, streams: [
    { index: 0, codec_type: 'video', codec_name: 'av1' }, { index: 1, codec_type: 'audio', codec_name: 'opus' },
    { index: 2, codec_type: 'video', codec_name: 'png', disposition: { attached_pic: 1 } },
  ] }), '/m/a.mp4', 5);
  assert.deepEqual(cutOptions(info), { cover: { index: 2, outputVideoIndex: 1 }, encodeFlac: false, audioOnly: false });
  // Bare lyd: Opus havner i .opus, som ikke kan ha omslag, og bare første lydspor tas med.
  assert.equal(outputExtension(info, 'audio'), '.opus');
  assert.deepEqual(cutOptions(info, 'audio'), { cover: undefined, encodeFlac: false, audioOnly: true, encode: undefined });
  const withCover = buildCutArgs('in.mp4', 1, 2, 'ut.m4a', { audioOnly: true, cover: { index: 2, outputVideoIndex: 0 } });
  assert.equal(withCover.filter((x) => x === '-i').length, 1, 'omslaget legges på i eget steg');
  const step2 = buildCoverArgs('lyd.m4a', 'in.mp4', 2, 'ut.m4a');
  assert.deepEqual(step2.slice(step2.indexOf('-map')), ['-map', '0:a', '-map', '1:2', '-c', 'copy', '-disposition:v:0', 'attached_pic', '-map_metadata', '0', 'ut.m4a']);
  const audio = buildCutArgs('in.mp4', 1, 2, 'ut.opus', { audioOnly: true });
  assert.deepEqual(audio.filter((x, i) => audio[i - 1] === '-map'), ['0:a:0']);
  assert.ok(audio.indexOf('-ss') > audio.indexOf('-i'), 'bare lyd kuttes nøyaktig etter -i');
  assert.equal(audio[audio.indexOf('-t') + 1], '1.000');
});

test('lydspor får en beholder som tar kodeken uendret', () => {
  assert.equal(audioExtension('aac'), '.m4a');
  assert.equal(audioExtension('mp3'), '.mp3');
  assert.equal(audioExtension('pcm_s16le'), '.wav');
  assert.equal(audioExtension('vorbis'), '.ogg');
  assert.equal(audioExtension('dts'), '.mka');
  const noAudio = parseProbe(JSON.stringify({ format: { duration: '9' }, streams: [{ index: 0, codec_type: 'video', codec_name: 'h264' }] }), '/m/a.mp4', 5);
  assert.throws(() => outputExtension(noAudio, 'audio'), /noAudio/);
});

test('sjekksummer leses fra alle tre formatene', () => {
  const h = 'a'.repeat(64);
  assert.equal(parseChecksum(`${h}  yt-dlp.exe\n${'b'.repeat(64)}  annet`, 'yt-dlp.exe'), h);
  assert.equal(parseChecksum(`${h} *fil.zip`, 'fil.zip'), h);
  assert.equal(parseChecksum(`\nAlgorithm : SHA256\nHash      : ${h.toUpperCase()}\nPath      : C:\\x.zip`, null), h);
  assert.equal(parseChecksum(`${h}  annet`, 'yt-dlp.exe'), null);
  assert.equal(assetsFor('win32').length, 3);
});

test('ffprobe-data tolkes, og omslagsbilde regnes ikke som video', () => {
  const m = parseProbe(JSON.stringify({ format: { duration: '10.5', format_name: 'flac', bit_rate: '900000' }, streams: [
    { codec_type: 'audio', codec_name: 'flac', channels: 2, sample_rate: '44100' },
    { codec_type: 'video', codec_name: 'mjpeg', disposition: { attached_pic: 1 } },
  ] }), '/m/a.flac', 5);
  assert.equal(m.durationSeconds, 10.5);
  assert.deepEqual(m.streams.map((s) => s.type), ['audio', 'other']);
  assert.throws(() => parseProbe('{"format":{}}', 'a', 1));
});

test('ugyldige innstillinger faller tilbake til standard', () => {
  const d = { downloadDir: '/d', exportDir: '', quality: 'best', container: 'mp4', audioFormat: 'mp3', maxDownloads: 3, embedThumbnail: true, ytDlpPath: '', ffmpegPath: '', ffprobePath: '', denoPath: '', language: 'en', checkUpdates: true, dismissedVersion: '' } as Settings;
  const s = sanitizeSettings({ quality: 123 as never, maxDownloads: 99, audioFormat: 'flac' }, d);
  assert.equal(s.quality, 'best'); assert.equal(s.maxDownloads, 3); assert.equal(s.audioFormat, 'flac');
  const withTv = { ...d, tvQuality: 'better' } as Settings;
  assert.equal(sanitizeSettings({ tvQuality: 'ultra' as never }, withTv).tvQuality, 'better');
  assert.equal(sanitizeSettings({ tvQuality: 'best' }, withTv).tvQuality, 'best');
  assert.equal(sanitizeSettings({ skin: 'rainbow' }, { ...withTv, skin: 'dark' }).skin, 'rainbow');
  assert.equal(sanitizeSettings({ skin: 'neon' as never }, { ...withTv, skin: 'dark' }).skin, 'dark');
  const all = { ...withTv, skin: 'dark', notifyDone: true, autoUpdateYtDlp: true, ytSubs: 'real', tvNormalize: false, tvDir: '', tvNaming: 'suffix', tvAudioLang: 'original' } as Settings;
  const fresh2 = sanitizeSettings({}, all);
  assert.deepEqual([fresh2.notifyDone, fresh2.autoUpdateYtDlp, fresh2.ytSubs, fresh2.tvNormalize], [true, true, 'real', false]);
  assert.equal(sanitizeSettings({ ytSubs: 'alle' as never }, all).ytSubs, 'real');
  assert.equal(sanitizeSettings({ tvNormalize: true, ytSubs: 'auto' }, all).ytSubs, 'auto');
});

function fakeRunner() {
  const live: { job: Job; resolve(): void; reject(e: Error): void; stopped: boolean }[] = [];
  const cleaned: string[] = [];
  return {
    live, cleaned,
    runner: {
      start(_p: unknown, job: Readonly<Job>): JobHandle {
        const entry: any = { job, stopped: false };
        const done = new Promise<{ outputPath?: string }>((res, rej) => {
          entry.resolve = () => res({ outputPath: 'x' });
          entry.reject = rej;
        });
        live.push(entry);
        return { done, stop() { entry.stopped = true; entry.reject(new Error('Stoppet')); } };
      },
      async cleanup(job: Readonly<Job>) { cleaned.push(job.id); },
    },
  };
}
const tick = () => new Promise((r) => setImmediate(r));

test('køen respekterer grensen og starter neste når en blir ferdig', async () => {
  const q = new JobQueue(() => {});
  const f = fakeRunner();
  q.register('download', f.runner);
  q.setLimit('download', 1);
  q.enqueue('download', 'a', {}); q.enqueue('download', 'b', {});
  assert.equal(f.live.length, 1);
  f.live[0].resolve(); await tick();
  assert.equal(f.live.length, 2);
  assert.equal(q.list().find((j) => j.title === 'a')!.status, 'done');
});

test('pause beholder delfiler, avbryt rydder, og fortsett starter på nytt', async () => {
  const q = new JobQueue(() => {});
  const f = fakeRunner();
  q.register('download', f.runner);
  const id = q.enqueue('download', 'a', {});
  q.pause(id); await tick();
  assert.equal(q.list()[0].status, 'paused');
  assert.equal(f.cleaned.length, 0);
  q.resume(id);
  assert.equal(q.list()[0].status, 'running');
  q.cancel(id); await tick();
  assert.equal(q.list()[0].status, 'canceled');
  assert.deepEqual(f.cleaned, [id]);
});

test('feil vises, og Prøv igjen kjører jobben på nytt', async () => {
  const q = new JobQueue(() => {});
  const f = fakeRunner();
  q.register('download', f.runner);
  const id = q.enqueue('download', 'a', {});
  f.live[0].reject(new Error('Bom')); await tick();
  assert.equal(q.list()[0].error, 'Bom');
  q.retry(id);
  assert.equal(q.list()[0].status, 'running');
  assert.equal(f.live.length, 2);
});

test('versjonsnummeret er likt i package.json, nettsiden, infovinduet og endringsloggen', () => {
  const v = JSON.parse(readFileSync('package.json', 'utf8')).version;
  const page = readFileSync('index.html', 'utf8');
  assert.ok(page.includes(`<span class="ver" id="ver">v${v}</span>`), 'nettsiden');
  assert.ok(page.includes(`<b>v${v}</b>`), 'versjonslisten på nettsiden');
  assert.ok(readFileSync('src/renderer/views/InfoDialog.tsx', 'utf8').includes(`['v${v}',`), 'infovinduet');
  assert.ok(readFileSync('CHANGELOG.md', 'utf8').includes(`## ${v} (`), 'endringsloggen');
});

test('meldinger fra hovedprosessen oversettes når de vises, også nestede', () => {
  const m = msg('err.clipN', { n: 2, inner: msg('err.noAudio') });
  assert.equal(translateMessage('en', m), 'Clip 2: This file has no audio.');
  assert.equal(translateMessage('nb', m), 'Klipp 2: Filen har ingen lyd.');
  assert.equal(translateMessage('nb', 'ERROR fra yt-dlp'), 'ERROR fra yt-dlp');
  assert.equal(translate('nb', 'note.keyframe', { s: 2.25 }).startsWith('Klippet ble 2,3 s'), true);
  assert.equal(translate('en', 'note.keyframe', { s: 2.25 }).startsWith('The clip is 2.3 s'), true);
  assert.equal(languageFromLocale('nb-NO'), 'nb');
  assert.equal(languageFromLocale('nn'), 'nb');
  assert.equal(languageFromLocale('en-US'), 'en');
  assert.equal(languageFromLocale('sv-SE'), 'en');
});

test('språkinnstillingen godtar bare norsk og engelsk', () => {
  const d = { downloadDir: '/d', exportDir: '', quality: 'best', container: 'mp4', audioFormat: 'mp3', maxDownloads: 3, embedThumbnail: true, ytDlpPath: '', ffmpegPath: '', ffprobePath: '', denoPath: '', language: 'nb', checkUpdates: true, dismissedVersion: '' } as Settings;
  assert.equal(sanitizeSettings({ language: 'en' }, d).language, 'en');
  assert.equal(sanitizeSettings({ language: 'de' as never }, d).language, 'nb');
});

test('lydformat: original kopierer, andre formater kodes om med mindre lyden allerede har formatet', () => {
  const opus = parseProbe(JSON.stringify({ format: { duration: '9' }, streams: [{ index: 0, codec_type: 'video', codec_name: 'av1' }, { index: 1, codec_type: 'audio', codec_name: 'opus' }] }), '/m/a.mp4', 5);
  assert.deepEqual(audioPlan(opus), { ext: '.opus', encode: undefined });
  assert.deepEqual(audioPlan(opus, 'opus'), { ext: '.opus', encode: undefined });
  assert.deepEqual(audioPlan(opus, 'mp3'), { ext: '.mp3', encode: ['-c:a', 'libmp3lame', '-q:a', '0'] });
  assert.deepEqual(audioPlan(opus, 'm4a'), { ext: '.m4a', encode: ['-c:a', 'aac', '-b:a', '256k'] });
  assert.deepEqual(audioPlan(opus, 'wav'), { ext: '.wav', encode: ['-c:a', 'pcm_s16le'] });
  const flac24 = parseProbe(JSON.stringify({ format: { duration: '9' }, streams: [{ index: 0, codec_type: 'audio', codec_name: 'flac', bits_per_raw_sample: '24' }] }), '/m/a.flac', 5);
  assert.deepEqual(audioPlan(flac24, 'wav'), { ext: '.wav', encode: ['-c:a', 'pcm_s24le'] });
  assert.deepEqual(audioPlan(flac24, 'flac').encode, ['-c:a', 'flac']);
  // Omkoding søker før -i (nøyaktig når FFmpeg dekoder). Kopiering kutter etter -i.
  const enc = buildCutArgs('in.mp4', 1, 2, 'ut.mp3', { audioOnly: true, encode: ['-c:a', 'libmp3lame', '-q:a', '0'] });
  assert.ok(enc.indexOf('-ss') < enc.indexOf('-i'));
  assert.ok(!enc.includes('copy') && enc.includes('libmp3lame'));
  assert.ok(isAudioTarget('mp3') && isAudioTarget('original') && !isAudioTarget('ogg') && !isAudioTarget('toString'));
});

const audioInfo = (path: string, codec: string, rate = 48000, channels = 2, extra: object[] = []) => parseProbe(JSON.stringify({ format: { duration: '4' }, streams: [
  { index: 0, codec_type: 'audio', codec_name: codec, sample_rate: String(rate), channels }, ...extra,
] }), path, 5);

test('skjøting: like lydfiler kopieres, ulike kodes om, og Original nektes når formatene er ulike', () => {
  const opus = [audioInfo('/a.opus', 'opus'), audioInfo('/b.opus', 'opus')];
  assert.deepEqual(joinPlan(opus, 'original'), { ext: '.opus', method: 'copy' });
  assert.deepEqual(joinPlan(opus, 'opus'), { ext: '.opus', method: 'copy' });
  assert.equal(joinPlan(opus, 'mp3').method, 'encode');
  const mixed = [audioInfo('/a.mp3', 'mp3', 44100), audioInfo('/b.opus', 'opus')];
  assert.throws(() => joinPlan(mixed, 'original'), /joinMismatch/);
  const plan = joinPlan(mixed, 'mp3');
  assert.deepEqual([plan.method, plan.ext, plan.sampleRate, plan.channels], ['encode', '.mp3', 44100, 2]);
  assert.equal(joinPlan(mixed, 'opus').sampleRate, 48000, 'Opus krever 48 kHz');
  // Omslag hindrer ikke tapsfri skjøting, men et videospor gjør det.
  const covered = [audioInfo('/a.m4a', 'aac', 44100, 2, [{ index: 1, codec_type: 'video', codec_name: 'png', disposition: { attached_pic: 1 } }]), audioInfo('/b.m4a', 'aac', 44100)];
  assert.equal(joinPlan(covered, 'original').method, 'copy');
  const video = parseProbe(JSON.stringify({ format: { duration: '4' }, streams: [{ index: 0, codec_type: 'video', codec_name: 'h264' }, { index: 1, codec_type: 'audio', codec_name: 'aac', sample_rate: '44100', channels: 2 }] }), '/v.mp4', 5);
  assert.throws(() => joinPlan([video, covered[1]], 'original'), /joinMismatch/);
  assert.throws(() => joinPlan([opus[0]], 'mp3'), /joinCount/);
  const flac = [audioInfo('/a.flac', 'flac', 44100), audioInfo('/b.flac', 'flac', 44100)];
  assert.equal(joinPlan(flac, 'original').method, 'encode');
});

test('skjøting: concat-listen tåler apostrof, og omkoding bygger én filtergraf', () => {
  assert.equal(concatList(["/m/Rock'n roll.mp3", '/m/b.mp3']), "file '/m/Rock'\\''n roll.mp3'\nfile '/m/b.mp3'\n");
  const copy = buildJoinArgs(['/a', '/b'], '/l.txt', { ext: '.opus', method: 'copy' }, '/ut.opus');
  assert.deepEqual(copy.slice(copy.indexOf('-f'), copy.indexOf('-f') + 6), ['-f', 'concat', '-safe', '0', '-i', '/l.txt']);
  const enc = buildJoinArgs(['/a', '/b', '/c'], '/l.txt', { ext: '.mp3', method: 'encode', encode: ['-c:a', 'libmp3lame'], sampleRate: 44100, channels: 1 }, '/ut.mp3');
  assert.equal(enc.filter((x) => x === '-i').length, 3);
  assert.match(enc[enc.indexOf('-filter_complex') + 1], /aresample=44100.*channel_layouts=mono.*\[a0\]\[a1\]\[a2\]concat=n=3:v=0:a=1\[j\];\[j\]anull\[out\]$/);
});

test('delt FFmpeg-bygg: DLL-ene følger med, men ikke ffplay', () => {
  const ff = assetsFor('win32').find((a) => a.provides.includes('ffmpeg'))!;
  assert.match(ff.url, /win64-gpl-shared\.zip$/);
  for (const f of ['avcodec-63.dll', 'avformat-63.dll', 'avutil-61.dll', 'swresample-7.dll', 'avfilter-12.dll', 'swscale-10.dll', 'avdevice-63.dll']) assert.ok(ff.companions!.test(f), f);
  for (const f of ['ffplay.exe', 'ffmpeg.exe', 'evil.dll', 'avcodec.dll.exe']) assert.ok(!ff.companions!.test(f), f);
  assert.equal(assetsFor('linux').find((a) => a.provides.includes('ffmpeg'))!.companions, undefined);
});

test('effekter: bare lydendringer krever omkoding, og ugyldige verdier rettes', () => {
  assert.equal(hasEffects(NO_EFFECTS), false);
  assert.equal(hasEffects({ ...NO_EFFECTS, title: 'x', cover: false }), false);
  assert.equal(hasEffects({ ...NO_EFFECTS, speeds: [1, 1] }), false);
  assert.equal(hasEffects({ ...NO_EFFECTS, speeds: [1, 1.25] }), true);
  const e = sanitizeEffects({ speeds: [3, 1.25], fadeIn: -2, fadeOut: 99, crossfade: Number.NaN, title: 'a\nb', trimSilence: 'ja' as never }, 3);
  assert.deepEqual([e.speeds, e.fadeIn, e.fadeOut, e.crossfade, e.title, e.trimSilence], [[1, 1.25, 1], 0, 30, 0, 'a b', false]);
  const opus = [audioInfo('/a.opus', 'opus'), audioInfo('/b.opus', 'opus')];
  assert.throws(() => joinPlan(opus, 'original', { ...NO_EFFECTS, normalize: true }), /joinEffectsOriginal/);
  assert.equal(joinPlan(opus, 'opus', { ...NO_EFFECTS, fadeIn: 1 }).method, 'encode', 'samme format, men effekt: må kodes om');
});

test('stillhet: start og slutt finnes, 0,1 s beholdes, og en helt stille fil beholdes', () => {
  const log = 'silence_start: 0\nsilence_end: 1.5 | silence_duration: 1.5\nsilence_start: 3.2\nsilence_end: 3.6 | silence_duration: 0.4\nsilence_start: 8.4';
  assert.deepEqual(parseSilence(log, 10), { start: 1.4, end: 8.5 });
  assert.deepEqual(parseSilence('silence_start: 0\nsilence_end: 10 | x', 10), { start: 0, end: 10 });
  assert.deepEqual(parseSilence('', 10), { start: 0, end: 10 });
  // Stillhet bare i midten røres ikke.
  assert.deepEqual(parseSilence('silence_start: 4\nsilence_end: 5 | x', 10), { start: 0, end: 10 });
  // FFmpeg kan avslutte siste stillhet nøyaktig ved filslutt.
  assert.deepEqual(parseSilence('silence_start: 9\nsilence_end: 10 | x', 10), { start: 0, end: 9.1 });
});

test('effektgrafen: krysstoning, hastighet, utjevning og fade i riktig rekkefølge', () => {
  const plan = { ext: '.mp3', method: 'encode' as const, encode: ['-c:a', 'libmp3lame'], sampleRate: 44100, channels: 2 };
  const fx = { ...NO_EFFECTS, speeds: [2, 2, 2], normalize: true, fadeIn: 1, fadeOut: 2, crossfade: 1 };
  const g = buildJoinGraph(3, plan, fx, [{ start: 0.5, end: 4 }, { start: 0, end: 4 }, { start: 0, end: 4 }], [4, 4, 4]);
  assert.match(g, /\[0:a:0\]atrim=start=0\.5:end=4,asetpts=PTS-STARTPTS,atempo=2,aresample=44100/);
  assert.match(g, /\[a0\]\[a1\]acrossfade=d=1:c1=tri:c2=tri\[x1\];\[x1\]\[a2\]acrossfade=d=1/);
  // 3,5/2 + 4/2 + 4/2 − 2 krysstoninger à 1 s = 3,75 s. Fade ut på 2 s kappes til halve lengden (1,875 s).
  assert.match(g, /\[x2\]loudnorm=I=-16:TP=-1\.5:LRA=11,aresample=44100,afade=t=in:st=0:d=1,afade=t=out:st=1\.875:d=1\.875\[out\]$/);
  assert.equal(outputLength([{ start: 0, end: 4 }, { start: 0, end: 4 }], { ...NO_EFFECTS, speeds: [0.5, 0.5] }), 16);
  // Første fil i 1x og neste i 1,25x: 4 + 3,2 s.
  assert.equal(outputLength([{ start: 0, end: 4 }, { start: 0, end: 4 }], { ...NO_EFFECTS, speeds: [1, 1.25] }), 7.2);
  const mixedGraph = buildJoinGraph(2, plan, { ...NO_EFFECTS, speeds: [1, 1.25] }, null, [4, 4]);
  assert.match(mixedGraph, /^\[0:a:0\]aresample=44100.*;\[1:a:0\]atempo=1\.25,aresample=44100/);
  const plain = buildJoinGraph(2, plan, NO_EFFECTS, null, [4, 4]);
  assert.match(plain, /concat=n=2:v=0:a=1\[j\];\[j\]anull\[out\]$/);
  const args = buildJoinArgs(['/a', '/b'], '/l', plan, '/o.mp3', { ...NO_EFFECTS, title: 'Min mix', artist: 'Meg' }, null, [4, 4], { path: '/a', index: 1 });
  assert.deepEqual(args.slice(args.indexOf('-map'), args.indexOf('-map') + 8), ['-map', '[out]', '-map', '2:1', '-c:v', 'copy', '-disposition:v:0', 'attached_pic']);
  assert.ok(args.includes('title=Min mix') && args.includes('artist=Meg'));
});

test('bølgeform: topper per 10 ms, også når sampler deles mellom bitene', () => {
  const pc = new PeakCollector();
  const buf = Buffer.alloc(80 * 2 * 3);
  buf.writeInt16LE(-32768, 10);
  buf.writeInt16LE(8192, 80 * 2 + 4);
  pc.push(buf.subarray(0, 161)); pc.push(buf.subarray(161));
  assert.deepEqual([...pc.finish()], [255, 128, 0]);
  const wave = { peaksPerSecond: 100, peaks: Uint8Array.from([90, 80, 70, 5, 60, 5, 90, 90]), maxPeak: 90 };
  assert.equal(snapToQuiet(wave, 0.04, 0.03), 0.03, 'nærmeste av to like stille punkter');
  assert.equal(snapToQuiet(wave, 0.07, 0.01), 0.07);
  assert.equal(snapToQuiet({ peaksPerSecond: 100, peaks: new Uint8Array(), maxPeak: 0 }, 1.23), 1.23);
});

test('versjoner: nyere versjon oppdages, og yt-dlp-alder leses fra versjonsnummeret', () => {
  assert.ok(compareVersions('0.7.0', '0.6.1') > 0);
  assert.ok(compareVersions('v0.10.0', '0.9.9') > 0, 'tallene sammenlignes som tall, ikke tekst');
  assert.equal(compareVersions('v0.7.0', '0.7.0'), 0);
  assert.ok(compareVersions('0.6.1', '0.7.0') < 0);
  assert.equal(ytDlpAgeDays('2026.10.26', new Date(Date.UTC(2026, 10, 7))), 12);
  assert.equal(ytDlpAgeDays('2026.10.26.232912', new Date(Date.UTC(2026, 11, 26))), 61);
  assert.equal(ytDlpAgeDays('nightly', new Date()), null);
  assert.equal(ytDlpAgeDays(null), null);
});

test('klippnavn blir trygge filnavn i Windows', () => {
  assert.equal(safeFileName('  Refreng: "Bonfire" / drop?  '), 'Refreng Bonfire drop');
  assert.equal(safeFileName('slutt...'), 'slutt');
  assert.equal(safeFileName('CON'), 'CON_');
  assert.equal(safeFileName('a\u0007b'), 'a b');
  assert.equal(safeFileName('   '), '');
  assert.equal(safeFileName('x'.repeat(300)).length, 120);
  assert.ok(cutOutputPath('/m/video.mp4', 1, 2, '/ut', '.mp3', 'clip', 'Mitt beste klipp').endsWith('Mitt beste klipp.mp3'));
  assert.ok(cutOutputPath('/m/video.mp4', 1, 2, '/ut', '.mp3', 'clip', '').endsWith('video (clip 00.00.01-00.00.02).mp3'));
  const d = { downloadDir: '/d', exportDir: '', quality: 'best', container: 'mp4', audioFormat: 'mp3', maxDownloads: 3, embedThumbnail: true, ytDlpPath: '', ffmpegPath: '', ffprobePath: '', denoPath: '', language: 'nb', checkUpdates: true, dismissedVersion: '' } as Settings;
  assert.equal(sanitizeSettings({ checkUpdates: false, dismissedVersion: '0.7.1' }, d).checkUpdates, false);
  assert.equal(sanitizeSettings({ checkUpdates: 'nei' as never }, d).checkUpdates, true);
  // Oppgradering fra 0.8: de nye mappene arver mappene som gjaldt før.
  const fresh = { ...d, quickMp3Dir: '/musikk', cutDownloadDir: '/video', cutDownloadMode: 'video', joinDir: '', removeSponsors: true, whisperModel: 'small.en', subsGpu: true, subsEmbed: true, subsVad: true, tvQuality: 'better', skin: 'dark', notifyDone: true, autoUpdateYtDlp: true, ytSubs: 'real', tvNormalize: false, tvDir: '', tvNaming: 'suffix', tvAudioLang: 'original' } as Settings;
  const old = sanitizeSettings({ downloadDir: '/mine', exportDir: '/klipp' }, fresh);
  assert.deepEqual([old.quickMp3Dir, old.cutDownloadDir, old.joinDir, old.cutDownloadMode], ['/mine', '/mine', '/klipp', 'video']);
  const neu = sanitizeSettings({}, fresh);
  assert.deepEqual([neu.quickMp3Dir, neu.cutDownloadDir, neu.joinDir], ['/musikk', '/video', '']);
  const own = sanitizeSettings({ downloadDir: '/mine', quickMp3Dir: '/mp3', cutDownloadDir: '/til-klipp', joinDir: '', cutDownloadMode: 'audio' }, fresh);
  assert.deepEqual([own.quickMp3Dir, own.cutDownloadDir, own.joinDir, own.cutDownloadMode], ['/mp3', '/til-klipp', '', 'audio']);
  assert.equal(sanitizeSettings({ cutDownloadMode: 'gif' as never }, fresh).cutDownloadMode, 'video');
});

test('TV-vennlig MP4: bare det som ikke er H.264 eller AAC kodes om, og omslaget kopieres', () => {
  const probe = (streams: object[]) => parseProbe(JSON.stringify({ format: { duration: '10' }, streams }), '/a/x.mp4', 1);
  const vp9 = probe([{ index: 0, codec_type: 'video', codec_name: 'vp9', pix_fmt: 'yuv420p' }, { index: 1, codec_type: 'audio', codec_name: 'opus' },
    { index: 2, codec_type: 'video', codec_name: 'mjpeg', disposition: { attached_pic: 1 } }]);
  const p = tvPlan(vp9)!;
  assert.deepEqual([p.encodeVideo, p.audio, p.coverIndex], [true, [{ index: 1, encode: true }], 2]);
  const a = buildTvArgs('/a/x.mp4', '/a/y.mp4', p);
  assert.equal(a[a.indexOf('-c:v:0') + 1], 'libx264');
  assert.deepEqual([a[a.indexOf('-preset') + 1], a[a.indexOf('-crf') + 1]], ['medium', '18'], 'Bedre er standard');
  const fast = buildTvArgs('/a/x.mp4', '/a/y.mp4', p, undefined, 'fast');
  assert.deepEqual([fast[fast.indexOf('-preset') + 1], fast[fast.indexOf('-crf') + 1]], ['veryfast', '20']);
  const best = buildTvArgs('/a/x.mp4', '/a/y.mp4', p, undefined, 'best');
  assert.deepEqual([best[best.indexOf('-preset') + 1], best[best.indexOf('-crf') + 1]], ['slow', '17']);
  assert.equal(a[a.indexOf('-pix_fmt') + 1], 'yuv420p');
  assert.equal(a[a.indexOf('-c:a:0') + 1], 'aac');
  assert.equal(a[a.indexOf('-c:v:1') + 1], 'copy');
  assert.ok(a.includes('0:2') && !a.includes('-ss'), 'uten klipping kommer omslaget fra samme inndata');

  const h264 = probe([{ index: 0, codec_type: 'video', codec_name: 'h264', pix_fmt: 'yuv420p' }, { index: 1, codec_type: 'audio', codec_name: 'opus' }]);
  const q = tvPlan(h264)!;
  assert.deepEqual([q.encodeVideo, q.audio[0].encode, tvReady(q)], [false, true, false]);
  const b = buildTvArgs('/a/x.mp4', '/a/y.mp4', q, { start: 2, end: 5 });
  assert.equal(b[b.indexOf('-c:v:0') + 1], 'copy');
  assert.deepEqual(b.slice(b.indexOf('-ss'), b.indexOf('-ss') + 4), ['-ss', '2.000', '-to', '5.000']);

  assert.equal(tvPlan(probe([{ index: 0, codec_type: 'video', codec_name: 'h264', pix_fmt: 'yuv420p10le' }]))!.encodeVideo, true, '10 bit H.264 spilles ikke overalt');
  // Linjeflettet video: fjernes ved omkoding, men kopiert H.264 beholder merkingen.
  const mpeg2 = tvPlan(probe([{ index: 0, codec_type: 'video', codec_name: 'mpeg2video', pix_fmt: 'yuv420p', field_order: 'tt' }]))!;
  assert.equal(mpeg2.deinterlace, true);
  const v = buildTvArgs('/a/x.vob', '/a/y.mp4', mpeg2);
  assert.match(v[v.indexOf('-filter:v:0') + 1], /^bwdif=mode=send_field.*,scale=trunc\(iw\/2\)\*2:trunc\(ih\/2\)\*2$/);
  assert.equal(tvPlan(probe([{ index: 0, codec_type: 'video', codec_name: 'h264', pix_fmt: 'yuv420p', field_order: 'tt' }]))!.deinterlace, false);
  assert.equal(tvPlan(probe([{ index: 0, codec_type: 'video', codec_name: 'vp9', pix_fmt: 'yuv420p', field_order: 'progressive' }]))!.deinterlace, false);
  assert.ok(!buildTvArgs('/a/x.mp4', '/a/y.mp4', { videoIndex: 0, encodeVideo: false, audio: [] }).includes('-filter:v:0'), 'ingen filter når videoen kopieres');
  assert.equal(tvReady(tvPlan(probe([{ index: 0, codec_type: 'video', codec_name: 'h264', pix_fmt: 'yuv420p' }, { index: 1, codec_type: 'audio', codec_name: 'aac' }]))!), true);
  assert.equal(tvPlan(probe([{ index: 0, codec_type: 'audio', codec_name: 'aac' }])), undefined);
  assert.equal(outputExtension(h264, 'tv'), '.mp4');
});

test('spillelister: liste med valgbare videoer, undermappe og nummer foran filnavnet', () => {
  const i = parseInfoJson(JSON.stringify({ _type: 'playlist', title: 'Min liste', channel: 'Kanal', entries: [
    { url: 'https://www.youtube.com/watch?v=a', title: 'Sang A', duration: 200 },
    { url: 'https://www.youtube.com/watch?v=b', title: '[Private video]', duration: null },
    { url: 'javascript:alert(1)', title: 'Farlig' },
    { webpage_url: 'https://example.com/c', title: '' },
  ] }));
  assert.equal(i.playlist!.title, 'Min liste');
  assert.equal(i.playlist!.uploader, 'Kanal');
  assert.deepEqual(i.playlist!.entries.map((e) => [e.title, e.unavailable]), [['Sang A', false], ['[Private video]', true], ['https://example.com/c', false]]);
  assert.equal(parseInfoJson(JSON.stringify({ title: 'T', formats: [] }), 'https://www.youtube.com/watch?v=x&list=PL1').inPlaylist, true);
  assert.equal(hasPlaylistParam('https://www.youtube.com/watch?v=x'), false);
  const req: DownloadRequest = { url: 'https://example.com/v', title: 't', mode: 'audio', quality: 'best', container: 'mp4', audioFormat: 'mp3', destination: '/d' };
  assert.equal(outputTemplate(req), '%(title).150B [%(id)s].%(ext)s');
  assert.equal(outputTemplate({ ...req, playlistIndex: 3, playlistCount: 12 }), '03 - %(title).150B.%(ext)s');
  assert.equal(outputTemplate({ ...req, playlistIndex: 7, playlistCount: 150 }), '007 - %(title).150B.%(ext)s');
  const tools = { ffmpeg: '/bin/ffmpeg', deno: null };
  assert.ok(buildInfoArgs('https://e.com/x', tools, true).includes('--yes-playlist'), 'spillelisten hentes når brukeren ber om det');
  assert.ok(buildInfoArgs('https://e.com/x', tools).includes('--flat-playlist'));
  const a = buildDownloadArgs(req, tools, '/t', { embedThumbnail: false, removeSponsors: true });
  assert.equal(a[a.indexOf('--sponsorblock-remove') + 1], 'sponsor');
  assert.equal(a[a.indexOf('--playlist-items') + 1], '1', 'hver jobb laster ned én video');
  assert.ok(!buildDownloadArgs(req, tools, '/t', { embedThumbnail: false, removeSponsors: false }).includes('--sponsorblock-remove'));
});

test('flere filer TV-vennlige: nytt navn med (TV), og ferdige MP4-filer hoppes over', () => {
  const dir = mkdtempSync(join(tmpdir(), 'snutt-tv-'));
  const input = join(dir, 'Film.webm');
  assert.equal(tvOutputPath(input), join(dir, 'Film (TV).mp4'));
  writeFileSync(join(dir, 'Film (TV).mp4'), '');
  assert.equal(tvOutputPath(input), join(dir, 'Film (TV) 2.mp4'));
  const ready = { videoIndex: 0, encodeVideo: false, audio: [{ index: 1, encode: false }] };
  assert.equal(alreadyTvFriendly('/a/x.MP4', ready), true);
  assert.equal(alreadyTvFriendly('/a/x.mkv', ready), false, 'MKV flyttes til MP4');
  assert.equal(alreadyTvFriendly('/a/x.mp4', { ...ready, audio: [{ index: 1, encode: true }] }), false);
});

test('undertekster: whisper-argumenter, fremdrift, filnavn og innlegging', () => {
  const a = buildWhisperArgs({ model: '/m/ggml-small.en.bin', wav: '/t/audio.wav', outBase: '/t/subs', gpu: false, threads: 8 });
  assert.equal(a[a.indexOf('-l') + 1], 'en');
  assert.ok(a.includes('-osrt') && a.includes('-pp') && a.includes('-ng'), 'SRT, fremdrift og ingen GPU når det er slått av');
  assert.equal(a[a.indexOf('-of') + 1], '/t/subs');
  assert.ok(!buildWhisperArgs({ model: 'm', wav: 'w', outBase: 'o', gpu: true, threads: 1 }).includes('-ng'));
  assert.equal(parseWhisperProgress('whisper_print_progress_callback: progress =  45%'), 45);
  assert.equal(parseWhisperProgress('whisper_init_from_file'), null);
  const w = buildAudioArgs('/v/Film.mkv', '/t/audio.wav');
  assert.deepEqual(w.slice(w.indexOf('-ac'), w.indexOf('-ac') + 6), ['-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le']);

  const dir = mkdtempSync(join(tmpdir(), 'snutt-srt-'));
  const film = join(dir, 'Film.mp4');
  assert.equal(srtPathFor(film), join(dir, 'Film.srt'));
  writeFileSync(join(dir, 'Film.srt'), '');
  assert.equal(srtPathFor(film), join(dir, 'Film.en.srt'), 'en eksisterende SRT-fil overskrives aldri');
  assert.deepEqual(['a.mp4', 'a.MOV', 'a.mkv', 'a.webm', 'a.mp3'].map(embedCodec), ['mov_text', 'mov_text', 'srt', null, null]);
  const e = buildEmbedArgs('/v/a.mp4', '/t/s.srt', '/t/out.mp4', 'mov_text');
  assert.deepEqual(e.slice(e.indexOf('-map'), e.indexOf('-map') + 8), ['-map', '0', '-map', '-0:s?', '-map', '-0:d?', '-map', '1:0']);
  assert.equal(e[e.indexOf('-c') + 1], 'copy');
  assert.equal(e[e.indexOf('-c:s') + 1], 'mov_text');
  assert.equal(countCues('1\n00:00:00,000 --> 00:00:02,000\nHei\n\n2\r\n00:00:02,000 --> 00:00:03,000\nDu\n'), 2);
  assert.equal(countCues(''), 0);
  assert.ok(isWhisperModel('small.en') && !isWhisperModel('toString') && !isWhisperModel('tiny'));
});

test('mapper i Konverter: undermapper tas med, og det som er gjort fra før hoppes over', async () => {
  const root = mkdtempSync(join(tmpdir(), 'snutt-mappe-'));
  const s1 = join(root, 'Sesong 1'), s2 = join(root, 'Sesong 2'), hidden = join(root, '.skjult');
  for (const d of [s1, s2, hidden]) mkdirSync(d, { recursive: true });
  const touch = (p: string) => writeFileSync(p, '');
  // Episode 1 har TV-versjon og tekst, episode 2 har bare tekst, episode 10 er ny.
  ['Ep 1.mkv', 'Ep 1 (TV).mp4', 'Ep 1 (TV).srt', 'Ep 2.mkv', 'Ep 2.srt', 'Ep 10.mkv', 'notat.txt'].forEach((f) => touch(join(s1, f)));
  ['Ep 3.avi', 'Lyd.mp3'].forEach((f) => touch(join(s2, f)));
  touch(join(hidden, 'Skjult.mkv'));

  assert.deepEqual((await listMedia(root, 'tv')).map((p) => p.slice(root.length + 1)),
    [join('Sesong 1', 'Ep 1 (TV).mp4'), join('Sesong 1', 'Ep 1.mkv'), join('Sesong 1', 'Ep 2.mkv'), join('Sesong 1', 'Ep 10.mkv'), join('Sesong 2', 'Ep 3.avi')],
    'bare video til TV, sortert med tall i riktig rekkefølge, uten skjulte mapper');
  assert.ok((await listMedia(root, 'subs')).some((p) => p.endsWith('Lyd.mp3')), 'undertekster tar også lyd');

  const tv = await expandPaths([root], 'tv');
  assert.deepEqual(tv.files.map((f) => basename(f.path)), ['Ep 2.mkv', 'Ep 10.mkv', 'Ep 3.avi']);
  assert.equal(tv.skipped, 2, 'TV-filen og originalen som har TV-versjon');

  const subs = await expandPaths([root], 'subs');
  assert.deepEqual(subs.files.map((f) => basename(f.path)), ['Ep 10.mkv', 'Ep 3.avi', 'Lyd.mp3'], 'TV-versjonen med tekst og originalene med tekst eller TV-versjon hoppes over');
  assert.equal(subs.skipped, 3);

  const single = join(s1, 'Ep 1.mkv');
  assert.deepEqual((await expandPaths([single, single], 'tv')).files, [{ path: single }], 'valgte filer brukes som de er, uten dubletter');
  assert.ok(isTvOutput('/a/Film (TV) 2.mp4') && !isTvOutput('/a/Film (TV-serie).mp4'));
  assert.equal(alreadyDone('subs', join(s1, 'Ep 1 (TV).mp4')), true);
});

test('TV-vennlig: undertekster blir med, og køen sier hva som ble gjort', async () => {
  const probe = (streams: object[]) => parseProbe(JSON.stringify({ format: { duration: '10' }, streams }), '/a/x.mkv', 1);
  const plan = tvPlan(probe([{ index: 0, codec_type: 'video', codec_name: 'h264', pix_fmt: 'yuv420p' }, { index: 1, codec_type: 'audio', codec_name: 'ac3' },
    { index: 2, codec_type: 'subtitle', codec_name: 'subrip' }, { index: 3, codec_type: 'subtitle', codec_name: 'hdmv_pgs_subtitle' }, { index: 4, codec_type: 'subtitle', codec_name: 'ass' }]))!;
  assert.deepEqual(plan.subtitleIndexes, [2, 4], 'tekst kan bli mov_text, bilder fra Blu-ray kan ikke');
  const a = buildTvArgs('/a/x.mkv', '/a/y.mp4', plan);
  assert.ok(a.includes('0:2') && a.includes('0:4') && !a.includes('0:3'));
  assert.equal(a[a.indexOf('-c:s') + 1], 'mov_text');
  const clip = buildTvArgs('/a/x.mkv', '/a/y.mp4', plan, { start: 1, end: 2 });
  assert.ok(!clip.includes('0:2') && !clip.includes('-c:s'), 'ikke ved klipping');
  assert.match(tvNote(plan), /tvAudioOnly/);
  assert.match(tvNote({ ...plan, encodeVideo: true }), /tvEncoded/);
  assert.match(tvNote({ ...plan, encodeVideo: true, audio: [] }), /tvVideoOnly/);
  assert.match(tvNote({ ...plan, audio: [] }), /tvRemuxed/);

  const dir = mkdtempSync(join(tmpdir(), 'snutt-sidecar-'));
  for (const f of ['Film.mkv', 'Film.srt', 'Film.en.srt', 'Film.no.forced.srt', 'Film 2.srt', 'Film.txt', 'Filmen.srt']) writeFileSync(join(dir, f), f);
  writeFileSync(join(dir, 'Film (TV).en.srt'), 'finnes');
  assert.equal(await copySidecarSubtitles(join(dir, 'Film.mkv'), join(dir, 'Film (TV).mp4')), 2);
  assert.equal(readFileSync(join(dir, 'Film (TV).srt'), 'utf8'), 'Film.srt');
  assert.equal(readFileSync(join(dir, 'Film (TV).no.forced.srt'), 'utf8'), 'Film.no.forced.srt');
  assert.equal(readFileSync(join(dir, 'Film (TV).en.srt'), 'utf8'), 'finnes', 'eksisterende filer røres ikke');

  const w = buildWhisperArgs({ model: 'm', wav: 'w', outBase: 'o', gpu: true, threads: 4, vadModel: '/w/ggml-silero-v6.2.0.bin' });
  assert.deepEqual(w.slice(w.indexOf('--vad'), w.indexOf('--vad') + 3), ['--vad', '-vm', '/w/ggml-silero-v6.2.0.bin']);
  assert.ok(!buildWhisperArgs({ model: 'm', wav: 'w', outBase: 'o', gpu: true, threads: 4, vadModel: null }).includes('--vad'));
});

test('køvakt: sier fra én gang når køen blir tom, med antall ferdige og feilede', () => {
  const seen: { done: number; failed: number }[] = [];
  const w = new QueueWatch((s) => seen.push(s));
  const job = (id: string, status: Job['status']) => ({ id, kind: 'tv', title: id, status, progress: { percent: null, speedBps: null, etaSeconds: null, totalBytes: null }, createdAt: 0 }) as Job;
  w.update([job('gammel', 'done')]);
  assert.equal(seen.length, 0, 'ferdige jobber fra før gir ikke varsel');
  w.update([job('a', 'running'), job('b', 'queued'), job('gammel', 'done')]);
  w.update([job('a', 'done'), job('b', 'running'), job('gammel', 'done')]);
  assert.equal(seen.length, 0);
  w.update([job('a', 'done'), job('b', 'failed'), job('gammel', 'done')]);
  assert.deepEqual(seen, [{ done: 1, failed: 1 }]);
  w.update([job('a', 'done'), job('b', 'failed'), job('gammel', 'done')]);
  assert.equal(seen.length, 1, 'bare én gang');
  w.update([job('c', 'running')]);
  w.update([job('c', 'canceled')]);
  assert.equal(seen.length, 1, 'avbrutte jobber alene gir ikke varsel');
  w.update([job('d', 'running')]);
  w.update([job('d', 'paused')]);
  assert.equal(seen.length, 1, 'pausede jobber er ikke ferdige');
});

test('undertekster fra YouTube og jevnt lydnivå i TV-filer', () => {
  assert.deepEqual(subtitleArgs('off'), []);
  const real = subtitleArgs('real');
  assert.equal(real[real.indexOf('--sub-langs') + 1], 'en,en-GB,en-US,no,nb,nn');
  assert.ok(!real.includes('--write-auto-subs') && real.includes('--ignore-errors') && real[real.indexOf('--convert-subs') + 1] === 'srt');
  const auto = subtitleArgs('auto');
  assert.ok(auto.includes('--write-auto-subs'));
  assert.equal(auto[auto.indexOf('--sub-langs') + 1], 'en,en-GB,en-US', 'automatiske norske er maskinoversatt og tas ikke med');
  const tools = { ffmpeg: '/x/ffmpeg', deno: null };
  const req: DownloadRequest = { url: 'https://a.no/v', title: 't', mode: 'video', quality: 'best', container: 'mp4', audioFormat: 'mp3', destination: '/d' };
  assert.ok(buildDownloadArgs(req, tools, '/t', { embedThumbnail: false, removeSponsors: false, ytSubs: 'real' }).includes('--write-subs'));
  assert.ok(!buildDownloadArgs({ ...req, mode: 'audio' }, tools, '/t', { embedThumbnail: false, removeSponsors: false, ytSubs: 'real' }).includes('--write-subs'), 'ikke for bare lyd');

  const probe = (streams: object[]) => parseProbe(JSON.stringify({ format: { duration: '10' }, streams }), '/a/x.mp4', 1);
  const ready = tvPlan(probe([{ index: 0, codec_type: 'video', codec_name: 'h264', pix_fmt: 'yuv420p' }, { index: 1, codec_type: 'audio', codec_name: 'aac' }]))!;
  const norm = withNormalize(ready, true);
  assert.deepEqual([norm.audio[0].encode, norm.normalize, norm.encodeVideo], [true, true, false], 'AAC kodes om, video kopieres');
  const a = buildTvArgs('/a/x.mp4', '/a/y.mp4', norm);
  assert.equal(a[a.indexOf('-filter:a:0') + 1], 'loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000');
  assert.equal(a[a.indexOf('-c:a:0') + 1], 'aac');
  assert.equal(withNormalize(ready, false), ready);
  assert.ok(!buildTvArgs('/a/x.mp4', '/a/y.mp4', ready).includes('-filter:a:0'));
  const silent = tvPlan(probe([{ index: 0, codec_type: 'video', codec_name: 'h264', pix_fmt: 'yuv420p' }]))!;
  assert.equal(withNormalize(silent, true).normalize, undefined, 'uten lyd er det ingenting å jevne ut');
});

test('TV-mappe og navn: egen mappe med undermapper, samme navn eller (TV), og ingenting overskrives', async () => {
  const root = mkdtempSync(join(tmpdir(), 'snutt-tvdir-'));
  const src = join(root, 'Serie'), s1 = join(src, 'Sesong 1'), tvDir = join(root, 'TV');
  mkdirSync(s1, { recursive: true });
  const ep = join(s1, 'Ep 1.mkv'); writeFileSync(ep, '');
  const mp4 = join(s1, 'Ep 2.mp4'); writeFileSync(mp4, '');
  // Som før: ved siden av, med (TV)
  assert.equal(tvTargetPath(ep), join(s1, 'Ep 1 (TV).mp4'));
  // Samme navn ved siden av: MKV blir MP4, men en MP4-original ville blitt overskrevet, så den får (TV)
  assert.equal(tvTargetPath(ep, { dir: '', naming: 'same' }), join(s1, 'Ep 1.mp4'));
  assert.equal(tvTargetPath(mp4, { dir: '', naming: 'same' }), join(s1, 'Ep 2 (TV).mp4'));
  // Egen mappe: undermappene under mappen som ble valgt, gjenskapes
  const same = { dir: tvDir, naming: 'same' as const };
  assert.equal(tvTargetPath(ep, same, src), join(tvDir, 'Sesong 1', 'Ep 1.mp4'));
  assert.equal(tvTargetPath(mp4, same, src), join(tvDir, 'Sesong 1', 'Ep 2.mp4'));
  assert.equal(tvTargetPath(ep, same), join(tvDir, 'Ep 1.mp4'), 'enkeltfiler havner rett i TV-mappen');
  assert.equal(tvTargetPath(ep, { dir: tvDir, naming: 'suffix' }, src), join(tvDir, 'Sesong 1', 'Ep 1 (TV).mp4'));
  // Kjøres mappen igjen, hoppes episoden med TV-fil over
  mkdirSync(join(tvDir, 'Sesong 1'), { recursive: true });
  writeFileSync(join(tvDir, 'Sesong 1', 'Ep 1.mp4'), '');
  const again = await expandPaths([src], 'tv', same);
  assert.deepEqual(again.files.map((f) => [basename(f.path), f.root]), [['Ep 2.mp4', src]]);
  assert.equal(again.skipped, 1);
  assert.equal(alreadyDone('tv', ep, same, src), true);
  // TV-mappen inne i den valgte mappen gås ikke gjennom for TV, men for undertekster
  const nested = { dir: join(src, 'TV'), naming: 'same' as const };
  mkdirSync(join(src, 'TV'), { recursive: true });
  writeFileSync(join(src, 'TV', 'Ferdig.mp4'), '');
  assert.ok(!(await expandPaths([src], 'tv', nested)).files.some((f) => f.path.includes(join('TV', 'Ferdig.mp4'))));
  assert.ok((await expandPaths([src], 'subs', nested)).files.some((f) => f.path.endsWith('Ferdig.mp4')));
  assert.equal(insideDir(join(tvDir, 'a', 'b.mp4'), tvDir), true);
  assert.equal(insideDir(join(root, 'TV-gammel', 'b.mp4'), tvDir), false);
  assert.equal(insideDir(join(tvDir, 'b.mp4'), ''), false);
});

test('køen lagres og hentes: ventende blir pauset, ferdige beholdes, og skadde poster hoppes over', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'snutt-ko-'));
  const never: JobHandle = { done: new Promise(() => {}), stop() {} };
  const q = new JobQueue(() => {});
  q.register('tv', { start: (p: { ok?: boolean }) => (p.ok ? { done: Promise.resolve({ outputPath: '/ut.mp4', warning: 'w' }), stop() {} } : never) });
  q.enqueue('tv', 'ferdig', { ok: true });
  await new Promise((r) => setImmediate(r));
  q.enqueue('tv', 'kjører', { input: '/a.avi' });
  q.enqueue('tv', 'venter', { input: '/b.avi' });
  const store = new QueueStore(dir, () => q.snapshot());
  store.close();
  const saved = new QueueStore(dir, () => []).load();
  assert.equal(saved.length, 3);

  const started: string[] = [];
  let persisted = 0;
  const q2 = new JobQueue(() => {}, () => { persisted++; });
  q2.register('tv', { start: (p: { input: string }) => { started.push(p.input); return { done: Promise.resolve({}), stop() {} }; } });
  q2.restore(saved);
  assert.deepEqual(q2.list().map((j) => [j.title, j.status, !!j.restored]), [['venter', 'paused', true], ['kjører', 'paused', true], ['ferdig', 'done', false]]);
  assert.equal(q2.list()[2].warning, 'w');
  assert.deepEqual(started, [], 'ingenting starter av seg selv');
  q2.resumeAll();
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
  assert.deepEqual(started, ['/a.avi', '/b.avi'], 'samme rekkefølge som før');
  assert.ok(q2.list().every((j) => j.status === 'done' && !j.restored));
  assert.ok(persisted > 0);

  writeFileSync(join(dir, 'queue.json'), JSON.stringify({ jobs: [saved[0], null, { job: { id: '../x', title: 't', kind: 'tv', status: 'done' }, payload: {} }, { job: saved[1].job }] }));
  assert.equal(new QueueStore(dir, () => []).load().length, 1);
  writeFileSync(join(dir, 'queue.json'), '{ødelagt');
  assert.deepEqual(new QueueStore(dir, () => []).load(), []);
  const many = Array.from({ length: 5 }, (_, i) => ({ job: { ...saved[0].job, id: String(i) }, payload: {} }));
  assert.deepEqual(trimFinished([...many, saved[1]], 2).map((s) => s.job.id), ['3', '4', saved[1].job.id], 'de nyeste ferdige og alle ventende');
});

test('fjern ferdige, prøv feilede igjen og avbryt alle', async () => {
  let fail = true;
  let starts = 0;
  const q = new JobQueue(() => {});
  q.register('tv', { start: () => { starts++; return { done: fail ? Promise.reject(new Error('x')) : Promise.resolve({}), stop() {} }; } });
  const tick = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };
  q.enqueue('tv', 'a', {}); q.enqueue('tv', 'b', {});
  await tick();
  assert.deepEqual(q.list().map((j) => j.status), ['failed', 'failed']);
  q.clearFinished();
  assert.equal(q.list().length, 2, 'feilede blir stående');
  fail = false;
  q.retryFailed();
  await tick();
  assert.deepEqual(q.list().map((j) => [j.status, j.error]), [['done', undefined], ['done', undefined]]);
  q.clearFinished();
  assert.equal(q.list().length, 0);

  let stop = () => {};
  const cleaned: unknown[] = [];
  q.register('export', { start: () => { starts++; return { done: new Promise((_r, reject) => { stop = () => reject(new Error('stopped')); }), stop: () => stop() }; }, cleanup: async (_j, p) => { cleaned.push(p); } });
  starts = 0;
  for (const n of [1, 2, 3]) q.enqueue('export', String(n), { n });
  q.cancelAll();
  await tick();
  assert.deepEqual(q.list().map((j) => j.status), ['canceled', 'canceled', 'canceled']);
  assert.equal(starts, 1, 'ingen av de ventende startet');
  assert.equal(cleaned.length, 3);
});

test('forklarer filer som ikke kan leses', () => {
  const b = (s: string) => Buffer.from(s, 'latin1');
  assert.match(explainHead(new Uint8Array(), 0)!, /fileEmpty/);
  assert.match(explainHead(Buffer.alloc(4096), 350e6)!, /fileZeros/);
  assert.match(explainHead(b('Rar!\x1a\x07'), 9)!, /fileArchive/);
  assert.match(explainHead(b('\n<!DOCTYPE html><html>'), 9)!, /fileWebPage/);
  assert.equal(explainHead(b('RIFF\0\0\0\0AVI LIST'), 9), undefined);
});

test('for kort resultat oppdages, men ikke små avvik eller anslått varighet', () => {
  const info = (video: number | undefined, total: number, formatName = 'avi') => ({ durationSeconds: total, formatName, streams: [{ index: 0, type: 'video', attachedPic: false, codec: 'h264', durationSeconds: video }] }) as unknown as MediaInfo;
  assert.deepEqual(missingVideo(info(2650, 2650), info(750, 2650, 'mp4')), { got: 750, expected: 2650 }, 'bildet stopper selv om lyden er hel');
  assert.equal(missingVideo(info(2650, 2650), info(2640, 2640)), undefined);
  assert.ok(missingVideo(info(undefined, 60), info(50, 50)));
  assert.equal(missingVideo(info(2650, 2650, 'mpeg'), info(750, 750)), undefined);
  assert.deepEqual([clock(754), clock(3754), clock(59.7)], ['12:34', '1:02:34', '1:00']);
});

test('alle lydspor blir med, med foretrukket språk først', () => {
  const probe = (streams: object[]) => parseProbe(JSON.stringify({ format: { duration: '10' }, streams }), '/a/x.mkv', 1);
  const a = (index: number, codec_name: string, language?: string, extra = {}) => ({ index, codec_type: 'audio', codec_name, channels: 2, tags: { language }, ...extra });
  const video = { index: 0, codec_type: 'video', codec_name: 'h264', pix_fmt: 'yuv420p' };
  const film = probe([video, a(1, 'aac', 'nor'), a(2, 'ac3', 'eng', { disposition: { comment: 1 } }), a(3, 'ac3', 'en'), a(4, 'aac')]);
  assert.deepEqual(tvPlan(film)!.audio.map((x) => x.index), [1, 2, 3, 4]);
  assert.equal(tvReady(tvPlan(film)!), true, 'første spor er AAC');
  const eng = tvPlan(film, 'eng')!;
  assert.deepEqual(eng.audio, [{ index: 3, encode: true }, { index: 1, encode: false }, { index: 2, encode: true }, { index: 4, encode: false }], 'kommentarsporet flyttes ikke først');
  assert.equal(tvReady({ ...eng, audio: [{ index: 3, encode: false }] }), false, 'ny rekkefølge krever ny fil');
  assert.equal(tvPlan(film, 'jpn')!.reordered, false);
  const args = buildTvArgs('/a/x.mkv', '/a/y.mp4', eng).join(' ');
  assert.match(args, /-map 0:0 -map 0:3 -map 0:1 -map 0:2 -map 0:4/);
  assert.match(args, /-c:a:0 aac -b:a:0 192k -disposition:a:0 default -c:a:1 copy -disposition:a:1 0/);
  assert.deepEqual(tvPlan(probe([video, a(1, 'aac'), { index: 2, codec_type: 'audio' }]))!.audio.length, 1, 'ukjent ekstraspor hoppes over');
});
