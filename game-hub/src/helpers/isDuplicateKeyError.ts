// True when MongoDB rejected a write because it would break a unique index,
// e.g. two identical requests passing the "already exists" check together
export const isDuplicateKeyError = (
  error: unknown
): error is { code: 11000; keyPattern?: Record<string, number> } =>
  typeof error === "object" && error !== null && "code" in error && error.code === 11000;
