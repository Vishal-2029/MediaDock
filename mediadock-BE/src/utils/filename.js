/** Turns a video title into a file name that is safe on Windows, macOS and Linux. */
export function safeFilename(title, fallback = 'video') {
  const name = String(title ?? '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return name || fallback;
}
