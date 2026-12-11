/* Minimal typing for Vite's import.meta.glob, used by the source rule tests. */
interface ImportMeta {
  glob<T = unknown>(
    pattern: string | string[],
    options?: { query?: string; import?: string; eager?: boolean },
  ): Record<string, T>
}

/* Vite's `?raw` import: the file's text (Toast.test.ts). */
declare module '*?raw' {
  const text: string
  export default text
}
