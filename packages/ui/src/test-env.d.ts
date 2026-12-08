/* Minimal typing for Vite's import.meta.glob, used by the source rule tests. */
interface ImportMeta {
  glob<T = unknown>(
    pattern: string | string[],
    options?: { query?: string; import?: string; eager?: boolean },
  ): Record<string, T>
}
