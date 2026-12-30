/** Terminate the process. Wrapped so TypeScript narrows control flow (never). */
export function exit(code: number = 1): never {
  process.exit(code);
}
