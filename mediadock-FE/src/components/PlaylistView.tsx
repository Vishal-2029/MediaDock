import { useRef, useState } from 'react';
import { downloadViaServer, type DownloadState, type Format, type PlaylistEntry, type PlaylistPreview } from '../api';
import { formatDuration, safeName } from '../format';
import { CheckIcon, DownloadIcon } from './Icons';
import { ProgressBar } from './ProgressBar';

/** Choice in the format list: max height for MP4 ('' = best), or 'mp3'. */
const CHOICES = [
  { value: '720', label: 'MP4 720p' },
  { value: '', label: 'MP4 best quality' },
  { value: '480', label: 'MP4 480p (smaller)' },
  { value: 'mp3', label: 'MP3 (audio only)' },
];

type RowState =
  | { status: 'idle' }
  | { status: 'working'; percent: number | null; text: string }
  | { status: 'done' }
  | { status: 'error'; message: string };

/** Progress of one video, as one bar: the server's step is 0-50%, saving to the device 50-100%. */
function describe(state: DownloadState | null): { percent: number | null; text: string } {
  if (!state) return { percent: null, text: 'Starting…' };
  if (state.phase === 'server') {
    if (state.stage === 'merging') return { percent: 50, text: 'Joining video and audio…' };
    if (state.stage === 'converting') return { percent: 50, text: 'Converting to MP3…' };
    if (state.stage === 'starting') return { percent: null, text: 'Starting…' };
    return { percent: Math.round(state.percent / 2), text: `Preparing… ${state.percent}%` };
  }
  if (state.percent < 0) return { percent: null, text: 'Saving to your device…' };
  return { percent: 50 + Math.round(state.percent / 2), text: `Saving to your device… ${state.percent}%` };
}

/** A YouTube playlist: every video with its own Download button, plus "Download all" (one at a time). */
export function PlaylistView({ preview, onError }: { preview: PlaylistPreview; onError: (msg: string) => void }) {
  const [choice, setChoice] = useState('720');
  const [rows, setRows] = useState<Record<number, RowState>>({});
  const [busy, setBusy] = useState(false);
  const [allProgress, setAllProgress] = useState<{ done: number; total: number } | null>(null);
  const stopRef = useRef(false);

  const downloadable = preview.entries.filter((e) => !e.unavailable);
  const setRow = (index: number, state: RowState) => setRows((r) => ({ ...r, [index]: state }));

  /** Downloads one video. Returns false if it failed (the error shows on its row). */
  async function downloadEntry(entry: PlaylistEntry) {
    const format: Format = choice === 'mp3' ? 'mp3' : 'mp4';
    const filename = `${safeName(entry.title)}.${format}`;
    setRow(entry.index, { status: 'working', percent: null, text: 'Starting…' });
    try {
      await downloadViaServer(
        entry.url,
        format === 'mp3' ? '' : choice,
        filename,
        (state) => setRow(entry.index, { status: 'working', ...describe(state) }),
        format,
      );
      setRow(entry.index, { status: 'done' });
      return true;
    } catch (err) {
      setRow(entry.index, { status: 'error', message: (err as Error).message });
      return false;
    }
  }

  async function downloadOne(entry: PlaylistEntry) {
    onError('');
    setBusy(true);
    await downloadEntry(entry);
    setBusy(false);
  }

  /** One video at a time, so the server only works on one download for this page. */
  async function downloadAll() {
    onError('');
    setBusy(true);
    stopRef.current = false;
    const todo = downloadable.filter((e) => rows[e.index]?.status !== 'done');
    let failed = 0;
    for (const [n, entry] of todo.entries()) {
      if (stopRef.current) break;
      setAllProgress({ done: n, total: todo.length });
      if (!(await downloadEntry(entry))) failed++;
    }
    setAllProgress(null);
    setBusy(false);
    if (failed) onError(`${failed} video${failed > 1 ? 's' : ''} could not be downloaded. See the list below.`);
  }

  const hidden = preview.total - preview.entries.length;
  const skipped = preview.entries.length - downloadable.length;

  return (
    <section className="card">
      <div className="details">
        <span className="badge youtube">YouTube playlist</span>
        <h3 className="result-title" title={preview.title}>
          {preview.title}
        </h3>
        <p className="meta">
          {[preview.uploader, `${preview.total} video${preview.total === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}
        </p>
        {hidden > 0 && (
          <p className="notice">
            Showing the first {preview.entries.length} videos of {preview.total}.
          </p>
        )}
        {skipped > 0 && (
          <p className="notice">
            {skipped} video{skipped > 1 ? 's are' : ' is'} unavailable (private or deleted), so{' '}
            {skipped > 1 ? 'they' : 'it'} can't be downloaded.
          </p>
        )}

        <label className="field-label" htmlFor="playlist-format">
          Format &amp; quality for every video
        </label>
        <div className="select-wrap">
          <select id="playlist-format" value={choice} onChange={(e) => setChoice(e.target.value)} disabled={busy}>
            {CHOICES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
        <div className="actions">
          {allProgress ? (
            <button type="button" className="btn btn-secondary btn-lg" onClick={() => (stopRef.current = true)}>
              Stop after this video
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={downloadAll}
              disabled={busy || !downloadable.length}
            >
              <DownloadIcon size={20} />
              Download all ({downloadable.length})
            </button>
          )}
        </div>
        {allProgress && (
          <ProgressBar
            value={Math.round((allProgress.done / allProgress.total) * 100)}
            text={`Video ${allProgress.done + 1} of ${allProgress.total}… Your browser may ask to allow multiple downloads.`}
          />
        )}
      </div>

      <ol className="playlist">
        {preview.entries.map((entry) => {
          const row = rows[entry.index] ?? { status: 'idle' };
          const blocked = entry.unavailable;
          return (
            <li key={entry.index} className={`playlist-row${blocked ? ' blocked' : ''}`}>
              <img src={entry.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" />
              <div className="playlist-info">
                <p className="playlist-title" title={entry.title}>
                  {entry.index + 1}. {entry.title}
                </p>
                <p className="meta">
                  {entry.unavailable ? 'Unavailable' : formatDuration(entry.duration)}
                </p>
                {row.status === 'working' && <ProgressBar value={row.percent} text={row.text} />}
                {row.status === 'error' && <p className="row-error">{row.message}</p>}
              </div>
              {!blocked && (
                <button
                  type="button"
                  className={`btn btn-sm ${row.status === 'done' ? 'btn-done' : 'btn-secondary'}`}
                  onClick={() => downloadOne(entry)}
                  disabled={busy}
                >
                  {row.status === 'done' ? (
                    <>
                      <CheckIcon size={16} /> Saved
                    </>
                  ) : row.status === 'error' ? (
                    'Retry'
                  ) : (
                    <>
                      <DownloadIcon size={16} /> Download
                    </>
                  )}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
