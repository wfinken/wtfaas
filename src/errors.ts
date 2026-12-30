/** Anything the caller got wrong. Throw it anywhere in a route; index.ts turns it into a response. */
export class ApiError extends Error {
  constructor(readonly code: string, message: string, readonly status = 400, readonly suggestions: readonly string[] = []) {
    super(message);
  }

  toJSON() {
    const { code, message, status, suggestions } = this;
    return { error: { code, message, status, ...(suggestions.length ? { suggestions } : {}) } };
  }
}
