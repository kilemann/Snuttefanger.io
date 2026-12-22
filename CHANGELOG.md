# Changelog

The project uses [semantic versioning](https://semver.org/).

## 0.22.0 (2026-12-22)

### Added
- The queue is saved and comes back when the app is opened again. Jobs that were running or waiting are paused, and a message lets you continue them. Downloads continue where they stopped when the website allows it, and conversions start over.
- Queue buttons: resume all, retry failed, remove done and canceled, and cancel all (asks first, and turns off "Shut down the PC when the queue is done").
- Files that cannot be read are explained: empty, only zeros at the start (a download or copy that stopped), a compressed file, a web page, or no longer there.
- After making a file TV-friendly, the length of the video is compared with the original. If more than 5 seconds and 1 % is missing, the queue says so. MPEG files (VOB, MPG, TS) are not compared, because their length is only an estimate.
- TV files and TV clips keep all audio tracks, not only the first. Under Settings you can choose which language comes first.

### Changed
- TV files get their name when they are finished. Until then they are called `.snutt-tv-…mp4`, so a half-finished file is never taken for a finished one.
- English subtitles are made from the audio track marked as English, if there is one.

## 0.21.0 (2026-12-20)

### Added
- TV files under Settings, Folders: next to the original as before, or a folder you choose. When you choose a whole folder in Convert, its subfolders are made again in the TV folder, so seasons stay apart. Subtitle files follow the TV file there.
- Name of TV files: with (TV) after the name as before, or the same name as the original. If the original is an MP4 in the same folder, (TV) is added anyway, so the original is never overwritten. If the name is taken, the new file gets 2, 3 and so on.
- With its own TV folder, files that are already TV-friendly are copied there without re-encoding, so the folder is complete.
- Files that are done already are recognised in the TV folder too, and the TV folder itself is not gone through when making TV files, so TV files never become originals.
- The Convert card shows where TV files are saved and what they are called.

## 0.20.0 (2026-12-15)

### Added
- Choose subtitles for each video download: a list next to the other choices in Download to Cut (when video is chosen) and in Custom download (Video and audio). It starts on the choice under Settings, and applies to the whole playlist when downloading one. Audio downloads never get subtitles.

## 0.19.0 (2026-12-14)

### Added
- A Windows notification when the queue is done and the window is not in front, with how many jobs finished and failed. It can be turned off under Settings.
- Shut down the PC when the queue is done: a choice at the top of Queue while jobs are running. Windows shows its own warning and waits one minute, and the app shows a button that cancels the shutdown.
- Subtitles from the website when downloading video, saved as SRT next to the video with the same name. Under Settings: off, English and Norwegian made by people (default), or English also automatic from YouTube. Automatic Norwegian is machine translated and is not fetched. SponsorBlock cuts the subtitles together with the video. A subtitle that cannot be fetched only gives a warning, and the video is downloaded anyway.
- Even out the volume (EBU R128, -16 LUFS, as in Join) when making files TV-friendly under Convert. The video is copied when it can be, and files that are already TV-friendly also get a TV version.
- yt-dlp updates itself at startup when it is more than a week old, and downloads wait until the new one is in place. It can be turned off under Settings. Tools you have chosen yourself are not touched.

### Changed
- GitHub Actions use checkout 7, setup-node 7, cache 6 and upload-artifact 7, which run on Node 24. Node 20 is deprecated on the runners.
- The build checks the SHA-256 of the Silero VAD model, in addition to fetching it from a fixed commit.

## 0.18.0 (2026-12-03)

### Added
- Five skins under Settings, Appearance, with a small preview of each:
  - **Dark:** as before, and still the default.
  - **Light:** for daylight, with dark orange accents and high contrast.
  - **Northern lights:** night blue with a green and violet glow at the top, and headings in a gradient.
  - **Cassette:** brown and cream like an 80s cassette, with orange, mustard and rust, label stripes under the name, and headings in Consolas capitals.
  - **Rainbow:** a fun skin like Rainbow in PLC SignalScope, with a pastel rainbow background, Comic Sans, hot pink accents, rainbow buttons, progress bars and film strip, rainbow headings, and emoji in the menu (🌈 🦄 💖 ⭐ 🦋 🌸).
- All colours in the app are now theme variables, so every part follows the skin.

## 0.17.0 (2026-12-02)

### Added
- Subtitles follow TV-friendly files. Text subtitle tracks inside the file (SRT, ASS, WebVTT, MPEG-4 Timed Text) are kept as MPEG-4 Timed Text in the MP4. Picture subtitles from DVD and Blu-ray cannot be stored that way and are left out. Subtitle files next to the original are copied with the new name: Film.srt becomes Film (TV).srt, and Film.en.srt becomes Film (TV).en.srt. Existing files are not touched. Clips made with TV-friendly MP4 do not get subtitles, as before.
- Skip parts without speech (VAD) under Settings, on by default. whisper.cpp then uses Silero VAD 6.2.0, which comes with the app, and only sends the parts with speech to Whisper. This gives fewer false lines in music and silence.

### Changed
- The queue tells what was done with each TV-friendly file: video and audio re-encoded, only the video, only the audio, or moved to MP4 without re-encoding, and how many subtitles came along.

## 0.16.0 (2026-12-02)

### Added
- Choose folder on both cards in Convert. Folders can also be dropped on the cards. All video files (and audio files for subtitles) in the folder and its subfolders are added to the queue, in name order with numbers sorted correctly (Ep 2 before Ep 10). Hidden folders are skipped, and at most 2000 files are taken from one folder.
- Files that are done already are skipped, so the same folder can be run again when new files arrive. TV: files with (TV) in the name, and files that already have a (TV) version. Subtitles: files with a .srt or .en.srt, and originals that have a (TV) version, since that is the one to get subtitles.
- If everything in the folder is done already, the card says so instead of opening the queue.

## 0.15.0 (2026-12-01)

### Added
- Choice of quality for TV-friendly MP4 under Settings, used when the video is re-encoded: Fast (x264 veryfast, CRF 20, as before), Better (medium, CRF 18, new default) and Best (slow, CRF 17). FFmpeg's H.264 guide calls CRF 17–18 visually lossless or nearly so. Better takes about 3–4 times as long as Fast, and Best about 10 times. The Convert tab shows the quality in use.

## 0.14.0 (2026-12-01)

### Changed
- New Convert tab between Join and Queue, with Make files TV-friendly and Make English subtitles as two cards. They were buttons in Cut before.
- Files can be dropped on a card, as well as chosen with the button. The subtitle card shows which model is used, and whether it is downloaded the first time.

## 0.13.0 (2026-11-30)

### Added
- Make English subtitles in Cut: choose one or more videos or audio files, and the speech is turned into subtitles with whisper.cpp on this PC. Nothing is sent anywhere.
- The subtitles are saved as an SRT file next to the file, with the same name. If that file exists, the new one is called .en.srt. They are also added inside MP4, M4V, MOV and MKV files without re-encoding, which can be turned off under Settings.
- Choice of model under Settings: Base, Small (default), Medium or Large v3 Turbo. The model is downloaded from Hugging Face the first time and checked against the SHA-1 from whisper.cpp.
- whisper.cpp 1.9.6 comes with the app, built by GitHub Actions with Vulkan. The graphics card is used when there is one, and otherwise the processor.

## 0.12.1 (2026-11-30)

### Fixed
- Interlaced video (DV, DVD, video cameras, TV recordings) gave striped edges on moving objects after it was made TV-friendly. Such video is now deinterlaced with the FFmpeg filter bwdif, one frame per field, so 50i becomes 50p. H.264 that is only copied keeps its interlace flags, and the TV handles it.
- Videos with an odd width or height can be made TV-friendly. They are scaled to the nearest even size.

### Changed
- The file picker shows older video formats directly: M4V, WMV, ASF, MPG, MPEG, VOB, MTS, M2TS, TS, DV, 3GP, 3G2, FLV, DivX and OGV, plus WMA audio.

## 0.12.0 (2026-11-30)

### Added
- Playlists in Custom download. Pick the videos in a list. They are saved in a subfolder named after the playlist, with the number from the list first in the file name. A video link that is also part of a playlist gets a Show the playlist link. Quick MP3 and Download to Cut still take one video.
- Make files TV-friendly in Cut: choose one or more videos, and new files with (TV) in the name are saved next to them. MP4 files that are already H.264 and AAC are skipped.
- SponsorBlock: sponsor segments are cut out of YouTube videos during download. It can be turned off under Settings.
- Loop in Cut plays the selected clip over and over. The L key turns it on and off.

### Changed
- Each download job gets one video, even when the link is a playlist.

## 0.11.0 (2026-11-28)

### Changed
- Video downloads as MP4 choose H.264 video and AAC audio first, so the files play on TVs such as Samsung's 2021 models. If the site has no H.264 or AAC, the file is re-encoded after the download. MKV still gets the highest quality.

### Added
- New export choice TV-friendly MP4 in Cut. The clip is saved as H.264 and AAC, and only what is not already in that format is re-encoded.

## 0.10.0 (2026-11-10)

### Changed
- Folders are chosen under Settings only. Download and Join show where the files are saved, with a link to Settings.
- The three parts of Download are separate cards with their own colour and a short description. Choose quality and format is now called Custom download.
- Start and end lines in the Cut strip are thicker, and the clip number is shown as a clear badge.
- When a clip is set to Audio only, MP3 is chosen first and listed first. Original is still available.

## 0.9.0 (2026-11-09)

### Changed
- Download has three parts: Quick MP3 (starts when you paste), Download to Cut (MP3 or video, starts with the Download and cut button and opens in Cut when done) and normal download.
- Each part has its own folder: Quick MP3, Download to Cut and normal download. Join has its own folder for joined files (the folder of the first file by default). All folders are shown under Settings.
- When upgrading, the new folders start out as the folders used before.

### Fixed
- Clips changed less than a second before leaving Cut could be forgotten. They are now saved right away.
- Opening a file in Cut could show the previous file for a moment.

## 0.8.0 (2026-11-09)

### Added
- Quick download can download video as well as MP3. Choose under Download as. Video uses the file format chosen under Settings (MP4 by default).
- Open in Cut when the download is done: the file opens in Cut by itself, ready to cut. If several finish at the same time, the last one pasted is opened.

### Changed
- Quick MP3 is now called Quick download. The choices are remembered.

## 0.7.1 (2026-11-08)

### Added
- Quick MP3 at the top of Download: paste a link and the audio is downloaded as MP3 right away to the chosen folder, without Get info. The box is cleared so the next link can be pasted at once.

### Changed
- Downloads in the queue get the video title as soon as yt-dlp knows it, instead of the web address.

## 0.7.0 (2026-11-07)

### Added
- Installer for Windows. It installs for your user only, without administrator rights, with shortcuts on the desktop and in the Start menu. There is also a ZIP version that runs without installing.
- Notice when a new version of Snuttefanger is available, with Download and Not now. It can be turned off under Settings.
- Reminder when yt-dlp is more than 30 days old, with a button to update it.
- New app icon: film strip, cassette and scissors.
- Export and add to Join: the clips are exported and added to Join in order when they are done.
- Undo and redo in Cut, with buttons or Ctrl+Z and Ctrl+Y.
- Names for clips. A name becomes the file name.

### Changed
- The app starts much faster. The portable exe unpacked 110 MB every time it started, and is replaced by the installer and the ZIP version.

## 0.6.1 (2026-11-05)

### Changed
- Speed in Join is chosen for each file, so one file can play at 1x and the next at 1.25x. "Speed for all files" sets the same speed for every file at once.

## 0.6.0 (2026-11-05)

### Added
- Waveform in the Cut tab, with zoom (buttons or Ctrl + scroll wheel) and scrolling when zoomed in.
- Snap to silence: start and end move to the quietest point within half a second when set with the keys, the buttons or the handles.
- The clips for each file are remembered and restored the next time you open it, with a button to start over.
- Join effects: speed 0.5x to 2x without changing the pitch, remove silence at the start and end of each file, even out the volume (EBU R128), fade in, fade out and crossfade between files.
- Title, artist and cover art on joined files. Cover art is taken from the first file that has it (MP3, M4A and FLAC).
- Listen to the result in Join before exporting. The preview is made the same way as the export.
- Update FFmpeg button under Settings.

### Changed
- On Windows the app uses the shared FFmpeg build. It takes about 190 MB instead of 340 MB on disk and is about 90 MB to download. Choose Update FFmpeg under Settings to switch an existing installation.

## 0.5.0 (2026-11-05)

### Added
- New Join menu for audio. Add audio files, or video files whose first audio track is used, put them in order and join them into one file.
- Files with the same codec, sample rate and channels are joined without re-encoding. Otherwise the app explains why and re-encodes to the format you choose (MP3 by default).
- "Add to Join" button on finished audio clips and downloads in the queue.

## 0.4.0 (2026-11-05)

### Added
- Choose the audio format for each audio clip: Original (no re-encoding), MP3, M4A, Opus, FLAC or WAV. This also works when cutting audio files, for example FLAC to MP3.
- Re-encoded audio clips are cut exactly at the selected times. MP3 uses LAME V0, M4A uses AAC at 256 kbit/s and Opus uses 192 kbit/s.
- MP3, M4A and FLAC clips keep the cover art.

## 0.3.0 (2026-11-05)

### Added
- Choose Video and audio or Audio only for each clip in the Cut tab. Audio only copies the first audio track without re-encoding into a matching container, for example M4A for AAC and OPUS for Opus.
- English and Norwegian. Choose the language under Settings. The first time, the app follows the Windows language. Messages, job titles and clip file names follow the choice.
- The download page has a language switch.
- The settings page says "All tools are installed" when there is nothing to install.

### Changed
- The download choices (video and audio, or audio only) are visible before you get info.
- The documentation is in English.
- Clip files are named "(clip …)" and "(audio clip …)" in English, and "(klipp …)" and "(lydklipp …)" in Norwegian.

## 0.2.0 (2026-11-05)

### Added
- Choose 1 to 10 clips from the same file. Each clip is exported to its own file.
- Info button next to the version number, with help and version history.

### Changed
- App name and version are shown at the top left.
- FLAC clips are re-encoded as FLAC. This is mathematically lossless and gives the right length and a start at 0.

### Fixed
- Clips from files with cover art kept the timestamps of the original, so playback did not start at 0.

### Known limitation
- Clips from MKV files do not keep the cover art.

## 0.1.0 (2026-11-04)

### Added
- Download single videos with yt-dlp, with a choice of quality and format.
- Queue with pause, resume, cancel and retry.
- Lossless cut of one segment with FFmpeg.
- Open local files with the file picker or drag and drop.
- Preview, clip strip and keyboard shortcuts.
- Installation of yt-dlp, FFmpeg and Deno with checksum verification.
- Settings for folders, defaults and tool paths.
- Portable Windows build in GitHub Actions.
