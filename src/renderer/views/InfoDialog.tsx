import { useEffect, useRef } from 'react';
import type { Language } from '../../shared/i18n';
import { getLanguage, t } from '../i18n';

interface Content { title: string; intro: (v: string) => string; sections: [string, string[]][]; versionsTitle: string; versions: [string, string][] }

const CONTENT: Record<Language, Content> = {
  en: {
    title: 'About Snuttefanger',
    intro: (v) => `Version ${v}. Snuttefanger downloads video and audio, and cuts files without losing quality.`,
    sections: [
      ['Downloading', [
        'Quick MP3: paste a link in the top box, and the audio is downloaded as MP3 right away.',
        'Download to Cut: paste a link, choose MP3 or video and select Download and cut. Cut opens with the file when it is done.',
        'Each part has its own folder. All folders are also under Settings.',
        'Paste an address under Download and select Get info.',
        'Choose Video and audio or Audio only, then quality, format and folder, and select Download.',
        'MP4 is TV-friendly: H.264 video and AAC audio are chosen first. From YouTube this is usually at most 1080p. If the site has neither, the file is re-encoded after the download. Choose MKV for the highest quality.',
        'Paste a playlist under Custom download and select Get info, then choose which videos you want. They are saved in a subfolder named after the playlist, numbered as in the list. Is the link a video in a playlist, select Show the playlist.',
        'Sponsor segments are cut out of YouTube videos (SponsorBlock). Turn it off under Settings.',
        'Subtitles from the website are saved as SRT next to the video, when the video has them. Choose for each download in the list next to the format. The default is set under Settings.',
        'Follow the download under Queue. There you can pause, resume or cancel. The queue is remembered if you close the app.',
      ]],
      ['Cutting', [
        'Open a file under Cut, drop a file on the window, or select Open in cutter under Queue.',
        'Choose the number of clips, from 1 to 10. Each clip becomes its own file.',
        'Choose Video and audio or Audio only for each clip. Audio only uses the first audio track and is saved as MP3 unless you choose another format.',
        'TV-friendly MP4 saves a video clip as H.264 and AAC, which plays on almost all TVs. What is not already in that format is re-encoded, which takes longer.',
        'Loop plays the selected clip over and over, so it is easier to adjust start and end.',
        'For audio clips, choose the audio format. Original keeps the audio unchanged. MP3, M4A and Opus play almost everywhere, but cost a little quality.',
        'Select the clip you are working on, and set start and end with the buttons, the keys or the strip.',
        'The waveform shows where there is sound. Zoom with the + and − buttons or Ctrl + scroll wheel. Snap to silence moves start and end to the quietest point nearby.',
        'The clips are remembered for each file until you choose Start over.',
        'Give a clip a name to use it as the file name. Undo and redo with the buttons or Ctrl+Z and Ctrl+Y.',
        'Export and add to Join exports the clips and puts them in Join in order.',
        'The original file is never changed. Clips are saved next to it, or in the folder chosen under Settings.',
      ]],
      ['Convert', [
        'Make files TV-friendly converts one or more videos at once. New files are saved next to them with (TV) in the name, or in the TV folder and with the name you choose under Settings. Old formats such as WMV, MPG, VOB, MTS and 3GP work too, and interlaced video is deinterlaced.',
        'Choose folder adds all files in a folder and its subfolders. Files that are done already are skipped, so you can run the same folder again later.',
        'Subtitles follow the TV file: text tracks inside the file are kept, and Film.srt is copied to Film (TV).srt. The queue tells what was re-encoded.',
        'Even out the volume under Settings gives all TV files the same volume.',
        'When video is re-encoded, the quality is chosen under Settings: Fast, Better (default) or Best. Better and Best give a sharper picture, but take longer.',
        'Under Convert, select Choose files under Make English subtitles, or drop files on the card, and choose one or more videos or audio files. The speech is turned into text on this PC.',
        'The subtitles are saved as an SRT file with the same name as the video, so TVs and players find them. They are also added inside MP4 and MKV files, which can be turned off under Settings.',
        'Choose the model under Settings. Small is a good start. Larger models make fewer mistakes, but are slower. The model is downloaded the first time.',
        'The graphics card is used when there is one. The text is not perfect, especially with music, noise or several people talking at once.',
      ]],
      ['Joining audio', [
        'Add files under Join, or select Add to Join on finished audio clips in the queue.',
        'Put the files in order with the arrows, choose the audio format and select Join.',
        'Files with the same format are joined without re-encoding. Otherwise they are re-encoded to the format you choose.',
        'Choose the speed for each file next to it in the list, or for all files at once under Effects.',
        'Effects: speed, remove silence, even out the volume, fade and crossfade. Effects always need re-encoding.',
        'Select Listen to the result to hear the result before you export it.',
      ]],
      ['Good to know', [
        'Lossless cutting of video has to start on a keyframe, so a clip can be slightly longer than selected. The queue tells you when this happens.',
        'Clips from MKV files do not keep the cover art.',
        'FLAC and WAV from websites do not sound better than the source.',
        'The app gets yt-dlp, FFmpeg and Deno itself under Settings. yt-dlp updates itself when it is more than a week old. Update it there if downloads stop working.',
        'You get a Windows notification when the queue is done. Under Queue you can choose to shut down the PC when everything is done.',
        'You can switch between English and Norwegian under Settings, and choose one of five skins under Appearance.',
        'Only download content you have the right to use.',
      ]],
      ['Keyboard shortcuts in the cutter', [
        'Space: play or pause.',
        'I and O: set start and end of the selected clip.',
        'Left and right arrow: one second. With Shift: ten seconds.',
        'L: loop on or off.',
      ]],
    ],
    versionsTitle: 'Versions',
    versions: [
      ['v0.22.0', 'The queue is remembered when the app closes, with buttons to resume, retry, clear or cancel everything. Damaged files are explained, and TV files keep all audio tracks.'],
      ['v0.21.0', 'Choose the folder for TV files under Settings, and whether they get (TV) after the name or the same name as the original.'],
      ['v0.20.0', 'Choose subtitles for each video download, in Download to Cut and Custom download.'],
      ['v0.19.0', 'Notification when the queue is done, and shut down the PC afterwards. Subtitles from YouTube when downloading. Even volume in TV files. yt-dlp updates itself.'],
      ['v0.18.0', 'Five skins under Settings: Dark, Light, Northern lights, Cassette and Rainbow.'],
      ['v0.17.0', 'Subtitles follow TV-friendly files. The queue tells what was re-encoded. Parts without speech are skipped when making subtitles (VAD).'],
      ['v0.16.0', 'Choose a folder in Convert, or drop one on a card. All files in the folder and its subfolders are added, and files that are done already are skipped.'],
      ['v0.15.0', 'Choice of quality for TV-friendly MP4 under Settings: Fast, Better (new default) or Best.'],
      ['v0.14.0', 'New Convert tab with Make files TV-friendly and Make English subtitles, moved out of Cut. Files can also be dropped on the cards.'],
      ['v0.13.0', 'English subtitles from speech with whisper.cpp, on this PC. The graphics card is used through Vulkan when there is one. SRT next to the file, and inside MP4 and MKV.'],
      ['v0.12.1', 'Old video formats (WMV, MPG, VOB, MTS, 3GP and more) can be chosen directly. Interlaced video is deinterlaced when it is made TV-friendly.'],
      ['v0.12.0', 'Playlists in Custom download. Make several files TV-friendly at once. SponsorBlock removes sponsor segments from YouTube videos. Loop in Cut.'],
      ['v0.11.0', 'MP4 is TV-friendly: H.264 and AAC are chosen first, and other formats are re-encoded. New TV-friendly MP4 choice for clips.'],
      ['v0.10.0', 'Folders are chosen under Settings only. Clearer download parts, with Custom download as the new name. Clearer clip lines and numbers. MP3 is chosen first for audio clips.'],
      ['v0.9.0', 'Download has three parts: Quick MP3, Download to Cut and normal download, each with its own folder. Join has its own folder.'],
      ['v0.8.0', 'Quick download as MP3 or video, with Open in Cut when the download is done.'],
      ['v0.7.1', 'Quick MP3: paste a link and the audio is downloaded as MP3 right away.'],
      ['v0.7.0', 'Installer and faster start, update notice, new icon, clip names, undo and redo, and Export and add to Join.'],
      ['v0.6.1', 'Speed in Join is chosen for each file.'],
      ['v0.6.0', 'Waveform with zoom and snap to silence. Clips are remembered. Join effects, title and artist, and listening before export. Smaller FFmpeg.'],
      ['v0.5.0', 'New Join menu: join audio files into one, without re-encoding when the formats match.'],
      ['v0.4.0', 'Choose the audio format for each audio clip: Original, MP3, M4A, Opus, FLAC or WAV.'],
      ['v0.3.0', 'Choose Video and audio or Audio only for each clip. Download choices are visible right away. English and Norwegian.'],
      ['v0.2.0', 'Choose 1 to 10 clips from the same file. Clips start at 0 even when the file has cover art. Info button.'],
      ['v0.1.0', 'First version: download, queue and lossless cutting.'],
    ],
  },
  nb: {
    title: 'Om Snuttefanger',
    intro: (v) => `Versjon ${v}. Snuttefanger laster ned video og lyd, og klipper filer uten kvalitetstap.`,
    sections: [
      ['Slik laster du ned', [
        'Hurtig MP3: lim inn en lenke i den øverste boksen, så lastes lyden ned som MP3 med en gang.',
        'Last ned til Klipp: lim inn en lenke, velg MP3 eller video og velg Last ned og klipp. Klipp åpnes med filen når den er ferdig.',
        'Hver del har sin egen mappe. Alle mappene finnes også under Innstillinger.',
        'Lim inn en adresse under Last ned, og velg Hent info.',
        'Velg Video og lyd eller Bare lyd, deretter kvalitet, format og mappe, og velg Last ned.',
        'MP4 er TV-vennlig: H.264-video og AAC-lyd velges først. Fra YouTube er det som regel maks 1080p. Har nettstedet ikke det, kodes filen om etter nedlastingen. Velg MKV for høyest kvalitet.',
        'Lim inn en spilleliste under Tilpasset nedlasting og velg Hent info, og velg så hvilke videoer du vil ha. De lagres i en undermappe med listens navn, nummerert som i listen. Er lenken en video i en spilleliste, velger du Vis spillelisten.',
        'Sponsorbiter klippes bort fra YouTube-videoer (SponsorBlock). Slå det av under Innstillinger.',
        'Undertekster fra nettstedet lagres som SRT ved siden av videoen, når videoen har dem. Velg for hver nedlasting i listen ved siden av formatet. Standardvalget settes under Innstillinger.',
        'Følg nedlastingen under Kø. Der kan du pause, fortsette eller avbryte. Køen huskes hvis du lukker appen.',
      ]],
      ['Slik klipper du', [
        'Åpne en fil under Klipp, slipp en fil i vinduet, eller velg Åpne i klipperen under Kø.',
        'Velg antall klipp, fra 1 til 10. Hvert klipp blir en egen fil.',
        'Velg Video og lyd eller Bare lyd for hvert klipp. Bare lyd bruker første lydspor og lagres som MP3, med mindre du velger et annet format.',
        'TV-vennlig MP4 lagrer et videoklipp som H.264 og AAC, som spilles på nesten alle TV-er. Det som ikke allerede har det formatet, kodes om. Det tar lengre tid.',
        'Løkke spiller valgt klipp om og om igjen, så det er lettere å justere start og slutt.',
        'For lydklipp velger du lydformat. Original beholder lyden uendret. MP3, M4A og Opus spilles nesten overalt, men koster litt kvalitet.',
        'Merk hvilket klipp du jobber med, og sett start og slutt med knappene, tastene eller stripen.',
        'Bølgeformen viser hvor det er lyd. Zoom med knappene + og − eller Ctrl + musehjul. Fest til stillhet flytter start og slutt til det stilleste punktet i nærheten.',
        'Klippene huskes for hver fil til du velger Start på nytt.',
        'Gi et klipp et navn for å bruke det som filnavn. Angre og gjør om med knappene eller Ctrl+Z og Ctrl+Y.',
        'Eksporter og legg i Skjøt eksporterer klippene og legger dem i Skjøt i riktig rekkefølge.',
        'Originalfilen endres aldri. Klippene lagres ved siden av den, eller i mappen du har valgt under Innstillinger.',
      ]],
      ['Konverter', [
        'Gjør filer TV-vennlige gjør om én eller flere videoer samtidig. Nye filer lagres ved siden av, med (TV) i navnet, eller i TV-mappen og med navnet du velger under Innstillinger. Gamle formater som WMV, MPG, VOB, MTS og 3GP virker også, og linjeflettet video får fjernet linjeflettingen.',
        'Velg mappe legger til alle filene i en mappe og undermappene. Filer som er gjort fra før, hoppes over, så du kan kjøre samme mappe igjen senere.',
        'Undertekster følger med TV-filen: tekstspor inni filen beholdes, og Film.srt kopieres til Film (TV).srt. Køen forteller hva som ble kodet om.',
        'Jevn ut lydnivået under Innstillinger gir alle TV-filer samme lydnivå.',
        'Når video kodes om, velges kvaliteten under Innstillinger: Rask, Bedre (standard) eller Best. Bedre og Best gir skarpere bilde, men tar lengre tid.',
        'Under Konverter velger du Velg filer under Lag engelske undertekster, eller slipper filer på kortet, og velger én eller flere videoer eller lydfiler. Talen gjøres om til tekst på denne PC-en.',
        'Undertekstene lagres som en SRT-fil med samme navn som videoen, så TV-er og spillere finner dem. De legges også inni MP4- og MKV-filer, som kan slås av under Innstillinger.',
        'Velg modell under Innstillinger. Small er et godt utgangspunkt. Større modeller gjør færre feil, men er tregere. Modellen lastes ned første gang.',
        'Skjermkortet brukes når det finnes. Teksten blir ikke feilfri, særlig med musikk, støy eller flere som snakker samtidig.',
      ]],
      ['Slik skjøter du lyd', [
        'Legg til filer under Skjøt, eller velg Legg til i Skjøt på ferdige lydklipp i køen.',
        'Sett filene i rekkefølge med pilene, velg lydformat og velg Skjøt.',
        'Filer med samme format skjøtes uten omkoding. Ellers kodes de om til formatet du velger.',
        'Velg hastighet for hver fil ved siden av den i listen, eller for alle filene samtidig under Effekter.',
        'Effekter: hastighet, fjern stillhet, utjevn lydnivå, fade og krysstoning. Effekter krever alltid omkoding.',
        'Velg Lytt til resultatet for å høre resultatet før du eksporterer.',
      ]],
      ['Godt å vite', [
        'Tapsfri klipping av video må starte på en keyframe, så klippet kan bli litt lengre enn valgt. Køen viser når det skjer.',
        'Klipp fra MKV-filer får ikke med omslagsbildet.',
        'FLAC og WAV fra nettsteder gir ikke bedre lyd enn kilden.',
        'Appen henter yt-dlp, FFmpeg og Deno selv under Innstillinger. yt-dlp oppdaterer seg selv når den er over en uke gammel. Oppdater den der hvis nedlasting slutter å virke.',
        'Du får et Windows-varsel når køen er ferdig. Under Kø kan du velge å slå av PC-en når alt er gjort.',
        'Du kan bytte mellom norsk og engelsk under Innstillinger, og velge ett av fem skins under Utseende.',
        'Last bare ned innhold du har rett til å bruke.',
      ]],
      ['Hurtigtaster i klipperen', [
        'Mellomrom: spill av eller pause.',
        'I og O: sett start og slutt for valgt klipp.',
        'Venstre og høyre pil: ett sekund. Med Shift: ti sekunder.',
        'L: løkke av eller på.',
      ]],
    ],
    versionsTitle: 'Versjoner',
    versions: [
      ['v0.22.0', 'Køen huskes når appen lukkes, med knapper for å fortsette, prøve igjen, rydde eller avbryte alt. Skadde filer forklares, og TV-filer beholder alle lydspor.'],
      ['v0.21.0', 'Velg mappe for TV-filer under Innstillinger, og om de får (TV) bak navnet eller samme navn som originalen.'],
      ['v0.20.0', 'Velg undertekster for hver videonedlasting, i Last ned til Klipp og Tilpasset nedlasting.'],
      ['v0.19.0', 'Varsel når køen er ferdig, og slå av PC-en etterpå. Undertekster fra YouTube ved nedlasting. Jevnt lydnivå i TV-filer. yt-dlp oppdaterer seg selv.'],
      ['v0.18.0', 'Fem skins under Innstillinger: Mørk, Lys, Nordlys, Kassett og Rainbow.'],
      ['v0.17.0', 'Undertekster følger med TV-vennlige filer. Køen forteller hva som ble kodet om. Partier uten tale hoppes over ved teksting (VAD).'],
      ['v0.16.0', 'Velg en mappe i Konverter, eller slipp den på et kort. Alle filene i mappen og undermappene legges til, og filer som er gjort fra før, hoppes over.'],
      ['v0.15.0', 'Valg av kvalitet for TV-vennlig MP4 under Innstillinger: Rask, Bedre (ny standard) eller Best.'],
      ['v0.14.0', 'Ny fane Konverter med Gjør filer TV-vennlige og Lag engelske undertekster, flyttet ut av Klipp. Filer kan også slippes på kortene.'],
      ['v0.13.0', 'Engelske undertekster fra tale med whisper.cpp, på denne PC-en. Skjermkortet brukes via Vulkan når det finnes. SRT ved siden av filen, og inni MP4 og MKV.'],
      ['v0.12.1', 'Gamle videoformater (WMV, MPG, VOB, MTS, 3GP med flere) kan velges direkte. Linjeflettet video får fjernet linjeflettingen når den gjøres TV-vennlig.'],
      ['v0.12.0', 'Spillelister i Tilpasset nedlasting. Gjør flere filer TV-vennlige samtidig. SponsorBlock fjerner sponsorbiter fra YouTube-videoer. Løkke i Klipp.'],
      ['v0.11.0', 'MP4 er TV-vennlig: H.264 og AAC velges først, og andre formater kodes om. Nytt valg TV-vennlig MP4 for klipp.'],
      ['v0.10.0', 'Mapper velges bare under Innstillinger. Tydeligere deler i Last ned, med Tilpasset nedlasting som nytt navn. Tydeligere streker og tall i Klipp. MP3 er førstevalg for lydklipp.'],
      ['v0.9.0', 'Last ned har tre deler: Hurtig MP3, Last ned til Klipp og vanlig nedlasting, hver med sin egen mappe. Skjøt har egen mappe.'],
      ['v0.8.0', 'Hurtig nedlasting som MP3 eller video, med Åpne i Klipp når nedlastingen er ferdig.'],
      ['v0.7.1', 'Hurtig MP3: lim inn en lenke, så lastes lyden ned som MP3 med en gang.'],
      ['v0.7.0', 'Installasjonsprogram og raskere oppstart, varsel om ny versjon, nytt ikon, navn på klipp, angre og gjør om, og Eksporter og legg i Skjøt.'],
      ['v0.6.1', 'Hastighet i Skjøt velges for hver fil.'],
      ['v0.6.0', 'Bølgeform med zoom og fest til stillhet. Klippene huskes. Effekter, tittel og artist, og lytting før eksport i Skjøt. Mindre FFmpeg.'],
      ['v0.5.0', 'Ny Skjøt-meny: skjøt lydfiler til én fil, uten omkoding når formatene er like.'],
      ['v0.4.0', 'Velg lydformat for hvert lydklipp: Original, MP3, M4A, Opus, FLAC eller WAV.'],
      ['v0.3.0', 'Velg Video og lyd eller Bare lyd for hvert klipp. Valgene for nedlasting vises med en gang. Norsk og engelsk.'],
      ['v0.2.0', 'Velg 1 til 10 klipp fra samme fil. Klipp starter på 0 også når filen har omslagsbilde. Infoknapp.'],
      ['v0.1.0', 'Første versjon: nedlasting, kø og tapsfritt klipp.'],
    ],
  },
};

export function InfoDialog({ version, onClose }: { version: string; onClose(): void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const c = CONTENT[getLanguage()];
  return (
    <dialog className="info-dialog" ref={ref} aria-labelledby="info-title" onClose={onClose}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="info-head">
        <h2 id="info-title">{c.title}</h2>
        <button className="btn" onClick={onClose}>{t('info.close')}</button>
      </div>
      <div className="info-body">
        <p>{c.intro(version)}</p>
        {c.sections.map(([heading, items]) => (
          <div key={heading}>
            <h3>{heading}</h3>
            <ul>{items.map((item) => <li key={item}>{item}</li>)}</ul>
          </div>
        ))}
        <h3>{c.versionsTitle}</h3>
        <div className="versions">
          {c.versions.map(([v, text]) => <div key={v} style={{ display: 'contents' }}><b>{v}</b><span>{text}</span></div>)}
        </div>
      </div>
    </dialog>
  );
}
