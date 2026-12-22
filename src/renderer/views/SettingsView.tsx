import { useEffect, useState } from 'react';
import { LANGUAGES, type Language, type TextKey } from '../../shared/i18n';
import type { AudioFormat, InstallState, Quality, Settings, SubtitleStatus, ToolName, ToolStatus, TvQuality, VideoContainer, WhisperModel } from '../../shared/types';
import { AUDIO_LANGS, SKINS, TV_NAMINGS, TV_QUALITIES, YT_SUBS, type AudioLang, type Skin, type TvNaming, type YtSubs } from '../../shared/types';
import { cleanError } from '../main';
import { FolderRow } from './FolderRow';
import { t, tm } from '../i18n';

const api = window.snutt;
const TOOL_LABEL: Record<ToolName, string> = { ytDlp: 'yt-dlp', ffmpeg: 'FFmpeg', ffprobe: 'ffprobe', deno: 'Deno' };
const SOURCE: Record<ToolStatus['source'], TextKey> = { custom: 'set.custom', managed: 'set.managed', system: 'set.system', missing: 'set.srcMissing' };
const TOOL_KEY: Record<ToolName, keyof Settings> = { ytDlp: 'ytDlpPath', ffmpeg: 'ffmpegPath', ffprobe: 'ffprobePath', deno: 'denoPath' };

export function SettingsView({ settings, onChange, onToolsChanged }: { settings: Settings; onChange(s: Settings): void; onToolsChanged(): void }) {
  const [tools, setTools] = useState<ToolStatus[]>([]);
  const [install, setInstall] = useState<InstallState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [subs, setSubs] = useState<SubtitleStatus | null>(null);
  useEffect(() => { void api.getTools().then(setTools); void api.getSubtitleStatus().then(setSubs); return api.onInstall(setInstall); }, []);
  const deleteModel = async (name: WhisperModel) => {
    setError(null);
    try { setSubs(await api.deleteModel(name)); } catch (e) { setError(cleanError(e)); }
  };

  const save = async (patch: Partial<Settings>) => onChange(await api.saveSettings(patch));
  const runInstall = async (action: () => Promise<ToolStatus[]>) => {
    setBusy(true); setError(null);
    try { setTools(await action()); onToolsChanged(); }
    catch (e) { setError(cleanError(e)); }
    finally { setBusy(false); }
  };
  const chooseTool = async (name: ToolName) => {
    const p = await api.pickToolFile();
    if (p) { await save({ [TOOL_KEY[name]]: p }); setTools(await api.getTools()); onToolsChanged(); }
  };
  const resetTool = async (name: ToolName) => {
    await save({ [TOOL_KEY[name]]: '' }); setTools(await api.getTools()); onToolsChanged();
  };
  const missing = tools.some((tool) => tool.source === 'missing');
  const allWorking = tools.length > 0 && tools.every((tool) => tool.version);

  return (
    <div className="narrow">
      <h1>{t('set.title')}</h1>
      <div className="section" style={{ borderTop: 0, paddingTop: 0 }}>
        <label className="field" style={{ maxWidth: 220 }}>{t('set.language')}
          <select aria-label={t('set.language')} value={settings.language} onChange={(e) => save({ language: e.target.value as Language })}>
            {LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </label>
      </div>

      <div className="section">
        <h2>{t('set.skin')}</h2>
        <div className="skins" role="radiogroup" aria-label={t('set.skin')}>
          {SKINS.map((s) => (
            <label key={s} className="skin-pick">
              <input type="radio" name="skin" value={s} checked={settings.skin === s} onChange={() => save({ skin: s as Skin })} />
              <span className={`skin-swatch sw-${s}`} aria-hidden="true" />
              <span>{t(`skin.${s}` as TextKey)}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="section">
        <h2>{t('set.updates')}</h2>
        <label className="row small">
          <input type="checkbox" checked={settings.checkUpdates} onChange={(e) => save({ checkUpdates: e.target.checked })} />
          {t('set.checkUpdates')}
        </label>
        <label className="row small" style={{ marginTop: 8 }}>
          <input type="checkbox" checked={settings.autoUpdateYtDlp} onChange={(e) => save({ autoUpdateYtDlp: e.target.checked })} />
          {t('set.autoYtDlp')}
        </label>
        <label className="row small" style={{ marginTop: 8 }}>
          <input type="checkbox" checked={settings.notifyDone} onChange={(e) => save({ notifyDone: e.target.checked })} />
          {t('set.notifyDone')}
        </label>
      </div>

      <div className="section">
        <h2>{t('set.tools')}</h2>
        <p className="muted small">{t('set.toolsNote')}</p>
        {tools.map((tool) => (
          <div className="tool" key={tool.name}>
            <div>{TOOL_LABEL[tool.name]}</div>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <div className="grow small">
                <span className={tool.version ? '' : 'error'}>{tool.version ?? (tool.source === 'missing' ? t('set.missing') : t('set.notWorking'))}</span>
                <span className="muted">, {t(SOURCE[tool.source])}</span><br />
                {tool.path && <code>{tool.path}</code>}
              </div>
              <button className="btn" onClick={() => chooseTool(tool.name)}>{t('set.chooseFile')}</button>
              {tool.source === 'custom' && <button className="btn" onClick={() => resetTool(tool.name)}>{t('set.useDefault')}</button>}
            </div>
          </div>
        ))}
        <div className="row" style={{ marginTop: 12 }}>
          <button className={`btn ${missing ? 'primary' : ''}`} disabled={busy || !missing} onClick={() => runInstall(api.installTools)}>{t('set.install')}</button>
          <button className="btn" disabled={busy} onClick={() => runInstall(api.updateYtDlp)}>{t('set.update')}</button>
          <button className="btn" disabled={busy} onClick={() => runInstall(api.updateFfmpeg)}>{t('set.updateFfmpeg')}</button>
        </div>
        {!busy && !missing && allWorking && <p className="ok small" style={{ marginTop: 8 }}>{t('set.allInstalled')}</p>}
        {busy && install && (
          <div style={{ marginTop: 10 }}>
            <div className={`meter ${install.percent == null ? 'unknown' : ''}`}><div style={install.percent != null ? { width: `${install.percent}%` } : undefined} /></div>
            <div className="muted small num">{tm(install.message)}{install.percent != null ? `, ${Math.floor(install.percent)} %` : ''}</div>
          </div>
        )}
        {error && <p className="error small" role="alert" style={{ marginTop: 8 }}>{error}</p>}
      </div>

      <div className="section">
        <h2>{t('set.folders')}</h2>
        <FolderRow label={t('set.quickDir')} value={settings.quickMp3Dir} onChange={(d) => save({ quickMp3Dir: d })} />
        <FolderRow label={t('set.cutDownloadDir')} value={settings.cutDownloadDir} onChange={(d) => save({ cutDownloadDir: d })} />
        <FolderRow label={t('set.downloads')} value={settings.downloadDir} onChange={(d) => save({ downloadDir: d })} />
        <FolderRow label={t('set.clips')} value={settings.exportDir} emptyText={t('set.sameFolder')} resetText={t('set.useOriginal')} onChange={(d) => save({ exportDir: d })} />
        <FolderRow label={t('set.joinDir')} value={settings.joinDir} emptyText={t('set.sameAsFirst')} resetText={t('set.useFirst')} onChange={(d) => save({ joinDir: d })} />
        <FolderRow label={t('set.tvDir')} value={settings.tvDir} emptyText={t('set.sameFolder')} resetText={t('set.useOriginal')} onChange={(d) => save({ tvDir: d })} />
        <label className="field" style={{ maxWidth: 360, marginTop: 10 }}>{t('set.tvNaming')}
          <select aria-label={t('set.tvNaming')} value={settings.tvNaming} onChange={(e) => save({ tvNaming: e.target.value as TvNaming })}>
            {TV_NAMINGS.map((n) => <option key={n} value={n}>{t(`tvname.${n}` as TextKey)}</option>)}
          </select>
        </label>
        <p className="muted small" style={{ marginTop: 4 }}>{t('set.tvNamingNote')}</p>
      </div>

      <div className="section">
        <h2>{t('set.subs')}</h2>
        {subs && !subs.available && <p className="error small">{t('set.subsMissing')}</p>}
        <label className="field" style={{ maxWidth: 420 }}>{t('set.subsModel')}
          <select aria-label={t('set.subsModel')} value={settings.whisperModel} onChange={(e) => save({ whisperModel: e.target.value as WhisperModel })}>
            {(subs?.models ?? []).map((m) => <option key={m.name} value={m.name}>{t(`model.${m.name}` as TextKey)}{m.downloaded ? `, ${t('set.modelReady')}` : ''}</option>)}
          </select>
        </label>
        <p className="muted small" style={{ marginTop: 6 }}>{t('set.subsNote')}</p>
        {subs?.models.filter((m) => m.downloaded).map((m) => (
          <div key={m.name} className="row small" style={{ marginTop: 4 }}>
            <span className="grow">{t(`model.${m.name}` as TextKey)}, {t('set.modelReady')}</span>
            <button className="btn" onClick={() => deleteModel(m.name)}>{t('set.modelDelete')}</button>
          </div>
        ))}
        <label className="row small" style={{ marginTop: 10 }}>
          <input type="checkbox" checked={settings.subsGpu} onChange={(e) => save({ subsGpu: e.target.checked })} />
          {t('set.subsGpu')}
        </label>
        <label className="row small" style={{ marginTop: 8 }}>
          <input type="checkbox" checked={settings.subsEmbed} onChange={(e) => save({ subsEmbed: e.target.checked })} />
          {t('set.subsEmbed')}
        </label>
        <label className="row small" style={{ marginTop: 8 }}>
          <input type="checkbox" checked={settings.subsVad} onChange={(e) => save({ subsVad: e.target.checked })} />
          {t('set.subsVad')}
        </label>
        <p className="muted small" style={{ marginTop: 4 }}>{t('set.subsVadNote')}</p>
      </div>

      <div className="section">
        <h2>{t('set.defaults')}</h2>
        <div className="row end">
          <label className="field">{t('set.quality')}
            <select value={String(settings.quality)} onChange={(e) => save({ quality: (e.target.value === 'best' ? 'best' : Number(e.target.value)) as Quality })}>
              <option value="best">{t('dl.best')}</option>
              {[2160, 1440, 1080, 720, 480].map((q) => <option key={q} value={q}>{t('dl.upTo', { q: String(q) })}</option>)}
            </select>
          </label>
          <label className="field">{t('set.videoFormat')}
            <select value={settings.container} onChange={(e) => save({ container: e.target.value as VideoContainer })}>
              <option value="mp4">{t('dl.mp4')}</option><option value="mkv">MKV</option>
            </select>
          </label>
          <label className="field">{t('set.audioFormat')}
            <select value={settings.audioFormat} onChange={(e) => save({ audioFormat: e.target.value as AudioFormat })}>
              {['mp3', 'm4a', 'opus', 'aac', 'flac', 'wav'].map((a) => <option key={a} value={a}>{a.toUpperCase()}</option>)}
            </select>
          </label>
          <label className="field">{t('set.tvQuality')}
            <select aria-label={t('set.tvQuality')} value={settings.tvQuality} onChange={(e) => save({ tvQuality: e.target.value as TvQuality })}>
              {TV_QUALITIES.map((q) => <option key={q} value={q}>{t(`tvq.${q}` as TextKey)}</option>)}
            </select>
          </label>
          <label className="field">{t('set.simultaneous')}
            <select aria-label={t('set.simultaneous')} value={settings.maxDownloads} onChange={(e) => save({ maxDownloads: Number(e.target.value) })}>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        </div>
        <p className="muted small" style={{ marginTop: 6 }}>{t('set.tvQualityNote')}</p>
        <label className="field" style={{ maxWidth: 360, marginTop: 12 }}>{t('set.tvAudioLang')}
          <select aria-label={t('set.tvAudioLang')} value={settings.tvAudioLang} onChange={(e) => save({ tvAudioLang: e.target.value as AudioLang })}>
            {AUDIO_LANGS.map((l) => <option key={l} value={l}>{t(`alang.${l}` as TextKey)}</option>)}
          </select>
        </label>
        <p className="muted small" style={{ marginTop: 4 }}>{t('set.tvAudioLangNote')}</p>
        <label className="row small" style={{ marginTop: 12 }}>
          <input type="checkbox" checked={settings.embedThumbnail} onChange={(e) => save({ embedThumbnail: e.target.checked })} />
          {t('set.thumbnail')}
        </label>
        <label className="row small" style={{ marginTop: 8 }}>
          <input type="checkbox" checked={settings.removeSponsors} onChange={(e) => save({ removeSponsors: e.target.checked })} />
          {t('set.sponsors')}
        </label>
        <p className="muted small" style={{ marginTop: 4 }}>{t('set.sponsorsNote')}</p>
        <label className="field" style={{ maxWidth: 360, marginTop: 12 }}>{t('set.ytSubs')}
          <select aria-label={t('set.ytSubs')} value={settings.ytSubs} onChange={(e) => save({ ytSubs: e.target.value as YtSubs })}>
            {YT_SUBS.map((v) => <option key={v} value={v}>{t(`ytsubs.${v}` as TextKey)}</option>)}
          </select>
        </label>
        <p className="muted small" style={{ marginTop: 4 }}>{t('set.ytSubsNote')}</p>
        <label className="row small" style={{ marginTop: 12 }}>
          <input type="checkbox" checked={settings.tvNormalize} onChange={(e) => save({ tvNormalize: e.target.checked })} />
          {t('set.tvNormalize')}
        </label>
        <p className="muted small" style={{ marginTop: 4 }}>{t('set.tvNormalizeNote')}</p>
      </div>
    </div>
  );
}
