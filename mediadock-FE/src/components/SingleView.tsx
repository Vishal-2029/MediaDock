import { useState } from 'react';
import { downloadViaServer, fetchBlob, saveBlob, saveLink, type DownloadState, type SinglePreview } from '../api';
import { PLATFORM_LABEL, formatDuration, withExtension } from '../format';
import { CheckIcon, DownloadIcon, ImageIcon, MusicIcon } from './Icons';
import { ProgressBar } from './ProgressBar';

/** Value of the "MP3 (audio only)" choice in the quality list. */
const MP3 = 'mp3';

/** Default to 720p (or the best below it): Shorts are watched on phones, and it's much faster. */
function defaultQuality(preview: SinglePreview) {
  if (preview.downloadMode === 'browser') return '0';
  return String(preview.qualities.find((h) => h <= 720) ?? '');
}

/** Preview + download for one video (Reel, Short, ...). */
export function SingleView({ preview, onError }: { preview: SinglePreview; onError: (msg: string) => void }) {
  // Browser mode: index into directFiles. Server mode: max height ('' = best). Or MP3.
  const [quality, setQuality] = useState(() => defaultQuality(preview));
  const [downloading, setDownloading] = useState(false);
  // null = waiting for the first update
  const [state, setState] = useState<DownloadState | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const toTransfer = (percent: number) => setState({ phase: 'transfer', percent });

  const isMp3 = quality === MP3;

  async function run() {
    if (isMp3) {
      // Audio is cut out and converted to MP3 by the server (for every platform).
      await downloadViaServer(preview.url, '', withExtension(preview.filename, '.mp3'), setState, 'mp3');
      return;
    }
    if (preview.downloadMode === 'browser') {
      const file = preview.directFiles[Number(quality)] ?? preview.directFiles[0];
      try {
        toTransfer(0);
        saveBlob(await fetchBlob(file.url, toTransfer), preview.filename);
        return;
      } catch {
        // Link expired or blocked: let the server do it instead.
        setState(null);
      }
      await downloadViaServer(preview.url, '', preview.filename, setState);
      return;
    }
    await downloadViaServer(preview.url, quality, preview.filename, setState);
  }

  async function handleDownload() {
    onError('');
    setSaved(null);
    setDownloading(true);
    setState(null);
    try {
      await run();
      setSaved(isMp3 ? 'MP3' : 'Video');
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setDownloading(false);
      setState(null);
    }
  }

  const duration = formatDuration(preview.duration);
  const videoOptions =
    preview.downloadMode === 'browser'
      ? preview.directFiles.map((f, i) => ({ value: String(i), label: f.label }))
      : [
          { value: '', label: 'Best quality' },
          ...preview.qualities.map((h) => ({ value: String(h), label: `${h}p${h === 720 ? ' (recommended)' : ''}` })),
        ];

  // One bar for the whole download. Server downloads have two steps:
  // the server gets the video (step 1), then your device receives it (step 2).
  const twoSteps = preview.downloadMode === 'server' || isMp3;
  let buttonLabel = isMp3 ? 'Download MP3' : 'Download MP4';
  let progressText = '';
  let barValue: number | null = null;
  if (downloading) {
    if (!state) {
      buttonLabel = 'Starting…';
      progressText = 'Starting download…';
    } else if (state.phase === 'server') {
      barValue = state.stage === 'starting' ? null : state.percent;
      buttonLabel = `Preparing ${state.percent}%`;
      progressText =
        state.stage === 'merging'
          ? 'Step 1 of 2 · Joining video and audio…'
          : state.stage === 'converting'
            ? 'Step 1 of 2 · Converting to MP3…'
            : `Step 1 of 2 · Getting the ${isMp3 ? 'audio' : 'video'} from ${PLATFORM_LABEL[preview.platform]}… ${state.percent}%`;
    } else {
      barValue = state.percent < 0 ? null : state.percent;
      const step = twoSteps ? 'Step 2 of 2 · ' : '';
      buttonLabel = state.percent < 0 ? 'Downloading…' : `Downloading ${state.percent}%`;
      progressText =
        state.percent < 0 ? `${step}Saving to your device…` : `${step}Saving to your device… ${state.percent}%`;
    }
  }

  return (
    <section className="card result-single">
      <div className="media">
        {preview.previewUrl ? (
          <video
            key={preview.previewUrl}
            src={preview.previewUrl}
            poster={preview.thumbnail ?? undefined}
            controls
            controlsList="nodownload"
            onContextMenu={(e) => e.preventDefault()}
            playsInline
            preload="metadata"
          />
        ) : preview.thumbnail ? (
          <img src={preview.thumbnail} alt="" referrerPolicy="no-referrer" />
        ) : (
          <div className="media-empty">No preview available</div>
        )}
      </div>

      <div className="details">
        <span className={`badge ${preview.platform}`}>{PLATFORM_LABEL[preview.platform]}</span>
        <h3 className="result-title" title={preview.title}>
          {preview.title}
        </h3>
        <p className="meta">{[preview.uploader, duration].filter(Boolean).join(' · ')}</p>
        {!preview.previewUrl && (
          <p className="notice">The video can't play here, but you can still download it.</p>
        )}
        {preview.notice && <p className="notice">{preview.notice}</p>}

        <label className="field-label" htmlFor="quality">
          Format &amp; quality
        </label>
        <div className="select-wrap">
          <select id="quality" value={quality} onChange={(e) => setQuality(e.target.value)} disabled={downloading}>
            <optgroup label="Video (MP4)">
              {videoOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </optgroup>
            <optgroup label="Audio">
              <option value={MP3}>MP3 (audio only)</option>
            </optgroup>
          </select>
        </div>

        <div className="actions">
          <button type="button" className="btn btn-primary btn-lg" onClick={handleDownload} disabled={downloading}>
            {downloading ? <span className="spinner" aria-hidden="true" /> : isMp3 ? <MusicIcon size={20} /> : <DownloadIcon size={20} />}
            {buttonLabel}
          </button>
          {preview.thumbnailUrl && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => saveLink(preview.thumbnailUrl!)}
              title="Save the cover image in the best size available"
            >
              <ImageIcon size={18} />
              Thumbnail
            </button>
          )}
        </div>

        {downloading && <ProgressBar value={barValue} text={progressText} />}
        {saved && !downloading && (
          <p className="success" role="status">
            <CheckIcon size={18} />
            {saved} saved. Check your Downloads.
          </p>
        )}
      </div>
    </section>
  );
}
