import { Fragment, type CSSProperties } from 'react';

/**
 * Splits text into words that rise from behind a mask (CSS animates them).
 * `start` offsets the stagger so several SplitWords in one heading play in sequence.
 */
export function SplitWords({ text, className, start = 0 }: { text: string; className?: string; start?: number }) {
  const words = text.split(' ');
  return (
    <>
      {words.map((word, i) => (
        // The space sits outside the mask: inside an inline-block a trailing space is dropped.
        <Fragment key={i}>
          <span className={`word-mask${className ? ` ${className}` : ''}`}>
            <span className="word" style={{ '--i': start + i } as CSSProperties}>
              {word}
            </span>
          </span>
          {i < words.length - 1 ? ' ' : null}
        </Fragment>
      ))}
    </>
  );
}
