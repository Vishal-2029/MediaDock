type Props = {
  /** 0-100, or null / negative when the size is unknown (shows a sliding bar). */
  value: number | null;
  text: string;
};

export function ProgressBar({ value, text }: Props) {
  const known = value !== null && value >= 0;
  return (
    <div className="progress-wrap" role="status" aria-live="polite">
      <div
        className={`progress ${known ? '' : 'indeterminate'}`}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={known ? value : undefined}
      >
        <div className="progress-bar" style={known ? { width: `${value}%` } : undefined} />
      </div>
      <p className="progress-text">{text}</p>
    </div>
  );
}
