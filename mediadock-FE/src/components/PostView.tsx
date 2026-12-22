import { zipSync } from 'fflate';
import { useState } from 'react';
import { fetchPostItem, saveBlob, type PostItem, type PostPreview } from '../api';
import { PLATFORM_LABEL, describeItems, zipName } from '../format';
import { CheckIcon, DownloadIcon } from './Icons';
import { ProgressBar } from './ProgressBar';

type Busy = { kind: 'item'; index: number } | { kind: 'all' } | null;

/** Preview of every photo/video in a post, with per-item download and "Download all" as a ZIP. */
export function PostView({ preview, onError }: { preview: PostPreview; onError: (msg: string) => void }) {
  const [busy, setBusy] = useState<Busy>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [status, setStatus] = useState('');
  const [saved, setSaved] = useState('');
  const { items } = preview;

  async function downloadItem(item: PostItem) {
    onError('');
    setSaved('');
    setBusy({ kind: 'item', index: item.index });
    setProgress(null);
    try {
      saveBlob(await fetchPostItem(item, setProgress), item.filename);
      setSaved(`Item ${item.index + 1} saved. Check your Downloads.`);
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusy(null);
      setProgress(null);
    }
  }

  /** Downloads every item in the browser, one after another, and saves them as one ZIP. */
  async function downloadAll() {
    onError('');
    setSaved('');
    setBusy({ kind: 'all' });
    setProgress(0);
    try {
      const files: Record<string, Uint8Array> = {};
      for (const [n, item] of items.entries()) {
        setStatus(`Downloading ${n + 1} of ${items.length}…`);
        const blob = await fetchPostItem(item, (pct) => {
          const part = pct < 0 ? 0.5 : pct / 100;
          setProgress(Math.round(((n + part) / items.length) * 100));
        });
        files[item.filename] = new Uint8Array(await blob.arrayBuffer());
      }
      setStatus('Creating ZIP…');
      // level 0 = store only: photos and videos are already compressed, so this is instant.
      const zip = zipSync(files, { level: 0 });
      saveBlob(new Blob([zip], { type: 'application/zip' }), zipName(preview.title));
      setSaved(`All ${items.length} items saved as a ZIP. Check your Downloads.`);
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusy(null);
      setProgress(null);
      setStatus('');
    }
  }

  const itemText = (item: PostItem) => {
    if (busy?.kind !== 'item' || busy.index !== item.index) return 'Download';
    return progress !== null && progress >= 0 ? `${progress}%` : '…';
  };

  return (
    <section className="card">
      <div className="details">
        <span className={`badge ${preview.platform}`}>{PLATFORM_LABEL[preview.platform]}</span>
        <h3 className="result-title" title={preview.title}>
          {preview.title}
        </h3>
        <p className="meta">
          {[preview.uploader, `${items.length} item${items.length > 1 ? 's' : ''} (${describeItems(items)})`]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {preview.notice && <p className="notice">{preview.notice}</p>}
      </div>

      <div className={`grid ${items.length === 1 ? 'grid-one' : ''}`}>
        {items.map((item) => (
          <figure key={item.index} className="tile">
            <div className="tile-media">
              {item.type === 'video' && item.previewUrl ? (
                <video
                  src={item.previewUrl}
                  poster={item.thumbnail ?? undefined}
                  controls
                  controlsList="nodownload"
                  onContextMenu={(e) => e.preventDefault()}
                  playsInline
                  preload="none"
                />
              ) : item.thumbnail ? (
                <img src={item.thumbnail} alt={`Item ${item.index + 1}`} loading="lazy" referrerPolicy="no-referrer" />
              ) : (
                <div className="tile-empty">No preview</div>
              )}
              <span className="tile-tag">
                {item.index + 1} · {item.type === 'video' ? 'Video' : 'Photo'}
              </span>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => downloadItem(item)}
              disabled={busy !== null}
            >
              {itemText(item)}
            </button>
          </figure>
        ))}
      </div>

      <div className="details">
        <div className="actions">
          <button type="button" className="btn btn-primary btn-lg" onClick={downloadAll} disabled={busy !== null}>
            <DownloadIcon size={20} />
            {busy?.kind === 'all'
              ? `Downloading ${progress ?? 0}%`
              : items.length > 1
                ? `Download all ${items.length} (ZIP)`
                : 'Download'}
          </button>
        </div>
        {busy?.kind === 'all' && <ProgressBar value={progress} text={status} />}
        {saved && !busy && (
          <p className="success" role="status">
            <CheckIcon size={18} />
            {saved}
          </p>
        )}
        {busy?.kind === 'item' && (
          <ProgressBar
            value={progress}
            text={
              progress !== null && progress >= 0
                ? `Downloading item ${busy.index + 1}… ${progress}%`
                : `Downloading item ${busy.index + 1}…`
            }
          />
        )}
      </div>
    </section>
  );
}
