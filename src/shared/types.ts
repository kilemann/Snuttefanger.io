import type { Language } from './i18n';

/** Undertekster fra YouTube og andre nettsteder ved nedlasting. */
export type YtSubs = 'off' | 'real' | 'auto';
export const YT_SUBS: YtSubs[] = ['off', 'real', 'auto'];

export type TvNaming = 'suffix' | 'same';
export const TV_NAMINGS: TvNaming[] = ['suffix', 'same'];

/** Lydsporet som legges først i TV-filer. original: samme rekkefølge som i originalen. */
export type AudioLang = 'original' | 'eng' | 'nor' | 'swe' | 'dan' | 'ger' | 'fre' | 'spa' | 'jpn';
export const AUDIO_LANGS: AudioLang[] = ['original', 'eng', 'nor', 'swe', 'dan', 'ger', 'fre', 'spa', 'jpn'];

/** Utseende. Mørk er standard. */
export type Skin = 'dark' | 'light' | 'aurora' | 'cassette' | 'rainbow';
export const SKINS: Skin[] = ['dark', 'light', 'aurora', 'cassette', 'rainbow'];

/** Kvalitet når video kodes om til H.264. */
export type TvQuality = 'fast' | 'better' | 'best';
export const TV_QUALITIES: TvQuality[] = ['fast', 'better', 'best'];

export type JobKind = 'download' | 'export' | 'join' | 'tv' | 'subs';

/** whisper.cpp-modeller for engelsk tale. */
export type WhisperModel = 'base.en' | 'small.en' | 'medium.en' | 'large-v3-turbo';

/** Filer og mapper til Konverter: hvor mange jobber som ble lagt i køen, og hvor mange filer i mappene som var gjort fra før. */
export interface ConvertResult { queued: number; skipped: number }

export interface SubtitleStatus {
  /** whisper-cli følger med appen. */
  available: boolean;
  models: { name: WhisperModel; bytes: number; downloaded: boolean }[];
}
export type JobStatus = 'queued' | 'running' | 'paused' | 'done' | 'failed' | 'canceled';

export interface JobProgress {
  percent: number | null;
  speedBps: number | null;
  etaSeconds: number | null;
  totalBytes: number | null;
}

export interface Job {
  id: string;
  kind: JobKind;
  title: string;
  status: JobStatus;
  progress: JobProgress;
  outputPath?: string;
  error?: string;
  note?: string;
  /** Jobben ble ferdig, men resultatet bør sjekkes. */
  warning?: string;
  /** Jobben ble avbrutt av at appen ble lukket, og venter på at brukeren fortsetter køen. */
  restored?: boolean;
  createdAt: number;
}

export type Quality = 'best' | 2160 | 1440 | 1080 | 720 | 480;
export type VideoContainer = 'mp4' | 'mkv';
export type AudioFormat = 'mp3' | 'flac' | 'wav' | 'aac' | 'opus' | 'm4a';

export interface DownloadRequest {
  url: string;
  title: string;
  mode: 'video' | 'audio';
  quality: Quality;
  container: VideoContainer;
  audioFormat: AudioFormat;
  destination: string;
  /** Spilleliste: undermappe med listens navn. */
  subfolder?: string;
  /** Spilleliste: plass i listen. Filen får nummeret foran, for eksempel «01 - ». */
  playlistIndex?: number;
  playlistCount?: number;
  /** Undertekster for denne nedlastingen. Mangler den, gjelder innstillingen. */
  ytSubs?: YtSubs;
}

export interface PlaylistEntry {
  url: string;
  title: string;
  durationSeconds: number | null;
  /** Private og slettede videoer kan ikke lastes ned, og er ikke valgt fra start. */
  unavailable: boolean;
}

export interface PlaylistInfo {
  title: string;
  uploader: string | null;
  entries: PlaylistEntry[];
}

export interface UrlInfo {
  title: string;
  uploader: string | null;
  durationSeconds: number | null;
  thumbnail: string | null;
  heights: number[];
  /** Lenken peker på en video som også hører til en spilleliste. */
  inPlaylist?: boolean;
  /** Lenken er en spilleliste. */
  playlist?: PlaylistInfo;
}

export interface MediaStream {
  index: number;
  type: 'video' | 'audio' | 'subtitle' | 'other';
  attachedPic: boolean;
  codec: string;
  width?: number;
  height?: number;
  frameRate?: number;
  channels?: number;
  sampleRate?: number;
  bits?: number;
  /** Pikselformat for video, for eksempel yuv420p. */
  pixFmt?: string;
  /** Linjefletting for video: progressive, tt, bb, tb eller bt. */
  fieldOrder?: string;
  durationSeconds?: number;
  /** Språkkode fra filen, for eksempel eng. Mangler når den ikke er oppgitt. */
  language?: string;
  /** Lydspor med kommentarer. */
  commentary?: boolean;
}

export interface MediaInfo {
  path: string;
  fileName: string;
  sizeBytes: number;
  durationSeconds: number;
  startSeconds: number;
  formatName: string;
  bitrate: number | null;
  streams: MediaStream[];
}

export interface OpenedMedia extends MediaInfo {
  src: string;
}

/** av: video and audio as in the original. tv: TV-friendly MP4 (H.264 and AAC). audio: only the first audio track. */
export type CutMode = 'av' | 'tv' | 'audio';
export const CUT_MODES: CutMode[] = ['av', 'tv', 'audio'];

/** original: lyden kopieres uendret. De andre kodes om, med mindre lyden allerede har det formatet. */
export type AudioTarget = 'original' | 'mp3' | 'm4a' | 'opus' | 'flac' | 'wav';
export const AUDIO_TARGETS: AudioTarget[] = ['original', 'mp3', 'm4a', 'opus', 'flac', 'wav'];

export interface CutRequest {
  input: string;
  startSeconds: number;
  endSeconds: number;
  mode: CutMode;
  audioFormat?: AudioTarget;
  /** Valgfritt navn som blir filnavnet. */
  name?: string;
}

export interface JoinEffects {
  /** Avspillingshastighet per fil, uten endret tonehøyde, 0.5–2. Mangler en verdi, brukes 1. */
  speeds: number[];
  /** Fjerner stillhet i starten og slutten av hver fil. */
  trimSilence: boolean;
  /** Utjevner lydnivået (EBU R128). */
  normalize: boolean;
  fadeIn: number;
  fadeOut: number;
  /** Krysstoning mellom filene i sekunder. 0 betyr rett skjøt. */
  crossfade: number;
  title: string;
  artist: string;
  cover: boolean;
}

export const NO_EFFECTS: JoinEffects = { speeds: [], trimSilence: false, normalize: false, fadeIn: 0, fadeOut: 0, crossfade: 0, title: '', artist: '', cover: true };

export interface JoinRequest {
  inputs: string[];
  format: AudioTarget;
  effects?: JoinEffects;
}

export interface Waveform { peaksPerSecond: number; peaks: Uint8Array; maxPeak: number }

export interface ClipProject {
  count: number;
  active: number;
  clips: { start: number; end: number; mode: CutMode; fmt: AudioTarget; name?: string }[];
}

export interface PreviewResult { src: string; durationSeconds: number; path: string }

export interface CutBatch {
  input: string;
  clips: { startSeconds: number; endSeconds: number; mode: CutMode; audioFormat: AudioTarget; name?: string }[];
}

export interface Settings {
  downloadDir: string;
  exportDir: string;
  quality: Quality;
  container: VideoContainer;
  audioFormat: AudioFormat;
  maxDownloads: number;
  embedThumbnail: boolean;
  ytDlpPath: string;
  ffmpegPath: string;
  ffprobePath: string;
  denoPath: string;
  language: Language;
  checkUpdates: boolean;
  /** Versjonen brukeren har sagt Ikke nå til. */
  dismissedVersion: string;
  /** Mappe for Hurtig MP3. */
  quickMp3Dir: string;
  /** Mappe for Last ned til Klipp. */
  cutDownloadDir: string;
  /** Last ned til Klipp: lyd som MP3, eller video i valgt filformat. */
  cutDownloadMode: 'audio' | 'video';
  /** Fjern sponsorbiter fra YouTube-videoer med SponsorBlock. */
  removeSponsors: boolean;
  /** Modell for undertekster. */
  whisperModel: WhisperModel;
  /** Bruk skjermkortet (Vulkan) når det finnes. */
  subsGpu: boolean;
  /** Legg undertekstene inni videofilen i tillegg til .srt-filen. */
  subsEmbed: boolean;
  /** Stillhetsfilter (VAD) for undertekster. */
  subsVad: boolean;
  /** Kvalitet for TV-vennlig MP4 når videoen kodes om. */
  tvQuality: TvQuality;
  /** Utseende (skin). */
  skin: Skin;
  /** Windows-varsel når køen er ferdig og vinduet ikke er i fokus. */
  notifyDone: boolean;
  /** Oppdater yt-dlp ved oppstart når den er eldre enn en uke. */
  autoUpdateYtDlp: boolean;
  /** Undertekster fra nettstedet ved videonedlasting: av, ekte (engelsk og norsk), eller engelsk også automatiske. */
  ytSubs: YtSubs;
  /** Jevnt lydnivå (EBU R128) når filer gjøres TV-vennlige under Konverter. */
  tvNormalize: boolean;
  /** Mappe for TV-filer. Tom betyr samme mappe som originalen. */
  tvDir: string;
  /** Navn på TV-filer: « (TV)» bak navnet, eller samme navn som originalen. */
  tvNaming: TvNaming;
  /** Språket som legges først når en TV-fil får flere lydspor. */
  tvAudioLang: AudioLang;
  /** Mappe for skjøtede filer. Tom betyr samme mappe som første fil. */
  joinDir: string;
}

export interface UpdateInfo { latest: string; newer: boolean }

export type ToolName = 'ytDlp' | 'ffmpeg' | 'ffprobe' | 'deno';

export interface ToolStatus {
  name: ToolName;
  path: string | null;
  version: string | null;
  source: 'custom' | 'managed' | 'system' | 'missing';
}

export interface InstallState {
  active: boolean;
  message: string;
  percent: number | null;
  error: string | null;
}

export interface SnuttApi {
  version: string;
  getSettings(): Promise<Settings>;
  saveSettings(patch: Partial<Settings>): Promise<Settings>;
  pickFolder(current?: string): Promise<string | null>;
  pickToolFile(): Promise<string | null>;
  getTools(): Promise<ToolStatus[]>;
  installTools(): Promise<ToolStatus[]>;
  updateYtDlp(): Promise<ToolStatus[]>;
  updateFfmpeg(): Promise<ToolStatus[]>;
  previewJoin(request: JoinRequest): Promise<PreviewResult | null>;
  stopPreview(): Promise<void>;
  getWaveform(path: string): Promise<Waveform>;
  loadProject(path: string): Promise<ClipProject | null>;
  saveProject(path: string, project: ClipProject): Promise<void>;
  forgetProject(path: string): Promise<void>;
  onPreview(listener: (percent: number) => void): () => void;
  checkUpdate(): Promise<UpdateInfo | null>;
  openDownloadPage(): Promise<void>;
  /** Med playlist hentes hele spillelisten også når lenken peker på én video i den. */
  fetchUrlInfo(url: string, playlist?: boolean): Promise<UrlInfo>;
  /** Gir id-en til jobben i køen. */
  startDownload(request: DownloadRequest): Promise<string>;
  pickMedia(): Promise<string | null>;
  pickMediaMany(): Promise<string[]>;
  probeMedia(path: string): Promise<MediaInfo>;
  startJoin(request: JoinRequest): Promise<void>;
  openMedia(path: string): Promise<OpenedMedia>;
  pathForFile(file: File): string;
  /** Gir id-ene til jobbene, i samme rekkefølge som klippene. */
  startCuts(batch: CutBatch): Promise<string[]>;
  /** Gjør filene TV-vennlige. Nye filer lagres ved siden av, med «(TV)» i navnet. */
  startTv(paths: string[]): Promise<ConvertResult>;
  /** Lager engelske undertekster fra talen. */
  startSubtitles(paths: string[]): Promise<ConvertResult>;
  getSubtitleStatus(): Promise<SubtitleStatus>;
  deleteModel(name: WhisperModel): Promise<SubtitleStatus>;
  /** Slå av PC-en når køen er ferdig (bare Windows). Gir om det ble slått på. */
  armShutdown(on: boolean): Promise<boolean>;
  isShutdownArmed(): Promise<boolean>;
  cancelShutdown(): Promise<void>;
  onShutdown(listener: (state: { pending: boolean; seconds: number }) => void): () => void;
  onShutdownArmed(listener: (on: boolean) => void): () => void;
  /** Verktøyene er endret i bakgrunnen, for eksempel når yt-dlp er oppdatert. */
  onToolsChanged(listener: () => void): () => void;
  getJobs(): Promise<Job[]>;
  pauseJob(id: string): Promise<void>;
  resumeJob(id: string): Promise<void>;
  cancelJob(id: string): Promise<void>;
  retryJob(id: string): Promise<void>;
  removeJob(id: string): Promise<void>;
  /** Fjerner ferdige og avbrutte jobber fra listen. Filene røres ikke. */
  clearFinishedJobs(): Promise<void>;
  retryFailedJobs(): Promise<void>;
  resumeAllJobs(): Promise<void>;
  cancelAllJobs(): Promise<void>;
  showInFolder(path: string): Promise<void>;
  onJobs(listener: (jobs: Job[]) => void): () => void;
  onInstall(listener: (state: InstallState) => void): () => void;
}
