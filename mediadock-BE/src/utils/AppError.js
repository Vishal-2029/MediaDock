/**
 * An error that is safe to show to the user, with the HTTP status to send.
 * `code` is an optional machine-readable reason (e.g. 'NO_VIDEO') services can branch on.
 */
export class AppError extends Error {
  constructor(message, status = 400, code = undefined) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
  }
}
