// Kjører den ekte appen i Electron: åpne fil, spill av, klipp, last ned og se innstillinger.
const { _electron } = require('playwright');
const { execFileSync } = require('node:child_process');
const { createServer } = require('node:http');
const { copyFileSync, createReadStream, mkdirSync, mkdtempSync, statSync, readdirSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const assert = require('node:assert/strict');

(async () => {
  const [electron, binDir, shots] = process.argv.slice(2);
  const root = mkdtempSync(join(tmpdir(), 'snutt-e2e-'));
  const file = join(root, 'Prøvefilm æøå.mp4');
  execFileSync(join(binDir, 'ffmpeg'), ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=25', '-f', 'lavfi', '-i', "sine=frequency=330,volume='if(lt(mod(t,4),2.5),1,0.01)':eval=frame", '-t', '20', '-c:v', 'libx264', '-g', '50', '-pix_fmt', 'yuv420p', '-c:a', 'aac', file]);
  // Samme server svarer på oppdateringssjekken med en nyere versjon, og leverer ellers testvideoen.
  const server = createServer((q, r) => {
    if (q.url === '/latest') { r.writeHead(200, { 'Content-Type': 'application/json' }); r.end('{"tag_name":"v9.9.9"}'); return; }
    // En RSS-strøm er en spilleliste for yt-dlp.
    if (q.url === '/liste.xml') {
      const base = `http://127.0.0.1:${server.address().port}`;
      const items = ['Sang A', 'Sang B', 'Sang C'].map((t, i) => `<item><title>${t}</title><link>${base}/v${i + 1}.mp4</link><enclosure url="${base}/v${i + 1}.mp4" type="video/mp4"/></item>`).join('');
      r.writeHead(200, { 'Content-Type': 'application/rss+xml' });
      r.end(`<?xml version="1.0"?><rss version="2.0"><channel><title>Min liste</title><link>${base}/</link>${items}</channel></rss>`);
      return;
    }
    r.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': statSync(file).size }); createReadStream(file).pipe(r);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/snutt.mp4`;

  const app = await _electron.launch({
    executablePath: electron, args: ['.', '--no-sandbox'],
    env: { ...process.env, SNUTT_USER_DATA: join(root, 'data'), PATH: `${binDir}:${process.env.PATH}`, SNUTT_UPDATE_URL: `http://127.0.0.1:${server.address().port}/latest` },
  });
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text() + ' ' + JSON.stringify(m.location())); });
  await page.setViewportSize({ width: 1240, height: 820 });
  await page.getByRole('heading', { name: 'Download', exact: true }).waitFor();
  // Varsel om ny versjon, og Ikke nå huskes
  await page.getByText('Snuttefanger v9.9.9 is available.').waitFor({ timeout: 15000 });
  await page.screenshot({ path: join(shots, '0-oppdatering.png') });
  await page.getByRole('button', { name: 'Not now' }).click();
  await page.getByText('Snuttefanger v9.9.9 is available.').waitFor({ state: 'detached' });

  // Nedlasting via GUI
  // Mapper velges bare under Innstillinger
  const setFolder = async (label, dir) => {
    await app.evaluate(({ dialog }, d) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [d] }); }, dir);
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const row = page.locator('.folder-row', { hasText: label });
    await row.getByRole('button', { name: 'Choose folder' }).click();
    await row.locator('.folder-path', { hasText: dir }).waitFor();
  };
  await setFolder('Normal download', join(root, 'ned'));
  await page.getByRole('button', { name: 'Download', exact: true }).first().click();
  await page.locator('.dl-custom .folder-info code', { hasText: join(root, 'ned') }).waitFor();
  assert.equal(await page.locator('.dl-card').getByRole('button', { name: 'Choose folder' }).count(), 0, 'ingen mappevalg i Last ned');
  // Undertekster velges for hver nedlasting: starter på innstillingen, og finnes bare for video
  const customSubs = page.locator('.dl-custom').getByLabel('Subtitles', { exact: true });
  assert.equal(await customSubs.inputValue(), 'real');
  await customSubs.selectOption('off');
  await page.getByLabel('Download type').selectOption('audio');
  assert.equal(await customSubs.count(), 0, 'ikke for bare lyd');
  await page.getByLabel('Download type').selectOption('video');
  await page.getByLabel('Web address').fill(url);
  await page.getByRole('button', { name: 'Get info' }).click();
  await page.locator('button.primary', { hasText: /^Download$/ }).waitFor({ timeout: 60000 });
  await page.screenshot({ path: join(shots, '1-last-ned.png') });
  await page.locator('button.primary', { hasText: /^Download$/ }).click();
  await page.locator('.job[data-status=done]').waitFor({ timeout: 90000 });
  await page.screenshot({ path: join(shots, '2-ko.png') });

  // Spilleliste: velg 1 og 3, og filene havner i en undermappe med nummer foran
  await page.getByRole('button', { name: 'Download', exact: true }).first().click();
  await page.getByLabel('Web address').fill(url.replace('snutt.mp4', 'liste.xml'));
  await page.getByRole('button', { name: 'Get info' }).click();
  await page.getByText('3 videos').waitFor({ timeout: 60000 });
  await page.locator('.playlist-items li', { hasText: 'Sang B' }).getByRole('checkbox').uncheck();
  await page.screenshot({ path: join(shots, '17-spilleliste.png') });
  await page.getByRole('button', { name: 'Download 2 selected' }).click();
  const listDir = join(root, 'ned', 'Min liste');
  for (let i = 0; i < 600; i++) { try { if (readdirSync(listDir).filter((f) => f.endsWith('.mp4')).length === 2) break; } catch {} await page.waitForTimeout(100); }
  assert.deepEqual(readdirSync(listDir).filter((f) => f.endsWith('.mp4')).map((f) => f.slice(0, 5)).sort(), ['01 - ', '03 - '], 'nummer fra listen foran filnavnet');

  // Åpne nedlastet fil i klipperen og kontroller avspilling med seek
  await page.getByRole('button', { name: 'Open in cutter' }).last().click();
  await page.locator('video').waitFor();
  await page.waitForFunction(() => document.querySelector('video').readyState >= 2, null, { timeout: 20000 });
  const seeked = await page.evaluate(async () => {
    const v = document.querySelector('video');
    v.currentTime = 12;
    await new Promise((r) => v.addEventListener('seeked', r, { once: true }));
    v.muted = true; await v.play(); await new Promise((r) => setTimeout(r, 500)); v.pause();
    return { t: v.currentTime, w: v.videoWidth, d: v.duration };
  });
  assert.ok(seeked.t > 12 && seeked.w === 1280 && seeked.d > 19, JSON.stringify(seeked));

  // Klipp med hurtigtaster og tekstfelt
  // Bølgeform, zoom og fest til stillhet
  await page.locator('canvas.strip-wave').waitFor({ timeout: 20000 });
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.getByRole('button', { name: 'Show all' }).waitFor();
  assert.ok(await page.getByRole('button', { name: 'Show all' }).isEnabled(), 'zoomet inn');
  await page.screenshot({ path: join(shots, '11-zoom.png') });
  await page.getByRole('button', { name: 'Show all' }).click();
  await page.getByLabel('Snap to silence').check();
  await page.getByLabel('Snap to silence').uncheck();
  await page.getByLabel('Number of clips').selectOption('3');
  const setClip = async (n, a, b) => {
    await page.getByRole('textbox', { name: `Start clip ${n}` }).fill(a);
    await page.getByRole('textbox', { name: `Start clip ${n}` }).press('Enter');
    await page.getByRole('textbox', { name: `End clip ${n}` }).fill(b);
    await page.getByRole('textbox', { name: `End clip ${n}` }).press('Enter');
  };
  // Angre og gjør om
  await setClip(1, '00:00:02', '00:00:05');
  await setClip(1, '00:00:03', '00:00:05');
  // Feltet oppdateres etter neste tegning, så vi venter på verdien i stedet for å lese den med en gang.
  const start1Is = (v) => page.waitForFunction((want) => document.querySelector('input[aria-label="Start clip 1"]').value === want, v, { timeout: 5000 });
  await page.getByRole('button', { name: /Undo/ }).click();
  await start1Is('00:00:02.000');
  await page.getByRole('button', { name: /Redo/ }).click();
  await start1Is('00:00:03.000');
  await page.locator('h1').first().click();
  await page.keyboard.press('Control+z');
  await start1Is('00:00:02.000');
  // Løkke: klipp 1 (2–5 s) spilles om igjen, så tiden holder seg i klippet.
  await page.getByLabel('Loop').check();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.waitForTimeout(4500);
  const tLoop = await page.evaluate(() => document.querySelector('video').currentTime);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByLabel('Loop').uncheck();
  console.log('løkke', tLoop);
  assert.ok(tLoop >= 1.9 && tLoop < 5.3, `løkken holder seg i klippet: ${tLoop}`);
  await setClip(2, '00:00:06', '00:00:09.5');
  await setClip(3, '00:00:12', '00:00:18');
  // Klipp 2 og 3 som bare lyd
  await page.getByLabel('Export clip 2').selectOption('audio');
  assert.equal(await page.getByLabel('Audio format clip 2').inputValue(), 'mp3', 'MP3 er førstevalg for bare lyd');
  await page.getByLabel('Audio format clip 2').selectOption('original');
  await page.getByLabel('Export clip 3').selectOption('audio');
  await page.getByLabel('Audio format clip 3').selectOption('mp3');
  await page.locator('h1').first().click();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(shots, '3-klipp.png') });

  // Infoknappen
  await page.getByRole('button', { name: 'About and help' }).click();
  await page.getByRole('heading', { name: 'About Snuttefanger' }).waitFor();
  await page.keyboard.press('i');
  await page.screenshot({ path: join(shots, '6-info.png') });
  await page.keyboard.press('Escape');
  await page.locator('dialog').waitFor({ state: 'detached' });

  await page.getByRole('button', { name: 'Export 3 clips' }).click();
  await page.waitForFunction(() => document.querySelectorAll('.job[data-status=done]').length === 6, null, { timeout: 40000 });
  await page.screenshot({ path: join(shots, '4-klipp-ferdig.png') });
  const files = readdirSync(join(root, 'ned'));
  const audio = files.filter((f) => f.includes('(audio clip '));
  assert.deepEqual(audio.map((f) => f.slice(-4)).sort(), ['.m4a', '.mp3'], files.join());
  const made = files.filter((f) => f.includes('(clip '));
  assert.equal(made.length, 1, files.join());
  for (const f of audio) {
    const streams = execFileSync(join(binDir, 'ffprobe'), ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', join(root, 'ned', f)]).toString().trim();
    assert.equal(streams, 'audio', f);
  }
  made.push(...audio);

  // Skjøt de to lydklippene: ulike formater (M4A og MP3), så standard er omkoding til MP3
  for (let n = 0; n < 2; n++) await page.getByRole('button', { name: 'Add to Join' }).first().click();
  await page.getByText('Added to Join').first().waitFor();
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await page.getByText('The files have different formats').waitFor({ timeout: 15000 });
  assert.equal(await page.getByLabel('Audio format').inputValue(), 'mp3');
  assert.equal(await page.locator('select[aria-label="Audio format"] option[value="original"]').count(), 0);
  // Køen viser nyeste først, så klipp 3 ble lagt til først. Flytt klipp 2 opp.
  await page.getByRole('button', { name: 'Move up 2' }).click();
  await page.screenshot({ path: join(shots, '10-skjot.png') });
  // Hastighet per fil: klipp 2 (3,5 s) i 1x og klipp 3 (6 s) i 1,5x gir 3,5 + 4 = 7,5 s
  await page.getByLabel('Speed for all files').selectOption('1.5');
  await page.getByLabel('Speed for file 1').selectOption('1');
  assert.equal(await page.getByLabel('Speed for file 2').inputValue(), '1.5');
  assert.equal(await page.locator('select[aria-label="Audio format"] option[value="original"]').count(), 0);
  await page.getByLabel('Title').fill('Min mix');
  await page.getByRole('button', { name: 'Listen to the result' }).click();
  await page.locator('audio.preview').waitFor({ timeout: 30000 });
  await page.waitForFunction(() => document.querySelector('audio.preview').readyState >= 1, null, { timeout: 15000 });
  const previewLength = await page.evaluate(() => document.querySelector('audio.preview').duration);
  assert.ok(Math.abs(previewLength - 7.5) < 0.2, `forhåndsvisning ${previewLength}`);
  await page.screenshot({ path: join(shots, '12-skjot-effekter.png') });
  const joinDir = join(root, 'skjøtet');
  await setFolder('Joined files', joinDir);
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await page.locator('.folder-info code', { hasText: joinDir }).waitFor();
  await page.getByRole('button', { name: 'Join 2 files' }).click();
  await page.waitForFunction(() => document.querySelectorAll('.job[data-status=done]').length === 7, null, { timeout: 40000 });
  const joined = readdirSync(joinDir).filter((f) => f.includes('(joined)'));
  assert.equal(readdirSync(join(root, 'ned')).filter((f) => f.includes('(joined)')).length, 0, 'skjøtet fil havner i Skjøt-mappen');
  assert.equal(joined.length, 1, readdirSync(join(root, 'ned')).join());
  assert.ok(joined[0].endsWith('.mp3') && joined[0].includes('(audio clip 00.00.06-00.00.09) (joined)'), joined[0]);
  const joinedLength = Number(execFileSync(join(binDir, 'ffprobe'), ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', join(joinDir, joined[0])]).toString());
  assert.ok(Math.abs(joinedLength - 7.5) < 0.2, `skjøtet lengde ${joinedLength}`);
  const title = execFileSync(join(binDir, 'ffprobe'), ['-v', 'error', '-show_entries', 'format_tags=title', '-of', 'csv=p=0', join(joinDir, joined[0])]).toString().trim();
  assert.equal(title, 'Min mix');
  for (const f of made) {
    const out = execFileSync(join(binDir, 'ffprobe'), ['-v', 'error', '-show_entries', 'format=start_time', '-of', 'csv=p=0', join(root, 'ned', f)]).toString();
    assert.ok(Number(out) < 0.25, `${f} starter på ${out}`);
  }

  // Åpne en lokal fil direkte, uten nedlasting
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, file);
  await page.getByRole('button', { name: 'Cut', exact: true }).click();
  await page.getByRole('button', { name: 'Open another file' }).click();
  await page.getByRole('heading', { name: 'Prøvefilm æøå.mp4' }).waitFor();
  // Navngitte lydklipp rett til Skjøt, i rekkefølge
  await page.getByLabel('Number of clips').selectOption('2');
  await setClip(1, '00:00:01', '00:00:03');
  await setClip(2, '00:00:05', '00:00:08');
  await page.getByLabel('Export clip 1').selectOption('audio');
  await page.getByLabel('Export clip 2').selectOption('audio');
  await page.getByRole('textbox', { name: 'Name of clip 1' }).fill('Del A: «intro»');
  await page.getByRole('textbox', { name: 'Name of clip 2' }).fill('Del B');
  await page.screenshot({ path: join(shots, '13-navn.png') });
  await page.getByRole('button', { name: 'Export and add to Join' }).click();
  await page.getByRole('heading', { name: 'Join audio' }).waitFor();
  await page.waitForFunction(() => [...document.querySelectorAll('.join-name')].some((n) => n.textContent.includes('Del B.mp3')), null, { timeout: 30000 });
  const names = await page.locator('.join-name > div:first-child').allInnerTexts();
  assert.deepEqual(names.slice(-2), ['Del A «intro».mp3', 'Del B.mp3'], names.join(' | '));
  await page.screenshot({ path: join(shots, '14-til-skjot.png') });
  await page.getByRole('button', { name: 'Cut', exact: true }).click();
  // Tilbake til den første filen: de tre klippene er husket
  await page.getByRole('button', { name: 'Queue' }).click();
  await page.getByRole('button', { name: 'Open in cutter' }).last().click();
  await page.getByText('The clips from last time were restored.').waitFor({ timeout: 15000 });
  assert.equal(await page.getByLabel('Number of clips').inputValue(), '3');
  assert.equal(await page.getByRole('textbox', { name: 'Start clip 3' }).inputValue(), '00:00:12.000');

  // Konverter: egen fane. En fil som allerede er H.264 og AAC i MP4 hoppes over.
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, file);
  await page.getByRole('button', { name: 'Convert', exact: true }).click();
  await page.getByRole('heading', { name: 'Make English subtitles' }).waitFor();
  await page.screenshot({ path: join(shots, '19-konverter.png') });
  await page.getByRole('button', { name: 'Choose videos' }).click();
  await page.locator('.job', { hasText: 'Already TV-friendly' }).first().waitFor({ timeout: 30000 });

  // Mappe der alt er gjort fra før: ingenting legges i køen, og kortet sier fra
  const doneDir = join(root, 'ferdig mappe', 'Sesong 1');
  mkdirSync(doneDir, { recursive: true });
  copyFileSync(file, join(doneDir, 'Ep (TV).mp4'));
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, join(root, 'ferdig mappe'));
  await page.getByRole('button', { name: 'Convert', exact: true }).click();
  await page.locator('#tv-title').locator('..').getByRole('button', { name: 'Choose folder' }).click();
  await page.getByText('Nothing new to do: all 1 files in the folder are done already.').waitFor();

  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('heading', { name: 'Tools' }).waitFor();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(shots, '5-innstillinger.png') });
  // Undertekster: Small er standard, og alle fire modeller kan velges
  await page.getByRole('heading', { name: 'Subtitles (English)' }).scrollIntoViewIfNeeded();
  assert.equal(await page.getByLabel('Model', { exact: true }).inputValue(), 'small.en');
  assert.equal(await page.getByLabel('Model', { exact: true }).locator('option').count(), 4);
  await page.screenshot({ path: join(shots, '18-undertekster.png') });
  // Nye valg i 0.19.0, med standardverdiene
  assert.equal(await page.getByLabel('Subtitles from the website').inputValue(), 'real');
  assert.equal(await page.getByLabel('Update yt-dlp automatically when it is more than a week old').isChecked(), true);
  assert.equal(await page.getByLabel('Show a Windows notification when the queue is done').isChecked(), true);
  assert.equal(await page.getByLabel('Even out the volume (EBU R128) when making files TV-friendly').isChecked(), false);

  // Skins: hvert skin settes på hele appen og lagres. Bilder av Last ned og Klipp-stripen til kontroll.
  for (const [label, id] of [['Light', 'light'], ['Northern lights', 'aurora'], ['Cassette', 'cassette'], ['Rainbow', 'rainbow'], ['Dark', 'dark']]) {
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.locator('.skin-pick').filter({ has: page.getByText(label, { exact: true }) }).click();
    await page.waitForFunction((v) => document.documentElement.dataset.skin === v, id);
    await page.getByRole('button', { name: 'Download', exact: true }).first().click();
    await page.screenshot({ path: join(shots, `20-skin-${id}.png`) });
    if (id === 'rainbow') { await page.getByRole('button', { name: 'Cut', exact: true }).click(); await page.screenshot({ path: join(shots, '21-skin-rainbow-klipp.png') }); }
  }
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByLabel('Simultaneous downloads').selectOption('2');

  // 1. Hurtig MP3: lim inn lenken, og lyden lastes ned som MP3 til sin egen mappe uten flere klikk
  const quickDir = join(root, 'hurtig');
  const cutDir = join(root, 'til klipp');
  await setFolder('Quick MP3', quickDir);
  await setFolder('Download to Cut', cutDir);
  await page.getByRole('button', { name: 'Download', exact: true }).first().click();
  await page.locator('.dl-mp3 .folder-info code', { hasText: quickDir }).waitFor();
  await page.locator('.dl-cut .folder-info code', { hasText: cutDir }).waitFor();
  await page.getByLabel('Link for quick MP3').evaluate((el, l) => {
    const dt = new DataTransfer();
    dt.setData('text/plain', l);
    el.focus();
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, url);
  await page.getByText(`Started: ${url}`).waitFor();
  assert.equal(await page.getByLabel('Link for quick MP3').inputValue(), '', 'boksen tømmes for neste lenke');
  const waitFile = async (dir, re) => { for (let i = 0; i < 300; i++) { try { const f = readdirSync(dir).find((x) => re.test(x)); if (f) return f; } catch {} await page.waitForTimeout(100); } throw new Error(`ingen fil i ${dir}`); };
  const quickFile = await waitFile(quickDir, /\.mp3$/);
  const quickCodec = execFileSync(join(binDir, 'ffprobe'), ['-v', 'error', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', join(quickDir, quickFile)]).toString().trim();
  assert.equal(quickCodec, 'mp3');

  // 2. Last ned til Klipp: lenke, velg video, trykk Last ned og klipp, og Klipp åpnes med filen
  await page.getByLabel('Link to download and cut').fill(`${url}?video`);
  await page.getByLabel('Download as').selectOption('video');
  assert.equal(await page.locator('.dl-cut').getByLabel('Subtitles', { exact: true }).inputValue(), 'real');
  await page.screenshot({ path: join(shots, '15-hurtig-mp3.png') });
  await page.getByRole('button', { name: 'Download and cut' }).click();
  await page.waitForFunction(() => /\.mp4$/.test(document.querySelector('h1')?.textContent ?? ''), null, { timeout: 60000 });
  assert.equal(await page.getByRole('button', { name: 'Cut', exact: true }).getAttribute('aria-current'), 'page', 'Klipp er åpnet');
  assert.ok(readdirSync(cutDir).some((f) => f.endsWith('.mp4')), 'videoen ligger i Last ned til Klipp-mappen');
  assert.ok(!readdirSync(quickDir).some((f) => f.endsWith('.mp4')), 'og ikke i Hurtig MP3-mappen');

  // Alle mappene står under Innstillinger
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  for (const d of [quickDir, cutDir, join(root, 'ned'), joinDir]) await page.locator('.folder-path', { hasText: d }).first().waitFor();
  await page.screenshot({ path: join(shots, '16-mapper.png') });
  await page.getByRole('button', { name: 'Settings', exact: true }).click();

  // Bytt til norsk: menyen, køen og hjelpen følger med, også meldinger som allerede finnes
  await page.getByLabel('Language').selectOption('nb');
  await page.getByRole('heading', { name: 'Innstillinger' }).waitFor();
  await page.getByRole('button', { name: 'Kø' }).click();
  await page.getByText('Klipp 3 av 3 fra snutt [snutt].mp4 (lyd, MP3)').waitFor();
  await page.screenshot({ path: join(shots, '8-norsk-ko.png') });
  await page.getByRole('button', { name: 'Klipp', exact: true }).click();
  await page.getByRole('button', { name: 'Eksporter klipp' }).waitFor();
  await page.screenshot({ path: join(shots, '9-norsk-klipp.png') });
  await page.getByRole('button', { name: 'Om appen og hjelp' }).click();
  await page.getByRole('heading', { name: 'Om Snuttefanger' }).waitFor();
  await page.keyboard.press('Escape');
  // Køen overlever en omstart: jobben som pågikk, venter og kan fortsettes. Ferdige jobber og halve filer er i orden.
  const long = join(root, 'Lang film.mkv');
  execFileSync(join(binDir, 'ffmpeg'), ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=25', '-t', '60', '-c:v', 'mpeg4', '-q:v', '4', long]);
  const waiting = join(root, 'Venter.mkv'), bad = join(root, 'Skadet.avi');
  copyFileSync(long, waiting);
  require('node:fs').writeFileSync(bad, Buffer.alloc(100000));
  await page.evaluate((p) => window.snutt.startTv(p), [bad, long, waiting]);
  await page.getByRole('button', { name: 'Kø' }).click();
  await page.getByText('Filen starter med bare nuller').waitFor();
  await page.getByRole('button', { name: 'Avbryt alle (2)' }).click();
  await page.getByRole('button', { name: 'Nei, fortsett' }).click();
  await page.waitForFunction(() => document.querySelectorAll('.job[data-status=running]').length === 1);
  await page.screenshot({ path: join(shots, '20-ko-knapper.png') });
  await app.close();
  assert.ok(!readdirSync(root).some((f) => f.startsWith('.snutt') || f.includes('(TV)')), 'ingen halv TV-fil etter avslutning');
  const app2 = await _electron.launch({ executablePath: electron, args: ['.', '--no-sandbox'], env: { ...process.env, SNUTT_USER_DATA: join(root, 'data'), PATH: `${binDir}:${process.env.PATH}`, SNUTT_UPDATE_URL: `http://127.0.0.1:${server.address().port}/latest` } });
  const page2 = await app2.firstWindow();
  page2.on('pageerror', (e) => errors.push(e.message));
  await page2.setViewportSize({ width: 1240, height: 820 });
  await page2.getByText('Jobber som venter fra sist: 2').waitFor();
  await page2.screenshot({ path: join(shots, '21-ko-etter-omstart.png') });
  await page2.getByRole('button', { name: 'Se køen' }).click();
  await page2.getByRole('button', { name: 'Fortsett alle (2)' }).waitFor();
  await page2.screenshot({ path: join(shots, '22-ko-pauset.png') });
  await page2.getByRole('button', { name: /Fjern ferdige og avbrutte/ }).click();
  await page2.waitForFunction(() => document.querySelectorAll('.job').length >= 3 && !document.querySelector('.job[data-status=done]'));
  await page2.getByRole('button', { name: 'Fortsett alle (2)' }).click();
  await page2.waitForFunction(() => document.querySelectorAll('.job[data-status=running]').length === 1);
  await page2.getByRole('button', { name: 'Avbryt alle (2)' }).click();
  await page2.getByRole('button', { name: 'Ja, avbryt alle' }).click();
  await page2.waitForFunction(() => document.querySelectorAll('.job[data-status=canceled]').length === 2);
  await page2.getByRole('button', { name: 'Innstillinger', exact: true }).click();
  await page2.getByLabel('Første lydspor i TV-filer').selectOption('eng');
  await page2.getByLabel('Første lydspor i TV-filer').scrollIntoViewIfNeeded();
  await page2.screenshot({ path: join(shots, '23-lydspor.png') });
  await app2.close();
  const saved = JSON.parse(require('node:fs').readFileSync(join(root, 'data', 'settings.json'), 'utf8'));
  assert.equal(saved.maxDownloads, 2);
  assert.equal(saved.language, 'nb');
  assert.equal(saved.tvAudioLang, 'eng');
  assert.equal(saved.dismissedVersion, '9.9.9');
  assert.deepEqual([saved.quickMp3Dir, saved.cutDownloadDir, saved.joinDir, saved.cutDownloadMode], [quickDir, cutDir, joinDir, 'video']);
  server.close();
  if (errors.length) console.error('FEIL I SIDEN:', errors);
  assert.deepEqual(errors, []);
  console.log('E2E OK', seeked);
})().catch((e) => { console.error(e); process.exit(1); });
