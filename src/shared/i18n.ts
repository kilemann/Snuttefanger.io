// Tekster på engelsk og norsk. Hovedprosessen sender meldinger som nøkler (se msg), så GUI-et
// oversetter dem til språket som er valgt når de vises, også etter at språket er byttet.

export type Language = 'en' | 'nb';
export const LANGUAGES: { id: Language; name: string }[] = [{ id: 'en', name: 'English' }, { id: 'nb', name: 'Norsk' }];

const en = {
  'nav.download': 'Download', 'nav.cut': 'Cut', 'nav.join': 'Join', 'nav.convert': 'Convert', 'nav.queue': 'Queue',
  'conv.title': 'Convert', 'conv.tvTitle': 'Make files TV-friendly', 'conv.tvButton': 'Choose videos', 'conv.subsTitle': 'Make English subtitles', 'conv.subsButton': 'Choose files',
  'conv.orDrop': 'or drop files here', 'conv.model': 'Model:', 'conv.modelFirst': 'downloaded the first time', 'nav.settings': 'Settings',
  'app.menu': 'Main menu', 'app.about': 'About and help',
  'app.toolsBanner': 'Snuttefanger needs yt-dlp and FFmpeg before it can download and cut.', 'app.goToTools': 'Go to tools',

  'dl.quickTitle': 'Quick MP3', 'dl.quickLabel': 'Link for quick MP3', 'dl.quickPlaceholder': 'Paste a link, and the audio is downloaded as MP3 right away',
  'dl.quickHint': 'The download starts as soon as you paste. You can paste the next link at once.',
  'dl.cutTitle': 'Download to Cut', 'dl.cutLabel': 'Link to download and cut', 'dl.cutPlaceholder': 'Paste a link, choose MP3 or video, and select Download and cut',
  'dl.cutStart': 'Download and cut', 'dl.cutHint': 'Download as MP3 or video, and Cut opens with the file as soon as it is done.',
  'dl.quickDesc': 'Paste a link, and the audio is downloaded as MP3 right away. You can paste the next link at once.',
  'dl.normalDesc': 'Get info first, then choose video and audio or audio only, quality and format yourself.', 'dl.changeInSettings': 'Change under Settings', 'dl.cutStarted': 'Downloading: {url}. Cut opens when it is done.',
  'set.quickDir': 'Quick MP3', 'set.cutDownloadDir': 'Download to Cut', 'set.joinDir': 'Joined files', 'set.sameAsFirst': 'Same folder as the first file', 'set.useFirst': 'Use the first file\'s folder',
  'dl.mp4': 'MP4 (TV-friendly)', 'dl.mp4Note': 'MP4 uses H.264 video and AAC audio, which plays on almost all TVs and phones. From YouTube this is usually at most 1080p. Choose MKV to get the highest quality.',
  'dl.quickAs': 'Download as', 'dl.quickVideo': 'Video ({fmt})',
  'dl.quickStarted': 'Started: {url}', 'dl.quickFolder': 'Saved in', 'dl.normal': 'Custom download',
  'dl.title': 'Download', 'dl.address': 'Web address', 'dl.placeholder': 'Paste the address of a video',
  'dl.getInfo': 'Get info', 'dl.gettingInfo': 'Getting info', 'dl.type': 'Download', 'dl.typeLabel': 'Download type',
  'dl.videoAudio': 'Video and audio', 'dl.audioOnly': 'Audio only', 'dl.quality': 'Quality', 'dl.best': 'Best available',
  'dl.upTo': 'Up to {q}p', 'dl.fileFormat': 'File format', 'dl.audioFormat': 'Audio format',
  'dl.noteBig': '{fmt} takes more space but does not sound better than the source. Websites normally deliver lossy audio.',
  'dl.noteReencode': 'The audio is re-encoded if the source uses another format, which costs a little quality.',
  'dl.noteKeep': 'The audio is kept unchanged if the source already uses this format.',
  'dl.saveTo': 'Save to', 'dl.chooseFolder': 'Choose folder', 'dl.start': 'Download',
  'dl.hint': 'Get info to see the video before you download it. Only download content you have the right to use.',

  'q.title': 'Queue', 'q.empty': 'Downloads and clips appear here when you start them.',
  'q.queued': 'Queued', 'q.running': 'Running', 'q.paused': 'Paused', 'q.done': 'Done', 'q.failed': 'Failed', 'q.canceled': 'Canceled',
  'q.open': 'Open in cutter', 'q.show': 'Show in folder', 'q.pause': 'Pause', 'q.resume': 'Resume', 'q.retry': 'Retry',
  'q.cancel': 'Cancel', 'q.remove': 'Remove from list', 'q.minLeft': '{m} min {s} s left', 'q.secLeft': '{s} s left',

  'cut.title': 'Cut', 'cut.drop': 'Drop a video or audio file here', 'cut.open': 'Open file', 'cut.openAnother': 'Open another file',
  'cut.noPreview': 'Preview is not supported for this format yet. You can still type start and end times and cut the file.',
  'cut.strip': 'Clip strip', 'cut.dragStart': 'Drag start', 'cut.dragEnd': 'Drag end', 'cut.play': 'Play', 'cut.pause': 'Pause',
  'cut.time': 'Playback time', 'cut.of': '{t} of {d}', 'cut.clips': 'Clips', 'cut.count': 'Number of clips',
  'cut.export1': 'Export clip', 'cut.exportN': 'Export {n} clips', 'cut.start': 'Start', 'cut.end': 'End', 'cut.length': 'Length',
  'cut.mode': 'Export', 'cut.av': 'Video and audio', 'cut.audio': 'Audio only', 'cut.clipN': 'Clip {n}',
  'cut.setStart': 'Set start', 'cut.setEnd': 'Set end', 'cut.setStartTip': 'Set start at the playhead', 'cut.setEndTip': 'Set end at the playhead', 'cut.startN': 'Start clip {n}', 'cut.endN': 'End clip {n}', 'cut.modeN': 'Export clip {n}', 'cut.format': 'Audio format', 'cut.formatN': 'Audio format clip {n}', 'cut.original': 'Original',
  'cut.noteFormat': 'Original keeps the audio exactly as it is, without re-encoding. MP3, M4A and Opus are re-encoded at high quality: a little quality is lost, but the files play almost everywhere. FLAC and WAV do not sound better than the source. Re-encoded clips are cut exactly at the selected times.',
  'cut.tv': 'TV-friendly MP4', 'cut.noteTv': 'TV-friendly MP4 saves the clip as H.264 video and AAC audio, which plays on almost all TVs. What is not already H.264 or AAC is re-encoded, which takes longer and costs a little quality.',
  'cut.noteAv': 'Each clip becomes its own file that starts at 0, and the original file is not changed. Video and audio are copied without losing quality. Video clips start on the nearest keyframe before the selected start, so they can be slightly longer than selected.',
  'cut.noteAudio': 'Audio only uses the first audio track. MP3 is chosen first. Choose Original to keep the audio without re-encoding.',
  'note.tvAlready': 'Already TV-friendly (H.264 and AAC in MP4). No new file was made.', 'note.tvRemuxed': 'Moved to MP4 without re-encoding.',
  'set.sponsors': 'Remove sponsor segments from YouTube videos (SponsorBlock)', 'set.sponsorsNote': 'SponsorBlock is a database where viewers mark paid ads in videos. The segment is cut out without re-encoding, so there can be a small jump in the picture where it was.',
  'dl.inPlaylist': 'This video is part of a playlist.', 'dl.showPlaylist': 'Show the playlist', 'dl.playlistCount': '{n} videos',
  'dl.selectAll': 'Select all', 'dl.selectNone': 'Select none', 'dl.startMany': 'Download {n} selected', 'dl.unavailable': 'not available',
  'dl.playlistFolder': 'The files are saved in a subfolder named after the playlist, with the number from the list first in the file name.',
  'cut.tvMany': 'Make files TV-friendly', 'cut.tvManyTip': 'Choose one or more videos. New files are saved next to them, with (TV) in the name. Files that are already H.264 and AAC in MP4 are skipped.',
  'err.noWhisper': 'Subtitles need whisper-cli, which comes with the installed app.', 'err.subs': 'Could not make subtitles: {detail}', 'err.subsBusy': 'Wait until the subtitles in the queue are done.',
  'job.subs': '{title} (English subtitles)', 'job.subsModel': '{title} (downloading the {model} model first)',
  'note.subs': '{n} subtitle lines saved as an SRT file next to the video.', 'note.subsEmbedded': '{n} subtitle lines added to the video, and saved as {srt}.', 'note.subsNone': 'No speech was found, so the SRT file is empty.',
  'cut.subsMany': 'Make English subtitles', 'cut.subsTip': 'Choose one or more videos or audio files. The speech is turned into English subtitles on this PC. The SRT file is saved next to the file with the same name.',
  'set.subs': 'Subtitles (English)', 'set.subsModel': 'Model', 'set.subsGpu': 'Use the graphics card (Vulkan) when there is one', 'set.subsEmbed': 'Also add the subtitles inside MP4, MOV and MKV files (no re-encoding)',
  'set.subsNote': 'Larger models make fewer mistakes, but are slower. The model is downloaded the first time it is used.', 'set.modelReady': 'downloaded', 'set.modelDelete': 'Delete',
  'set.subsMissing': 'whisper-cli is missing. It comes with the installed app.',
  'model.base.en': 'Base (142 MB, fast)', 'model.small.en': 'Small (466 MB, recommended)', 'model.medium.en': 'Medium (1.5 GB, better)', 'model.large-v3-turbo': 'Large v3 Turbo (1.5 GB, best, needs a graphics card)',
  'cut.loop': 'Loop', 'cut.loopTip': 'Plays the selected clip over and over, so it is easier to adjust start and end', 'cut.scLoop': 'loop',
  'cut.scClip': 'Shortcuts for the selected clip:', 'cut.scStart': 'start', 'cut.scEnd': 'end', 'cut.scPlayback': 'Playback:',
  'cut.scSpace': 'Space', 'cut.scPlay': 'play', 'cut.scSecond': 'one second, with', 'cut.scTen': 'ten seconds',
  'cut.aboutFile': 'About the file', 'cut.video': 'Video', 'cut.audioStream': 'Audio', 'cut.subtitles': 'Subtitles', 'cut.cover': 'Cover art',
  'cut.other': 'Other', 'cut.fps': '{n} fps', 'cut.channels': '{n} channels',

  'join.title': 'Join audio', 'join.drop': 'Drop audio files here, or add clips from the queue', 'join.add': 'Add files',
  'join.empty': 'Add at least two files. Video files can be used too: their first audio track is joined.',
  'join.up': 'Move up', 'join.down': 'Move down', 'join.remove': 'Remove', 'join.clear': 'Remove all', 'join.total': 'Total length {t}',
  'join.format': 'Audio format', 'join.start': 'Join {n} files', 'join.reading': 'Reading file',
  'join.lossless': 'The files have the same format and can be joined without re-encoding.',
  'join.mismatch': 'The files have different formats, so they must be re-encoded. Choose an audio format.',
  'join.note': 'Original joins without re-encoding. With MP3, AAC and Opus this can give a tiny click where the files meet. Choose a format to re-encode if you want seamless transitions.',
  'join.noteFormat': 'MP3, M4A and Opus are re-encoded at high quality and play almost everywhere. FLAC and WAV do not sound better than the source.',
  'join.noAudio': 'No audio', 'join.added': 'Added to Join', 'q.addToJoin': 'Add to Join',
  'set.title': 'Settings', 'set.language': 'Language', 'set.tools': 'Tools',
  'set.toolsNote': "The app downloads the tools from their publishers' GitHub pages and verifies the checksums. yt-dlp uses Deno for YouTube.",
  'set.missing': 'Missing', 'set.notWorking': 'Not working', 'set.custom': 'chosen by you', 'set.managed': 'installed by the app',
  'set.system': 'from the system', 'set.srcMissing': 'missing', 'set.chooseFile': 'Choose file', 'set.useDefault': 'Use default',
  'set.install': 'Install missing tools', 'set.update': 'Update yt-dlp', 'set.allInstalled': 'All tools are installed.',
  'set.folders': 'Folders', 'set.downloads': 'Normal download', 'set.clips': 'Clips', 'set.sameFolder': 'Same folder as the original file',
  'set.chooseFolder': 'Choose folder', 'set.useOriginal': 'Use original folder', 'set.defaults': 'Download defaults',
  'set.quality': 'Quality', 'set.videoFormat': 'Video format', 'set.audioFormat': 'Audio format', 'set.simultaneous': 'Simultaneous downloads',
  'set.thumbnail': 'Embed thumbnail in the file',

  'info.close': 'Close',

  'err.toolMissing': '{tool} is missing. Install the tools under Settings.',
  'err.unsupported': 'Automatic installation is not supported on this system.',
  'err.noChecksum': 'Could not find the checksum for {label}.',
  'err.badChecksum': 'The checksum for {label} does not match. The file was discarded.',
  'err.unpack': 'Unpacking {label} failed: {detail}', 'err.notInArchive': 'Could not find {tool} in the archive.',
  'err.fetch': 'Could not fetch {url} (HTTP {status}).', 'err.download': 'Could not download {label} (HTTP {status}).',
  'err.noDuration': 'The file has no readable duration.', 'err.read': 'Could not read the file: {detail}',
  'err.badUrl': 'Paste a valid web address.', 'err.httpOnly': 'Only addresses starting with http or https can be downloaded.',
  'err.playlistEmpty': 'The playlist is empty, or its videos could not be read.',
  'err.ytdlpSilent': 'yt-dlp stopped without an error message.', 'err.timeout': 'The website did not respond within 90 seconds.',
  'err.noFile': 'The download finished, but yt-dlp reported no file.', 'err.stopped': 'Stopped',
  'err.badTimes': 'Start and end must be valid times.', 'err.outside': 'The clip must be within the length of the file.',
  'err.order': 'End must come after start.', 'err.noAudio': 'This file has no audio.', 'err.noVideo': 'This file has no video.', 'err.tv': 'Could not make the file TV-friendly: {detail}',
  'err.cut': 'FFmpeg could not cut the file: {detail}', 'err.clipCount': 'Choose between 1 and {max} clips.',
  'err.joinNoAudio': '{name} has no audio.', 'err.joinCount': 'Choose between 2 and {max} files.',
  'err.joinMismatch': 'The files have different audio formats. Choose a format to re-encode to.', 'err.join': 'FFmpeg could not join the files: {detail}',
  'note.joinCopy': 'Joined without re-encoding.', 'note.joinEncode': 'Joined and re-encoded.', 'job.join': 'Join {n} files ({fmt})', 'file.joined': 'joined',
  'err.joinEffectsOriginal': 'Effects need re-encoding. Choose an audio format other than Original.',
  'err.crossfadeTooLong': 'The crossfade must be shorter than the shortest file ({s} s).',
  'set.updateFfmpeg': 'Update FFmpeg',
  'join.effects': 'Effects', 'join.speed': 'Speed', 'join.speedN': 'Speed for file {n}', 'join.setAll': 'Set all to', 'join.speedAll': 'Speed for all files', 'join.choose': 'Choose', 'join.trim': 'Remove silence at the start and end of each file',
  'join.normalize': 'Even out the volume', 'join.fadeIn': 'Fade in', 'join.fadeOut': 'Fade out', 'join.crossfade': 'Crossfade between files',
  'join.none': 'None', 'join.seconds': '{s} s', 'join.tags': 'Title and artist', 'join.titleField': 'Title', 'join.artist': 'Artist',
  'join.cover': 'Include cover art from the first file that has it (MP3, M4A and FLAC)',
  'join.effectsNote': 'Effects need re-encoding, so Original is not available while an effect is on.',
  'join.preview': 'Listen to the result', 'join.previewing': 'Making preview, {p} %', 'join.previewStop': 'Stop',
  'join.previewOld': 'The choices have changed since this preview was made.', 'join.length': 'Result about {t}',
  'cut.zoomIn': 'Zoom in', 'cut.zoomOut': 'Zoom out', 'cut.zoomFit': 'Show all', 'cut.snap': 'Snap to silence',
  'cut.snapTip': 'Start and end move to the quietest point within half a second', 'cut.waveLoading': 'Reading the waveform',
  'cut.zoomHint': 'Ctrl + scroll wheel zooms, the scroll wheel moves.', 'cut.restored': 'The clips from last time were restored.', 'cut.reset': 'Start over',
  'upd.new': 'Snuttefanger {v} is available. You have {cur}.', 'upd.download': 'Download', 'upd.later': 'Not now',
  'upd.ytdlpOld': 'yt-dlp is {d} days old. YouTube changes often, so update it if downloads stop working.', 'upd.updating': 'Updating yt-dlp',
  'set.updates': 'Updates', 'set.checkUpdates': 'Check for new versions when the app starts',
  'cut.undo': 'Undo', 'cut.redo': 'Redo', 'cut.nameN': 'Name of clip {n}', 'cut.selectN': 'Select clip {n}', 'cut.toJoin': 'Export and add to Join',
  'cut.nameNote': 'A name becomes the file name. Without a name the file is named after the original and the times.',
  'join.waiting': 'Waiting for {n} clips from Cut. They are added here in order when they are done.', 'join.someFailed': '{n} of the clips failed and were not added. See Queue.',
  'err.clipN': 'Clip {n}: {inner}', 'err.mode': 'Unknown export type.',
  'note.tvEncoded': 'Re-encoded to H.264 and AAC so that it plays on TVs.', 'job.tv': '{title} (TV-friendly MP4)', 'file.tvClip': 'TV clip',
  'note.keyframe': 'The clip is {s} s longer than selected, because lossless cutting has to start on a keyframe.',
  'job.clip': 'Clip from {name}', 'job.clipOf': 'Clip {i} of {n} from {name}', 'job.audio': '{title} (audio, {fmt})', 'fmt.original': 'original',
  'inst.downloading': 'Downloading {label}', 'inst.unpacking': 'Unpacking {label}', 'inst.ready': 'The tools are ready.', 'inst.stopped': 'Installation stopped.',
  'dlg.media': 'Video and audio', 'dlg.all': 'All files', 'file.clip': 'clip', 'file.audioClip': 'audio clip', 'unknown': 'unknown',
};

type Key = keyof typeof en;

const nb: Record<Key, string> = {
  'nav.download': 'Last ned', 'nav.cut': 'Klipp', 'nav.join': 'Skjøt', 'nav.convert': 'Konverter', 'nav.queue': 'Kø',
  'conv.title': 'Konverter', 'conv.tvTitle': 'Gjør filer TV-vennlige', 'conv.tvButton': 'Velg videoer', 'conv.subsTitle': 'Lag engelske undertekster', 'conv.subsButton': 'Velg filer',
  'conv.orDrop': 'eller slipp filer her', 'conv.model': 'Modell:', 'conv.modelFirst': 'lastes ned første gang', 'nav.settings': 'Innstillinger',
  'app.menu': 'Hovedmeny', 'app.about': 'Om appen og hjelp',
  'app.toolsBanner': 'Snuttefanger trenger yt-dlp og FFmpeg før den kan laste ned og klippe.', 'app.goToTools': 'Gå til verktøy',

  'dl.quickTitle': 'Hurtig MP3', 'dl.quickLabel': 'Lenke for hurtig MP3', 'dl.quickPlaceholder': 'Lim inn en lenke, så lastes lyden ned som MP3 med en gang',
  'dl.quickHint': 'Nedlastingen starter så snart du limer inn. Du kan lime inn neste lenke med en gang.',
  'dl.cutTitle': 'Last ned til Klipp', 'dl.cutLabel': 'Lenke som skal lastes ned og klippes', 'dl.cutPlaceholder': 'Lim inn en lenke, velg MP3 eller video, og velg Last ned og klipp',
  'dl.cutStart': 'Last ned og klipp', 'dl.cutHint': 'Last ned som MP3 eller video, så åpnes Klipp med filen så snart den er ferdig.',
  'dl.quickDesc': 'Lim inn en lenke, så lastes lyden ned som MP3 med en gang. Du kan lime inn neste lenke med en gang.',
  'dl.normalDesc': 'Hent info først, og velg selv video og lyd eller bare lyd, kvalitet og format.', 'dl.changeInSettings': 'Endres under Innstillinger', 'dl.cutStarted': 'Laster ned: {url}. Klipp åpnes når den er ferdig.',
  'set.quickDir': 'Hurtig MP3', 'set.cutDownloadDir': 'Last ned til Klipp', 'set.joinDir': 'Skjøtede filer', 'set.sameAsFirst': 'Samme mappe som første fil', 'set.useFirst': 'Bruk mappen til første fil',
  'dl.mp4': 'MP4 (TV-vennlig)', 'dl.mp4Note': 'MP4 bruker H.264-video og AAC-lyd, som spilles på nesten alle TV-er og telefoner. Fra YouTube er det som regel maks 1080p. Velg MKV for å få høyest kvalitet.',
  'dl.quickAs': 'Last ned som', 'dl.quickVideo': 'Video ({fmt})',
  'dl.quickStarted': 'Startet: {url}', 'dl.quickFolder': 'Lagres i', 'dl.normal': 'Tilpasset nedlasting',
  'dl.title': 'Last ned', 'dl.address': 'Nettadresse', 'dl.placeholder': 'Lim inn adressen til en video',
  'dl.getInfo': 'Hent info', 'dl.gettingInfo': 'Henter info', 'dl.type': 'Last ned', 'dl.typeLabel': 'Hva som lastes ned',
  'dl.videoAudio': 'Video og lyd', 'dl.audioOnly': 'Bare lyd', 'dl.quality': 'Kvalitet', 'dl.best': 'Beste tilgjengelige',
  'dl.upTo': 'Opptil {q}p', 'dl.fileFormat': 'Filformat', 'dl.audioFormat': 'Lydformat',
  'dl.noteBig': '{fmt} tar mer plass, men gir ikke bedre lyd enn kilden. Nettsteder leverer normalt tapsbeheftet lyd.',
  'dl.noteReencode': 'Lyden omkodes hvis kilden har et annet format, og det gir et lite kvalitetstap.',
  'dl.noteKeep': 'Lyden beholdes uendret hvis kilden allerede har dette formatet.',
  'dl.saveTo': 'Lagres i', 'dl.chooseFolder': 'Velg mappe', 'dl.start': 'Last ned',
  'dl.hint': 'Hent info for å se videoen før du laster den ned. Last bare ned innhold du har rett til å bruke.',

  'q.title': 'Kø', 'q.empty': 'Nedlastinger og klipp vises her når du starter dem.',
  'q.queued': 'I kø', 'q.running': 'Pågår', 'q.paused': 'Pauset', 'q.done': 'Ferdig', 'q.failed': 'Feilet', 'q.canceled': 'Avbrutt',
  'q.open': 'Åpne i klipperen', 'q.show': 'Vis i mappe', 'q.pause': 'Pause', 'q.resume': 'Fortsett', 'q.retry': 'Prøv igjen',
  'q.cancel': 'Avbryt', 'q.remove': 'Fjern fra listen', 'q.minLeft': '{m} min {s} s igjen', 'q.secLeft': '{s} s igjen',

  'cut.title': 'Klipp', 'cut.drop': 'Slipp en video- eller lydfil her', 'cut.open': 'Åpne fil', 'cut.openAnother': 'Åpne en annen fil',
  'cut.noPreview': 'Forhåndsvisning støttes ikke for dette formatet ennå. Du kan fortsatt skrive inn start og slutt og klippe filen.',
  'cut.strip': 'Klippestripe', 'cut.dragStart': 'Dra start', 'cut.dragEnd': 'Dra slutt', 'cut.play': 'Spill av', 'cut.pause': 'Pause',
  'cut.time': 'Avspillingstid', 'cut.of': '{t} av {d}', 'cut.clips': 'Klipp', 'cut.count': 'Antall klipp',
  'cut.export1': 'Eksporter klipp', 'cut.exportN': 'Eksporter {n} klipp', 'cut.start': 'Start', 'cut.end': 'Slutt', 'cut.length': 'Lengde',
  'cut.mode': 'Eksport', 'cut.av': 'Video og lyd', 'cut.audio': 'Bare lyd', 'cut.clipN': 'Klipp {n}',
  'cut.setStart': 'Sett start', 'cut.setEnd': 'Sett slutt', 'cut.setStartTip': 'Sett start der avspillingen står', 'cut.setEndTip': 'Sett slutt der avspillingen står', 'cut.startN': 'Start klipp {n}', 'cut.endN': 'Slutt klipp {n}', 'cut.modeN': 'Eksport klipp {n}', 'cut.format': 'Lydformat', 'cut.formatN': 'Lydformat klipp {n}', 'cut.original': 'Original',
  'cut.noteFormat': 'Original beholder lyden nøyaktig som den er, uten omkoding. MP3, M4A og Opus kodes om med høy kvalitet: litt kvalitet går tapt, men filene spilles nesten overalt. FLAC og WAV gir ikke bedre lyd enn kilden. Omkodede klipp kuttes nøyaktig på valgte tider.',
  'cut.tv': 'TV-vennlig MP4', 'cut.noteTv': 'TV-vennlig MP4 lagrer klippet som H.264-video og AAC-lyd, som spilles på nesten alle TV-er. Det som ikke allerede er H.264 eller AAC, kodes om. Det tar lengre tid og koster litt kvalitet.',
  'cut.noteAv': 'Hvert klipp blir en egen fil som starter på 0, og originalfilen endres ikke. Video og lyd kopieres uten kvalitetstap. Videoklipp starter på nærmeste keyframe før valgt start, så de kan bli litt lengre enn valgt.',
  'cut.noteAudio': 'Bare lyd bruker første lydspor. MP3 er førstevalget. Velg Original for å beholde lyden uten omkoding.',
  'note.tvAlready': 'Allerede TV-vennlig (H.264 og AAC i MP4). Ingen ny fil ble laget.', 'note.tvRemuxed': 'Flyttet til MP4 uten omkoding.',
  'set.sponsors': 'Fjern sponsorbiter fra YouTube-videoer (SponsorBlock)', 'set.sponsorsNote': 'SponsorBlock er en database der seere merker betalt reklame i videoer. Delen klippes bort uten omkoding, så det kan bli et lite hopp i bildet der den var.',
  'dl.inPlaylist': 'Videoen hører til en spilleliste.', 'dl.showPlaylist': 'Vis spillelisten', 'dl.playlistCount': '{n} videoer',
  'dl.selectAll': 'Velg alle', 'dl.selectNone': 'Velg ingen', 'dl.startMany': 'Last ned {n} valgte', 'dl.unavailable': 'ikke tilgjengelig',
  'dl.playlistFolder': 'Filene lagres i en undermappe med listens navn, med nummeret fra listen først i filnavnet.',
  'cut.tvMany': 'Gjør filer TV-vennlige', 'cut.tvManyTip': 'Velg én eller flere videoer. Nye filer lagres ved siden av, med (TV) i navnet. Filer som allerede er H.264 og AAC i MP4, hoppes over.',
  'err.noWhisper': 'Undertekster krever whisper-cli, som følger med den installerte appen.', 'err.subs': 'Klarte ikke å lage undertekster: {detail}', 'err.subsBusy': 'Vent til undertekstene i køen er ferdige.',
  'job.subs': '{title} (engelske undertekster)', 'job.subsModel': '{title} (laster ned modellen {model} først)',
  'note.subs': '{n} tekstlinjer lagret som SRT-fil ved siden av videoen.', 'note.subsEmbedded': '{n} tekstlinjer lagt inn i videoen, og lagret som {srt}.', 'note.subsNone': 'Fant ingen tale, så SRT-filen er tom.',
  'cut.subsMany': 'Lag engelske undertekster', 'cut.subsTip': 'Velg én eller flere videoer eller lydfiler. Talen gjøres om til engelske undertekster på denne PC-en. SRT-filen lagres ved siden av filen, med samme navn.',
  'set.subs': 'Undertekster (engelsk)', 'set.subsModel': 'Modell', 'set.subsGpu': 'Bruk skjermkortet (Vulkan) når det finnes', 'set.subsEmbed': 'Legg også undertekstene inni MP4-, MOV- og MKV-filer (uten omkoding)',
  'set.subsNote': 'Større modeller gjør færre feil, men er tregere. Modellen lastes ned første gang den brukes.', 'set.modelReady': 'lastet ned', 'set.modelDelete': 'Slett',
  'set.subsMissing': 'whisper-cli mangler. Den følger med den installerte appen.',
  'model.base.en': 'Base (142 MB, rask)', 'model.small.en': 'Small (466 MB, anbefalt)', 'model.medium.en': 'Medium (1,5 GB, bedre)', 'model.large-v3-turbo': 'Large v3 Turbo (1,5 GB, best, trenger skjermkort)',
  'cut.loop': 'Løkke', 'cut.loopTip': 'Spiller valgt klipp om og om igjen, så det er lettere å justere start og slutt', 'cut.scLoop': 'løkke',
  'cut.scClip': 'Hurtigtaster for valgt klipp:', 'cut.scStart': 'start', 'cut.scEnd': 'slutt', 'cut.scPlayback': 'Avspilling:',
  'cut.scSpace': 'Mellomrom', 'cut.scPlay': 'spill av', 'cut.scSecond': 'ett sekund, med', 'cut.scTen': 'ti sekunder',
  'cut.aboutFile': 'Om filen', 'cut.video': 'Video', 'cut.audioStream': 'Lyd', 'cut.subtitles': 'Undertekst', 'cut.cover': 'Omslagsbilde',
  'cut.other': 'Annet', 'cut.fps': '{n} bilder/s', 'cut.channels': '{n} kanaler',

  'join.title': 'Skjøt lyd', 'join.drop': 'Slipp lydfiler her, eller legg til klipp fra køen', 'join.add': 'Legg til filer',
  'join.empty': 'Legg til minst to filer. Videofiler kan også brukes: da skjøtes første lydspor.',
  'join.up': 'Flytt opp', 'join.down': 'Flytt ned', 'join.remove': 'Fjern', 'join.clear': 'Fjern alle', 'join.total': 'Samlet lengde {t}',
  'join.format': 'Lydformat', 'join.start': 'Skjøt {n} filer', 'join.reading': 'Leser filen',
  'join.lossless': 'Filene har samme format og kan skjøtes uten omkoding.',
  'join.mismatch': 'Filene har ulike formater, så de må kodes om. Velg et lydformat.',
  'join.note': 'Original skjøter uten omkoding. Med MP3, AAC og Opus kan det gi et lite klikk der filene møtes. Velg et format å kode om til hvis du vil ha sømløse overganger.',
  'join.noteFormat': 'MP3, M4A og Opus kodes om med høy kvalitet og spilles nesten overalt. FLAC og WAV gir ikke bedre lyd enn kilden.',
  'join.noAudio': 'Ingen lyd', 'join.added': 'Lagt til i Skjøt', 'q.addToJoin': 'Legg til i Skjøt',
  'set.title': 'Innstillinger', 'set.language': 'Språk', 'set.tools': 'Verktøy',
  'set.toolsNote': 'Appen laster ned verktøyene fra utgivernes GitHub-sider og kontrollerer sjekksummene. yt-dlp bruker Deno for YouTube.',
  'set.missing': 'Mangler', 'set.notWorking': 'Virker ikke', 'set.custom': 'valgt av deg', 'set.managed': 'installert av appen',
  'set.system': 'fra systemet', 'set.srcMissing': 'mangler', 'set.chooseFile': 'Velg fil', 'set.useDefault': 'Bruk standard',
  'set.install': 'Installer det som mangler', 'set.update': 'Oppdater yt-dlp', 'set.allInstalled': 'Alle verktøy er installert.',
  'set.folders': 'Mapper', 'set.downloads': 'Vanlig nedlasting', 'set.clips': 'Klipp', 'set.sameFolder': 'Samme mappe som originalfilen',
  'set.chooseFolder': 'Velg mappe', 'set.useOriginal': 'Bruk originalmappen', 'set.defaults': 'Standardvalg for nedlasting',
  'set.quality': 'Kvalitet', 'set.videoFormat': 'Videoformat', 'set.audioFormat': 'Lydformat', 'set.simultaneous': 'Samtidige nedlastinger',
  'set.thumbnail': 'Bygg inn miniatyrbilde i filen',

  'info.close': 'Lukk',

  'err.toolMissing': '{tool} mangler. Installer verktøyene under Innstillinger.',
  'err.unsupported': 'Automatisk installasjon støttes ikke på dette systemet.',
  'err.noChecksum': 'Fant ikke sjekksum for {label}.',
  'err.badChecksum': 'Sjekksummen for {label} stemmer ikke. Filen er forkastet.',
  'err.unpack': 'Utpakking av {label} feilet: {detail}', 'err.notInArchive': 'Fant ikke {tool} i arkivet.',
  'err.fetch': 'Kunne ikke hente {url} (HTTP {status}).', 'err.download': 'Kunne ikke laste ned {label} (HTTP {status}).',
  'err.noDuration': 'Filen har ingen lesbar varighet.', 'err.read': 'Kunne ikke lese filen: {detail}',
  'err.badUrl': 'Lim inn en gyldig nettadresse.', 'err.httpOnly': 'Bare adresser som starter med http eller https kan lastes ned.',
  'err.playlistEmpty': 'Spillelisten er tom, eller videoene i den kunne ikke leses.',
  'err.ytdlpSilent': 'yt-dlp stoppet uten feilmelding.', 'err.timeout': 'Nettstedet svarte ikke innen 90 sekunder.',
  'err.noFile': 'Nedlastingen ble ferdig, men yt-dlp oppga ingen fil.', 'err.stopped': 'Stoppet',
  'err.badTimes': 'Start og slutt må være gyldige tider.', 'err.outside': 'Klippet må ligge innenfor filens lengde.',
  'err.order': 'Slutt må komme etter start.', 'err.noAudio': 'Filen har ingen lyd.', 'err.noVideo': 'Filen har ingen video.', 'err.tv': 'Klarte ikke å gjøre filen TV-vennlig: {detail}',
  'err.cut': 'FFmpeg klarte ikke å klippe filen: {detail}', 'err.clipCount': 'Velg mellom 1 og {max} klipp.',
  'err.joinNoAudio': '{name} har ingen lyd.', 'err.joinCount': 'Velg mellom 2 og {max} filer.',
  'err.joinMismatch': 'Filene har ulike lydformater. Velg et format å kode om til.', 'err.join': 'FFmpeg klarte ikke å skjøte filene: {detail}',
  'note.joinCopy': 'Skjøtet uten omkoding.', 'note.joinEncode': 'Skjøtet og kodet om.', 'job.join': 'Skjøt {n} filer ({fmt})', 'file.joined': 'skjøtet',
  'err.joinEffectsOriginal': 'Effekter krever omkoding. Velg et annet lydformat enn Original.',
  'err.crossfadeTooLong': 'Krysstoningen må være kortere enn den korteste filen ({s} s).',
  'set.updateFfmpeg': 'Oppdater FFmpeg',
  'join.effects': 'Effekter', 'join.speed': 'Hastighet', 'join.speedN': 'Hastighet for fil {n}', 'join.setAll': 'Sett alle til', 'join.speedAll': 'Hastighet for alle filer', 'join.choose': 'Velg', 'join.trim': 'Fjern stillhet i starten og slutten av hver fil',
  'join.normalize': 'Utjevn lydnivået', 'join.fadeIn': 'Fade inn', 'join.fadeOut': 'Fade ut', 'join.crossfade': 'Krysstoning mellom filene',
  'join.none': 'Ingen', 'join.seconds': '{s} s', 'join.tags': 'Tittel og artist', 'join.titleField': 'Tittel', 'join.artist': 'Artist',
  'join.cover': 'Ta med omslagsbilde fra første fil som har det (MP3, M4A og FLAC)',
  'join.effectsNote': 'Effekter krever omkoding, så Original er ikke tilgjengelig når en effekt er på.',
  'join.preview': 'Lytt til resultatet', 'join.previewing': 'Lager forhåndsvisning, {p} %', 'join.previewStop': 'Stopp',
  'join.previewOld': 'Valgene er endret siden denne forhåndsvisningen ble laget.', 'join.length': 'Resultatet blir ca. {t}',
  'cut.zoomIn': 'Zoom inn', 'cut.zoomOut': 'Zoom ut', 'cut.zoomFit': 'Vis alt', 'cut.snap': 'Fest til stillhet',
  'cut.snapTip': 'Start og slutt flyttes til det stilleste punktet innenfor et halvt sekund', 'cut.waveLoading': 'Leser bølgeformen',
  'cut.zoomHint': 'Ctrl + musehjul zoomer, musehjulet flytter.', 'cut.restored': 'Klippene fra forrige gang er hentet frem.', 'cut.reset': 'Start på nytt',
  'upd.new': 'Snuttefanger {v} er klar. Du har {cur}.', 'upd.download': 'Last ned', 'upd.later': 'Ikke nå',
  'upd.ytdlpOld': 'yt-dlp er {d} dager gammel. YouTube endrer seg ofte, så oppdater den hvis nedlasting slutter å virke.', 'upd.updating': 'Oppdaterer yt-dlp',
  'set.updates': 'Oppdateringer', 'set.checkUpdates': 'Se etter nye versjoner når appen starter',
  'cut.undo': 'Angre', 'cut.redo': 'Gjør om', 'cut.nameN': 'Navn på klipp {n}', 'cut.selectN': 'Velg klipp {n}', 'cut.toJoin': 'Eksporter og legg i Skjøt',
  'cut.nameNote': 'Et navn blir filnavnet. Uten navn får filen navnet til originalen og tidene.',
  'join.waiting': 'Venter på {n} klipp fra Klipp. De legges til her i riktig rekkefølge når de er ferdige.', 'join.someFailed': '{n} av klippene feilet og ble ikke lagt til. Se Kø.',
  'err.clipN': 'Klipp {n}: {inner}', 'err.mode': 'Ukjent eksporttype.',
  'note.tvEncoded': 'Kodet om til H.264 og AAC, så filen spilles på TV.', 'job.tv': '{title} (TV-vennlig MP4)', 'file.tvClip': 'TV-klipp',
  'note.keyframe': 'Klippet ble {s} s lengre enn valgt, fordi tapsfri klipping må starte på en keyframe.',
  'job.clip': 'Klipp fra {name}', 'job.clipOf': 'Klipp {i} av {n} fra {name}', 'job.audio': '{title} (lyd, {fmt})', 'fmt.original': 'original',
  'inst.downloading': 'Laster ned {label}', 'inst.unpacking': 'Pakker ut {label}', 'inst.ready': 'Verktøyene er klare.', 'inst.stopped': 'Installasjonen stoppet.',
  'dlg.media': 'Video og lyd', 'dlg.all': 'Alle filer', 'file.clip': 'klipp', 'file.audioClip': 'lydklipp', 'unknown': 'ukjent',
};

export type TextKey = Key;
type Vars = Record<string, string | number>;
const TABLES: Record<Language, Record<Key, string>> = { en, nb };
const MARK = '\u0001';

export function isLanguage(v: unknown): v is Language { return v === 'en' || v === 'nb'; }

/** Windows-språk nb, nn eller no gir norsk. Alt annet gir engelsk. */
export function languageFromLocale(locale: string): Language {
  return /^(nb|nn|no)\b/i.test(locale) ? 'nb' : 'en';
}

/** En melding som kan oversettes senere. Brukes for feil, notater og titler fra hovedprosessen. */
export function msg(key: Key, vars: Vars = {}): string {
  return `${MARK}${key}${MARK}${JSON.stringify(vars)}`;
}

export function translate(lang: Language, key: Key, vars: Vars = {}): string {
  const template = TABLES[lang][key] ?? en[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (_, name: string) => {
    const v = vars[name];
    if (v === undefined) return `{${name}}`;
    if (typeof v === 'number') return v.toLocaleString(lang === 'nb' ? 'nb-NO' : 'en-GB', { maximumFractionDigits: 1 });
    return translateMessage(lang, v);
  });
}

/** Oversetter en melding laget med msg. Annen tekst, for eksempel feil fra yt-dlp, vises som den er. */
export function translateMessage(lang: Language, text: string): string {
  const m = text.match(/\u0001([\w.]+)\u0001(\{.*\})$/s);
  if (!m || !(m[1] in en)) return text;
  try { return translate(lang, m[1] as Key, JSON.parse(m[2])); } catch { return text; }
}
