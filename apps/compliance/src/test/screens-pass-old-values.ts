/**
 * The padding the screens pass changed (11 December 2026, commit d434fce,
 * "Round 19"), as it stood before and as it stands now, read from
 * `git show d434fce^:<file>` and the file today (timing pass, 11 December
 * 2026). docs/STATUS.md listed "the screens pass's padding fixes not run
 * against the old values" as open: e2e/measured-spacing.spec.ts puts each old
 * value back on the drawn page, as an inline style, and requires the same
 * measure that passes on the page as built to fail on it.
 * `screens-pass-old-values.test.ts` holds each `before` to the file in git
 * before that commit, and each `now` to the file today, so the values the
 * browser puts back are the ones the screens pass took out.
 *
 * Tailwind steps are 4px (`--spacing: 4px`, packages/ui/theme.css): `px-6` is
 * 24, `p-6` 24, `md:px-12` 48, `md:px-16` 64. `--space-10` is 128
 * (packages/ui/tokens.css).
 */
export const SCREENS_PASS_COMMIT = 'd434fce'

export interface OldPadding {
  /** The file, from the repository root. */
  file: string
  /** Text found in the file before the screens pass. */
  before: string
  /** Text found in the file today, in place of `before`. */
  now: string
  /** The old value as an inline style the browser can put back, and what `getComputedStyle` then reads. */
  style: Record<string, string>
  computed: Record<string, string>
}

export const SCREENS_PASS_OLD_PADDING = {
  /* Sign-up, sign-in and the invitation page: 64 from tablet width up (md:px-16), now the page padding (48 at 1440, 32 at 768). */
  auth: {
    file: 'apps/compliance/src/app/(auth)/layout.tsx',
    before: 'flex min-h-dvh flex-col gap-16 px-5 py-8 sm:px-8 md:col-span-7 md:px-16 md:py-16',
    now: 'flex min-h-dvh flex-col gap-16 px-[var(--page-pad)] py-8 md:col-span-7 md:py-16',
    style: { 'padding-inline-start': '64px', 'padding-inline-end': '64px' },
    computed: { paddingInlineStart: '64px', paddingInlineEnd: '64px' },
  },
  /* Onboarding: 48 from tablet width up (md:px-12), now 32 at 768 (and still 48 at 1440). */
  onboarding: {
    file: 'apps/compliance/src/app/onboarding/layout.tsx',
    before: 'mx-auto w-full max-w-[880px] flex-1 px-5 py-12 md:px-12 md:py-16',
    now: 'mx-auto w-full max-w-[880px] flex-1 px-[var(--page-pad)] py-12 md:py-16',
    style: { 'padding-inline-start': '48px', 'padding-inline-end': '48px' },
    computed: { paddingInlineStart: '48px', paddingInlineEnd: '48px' },
  },
  /* The buyer link's column: 24 (px-6), now 20 (px-5). */
  link: {
    file: 'apps/compliance/src/app/l/[token]/page.tsx',
    before: 'mx-auto flex min-h-dvh w-full max-w-[560px] flex-col gap-8 px-6 pt-8 pb-12 sm:pt-12',
    now: 'mx-auto flex min-h-dvh w-full max-w-[560px] flex-col gap-8 px-5 pt-8 pb-12 sm:pt-12',
    style: { 'padding-inline-start': '24px', 'padding-inline-end': '24px' },
    computed: { paddingInlineStart: '24px', paddingInlineEnd: '24px' },
  },
  /*
   * Review of the timing pass: three more fixes of the same commit that the first list left out. The link's own
   * error page and its loading page: 24 (px-6), now 20 (px-5), like the link's column. Onboarding's header bar:
   * 48 from tablet width up (md:px-12), now the page padding (32 at 768, 48 at 1440).
   */
  linkError: {
    file: 'apps/compliance/src/app/l/[token]/error.tsx',
    before: 'mx-auto flex min-h-dvh w-full max-w-[560px] flex-col gap-8 px-6 pt-8 pb-12 sm:pt-12',
    now: 'mx-auto flex min-h-dvh w-full max-w-[560px] flex-col gap-8 px-5 pt-8 pb-12 sm:pt-12',
    style: { 'padding-inline-start': '24px', 'padding-inline-end': '24px' },
    computed: { paddingInlineStart: '24px', paddingInlineEnd: '24px' },
  },
  linkLoading: {
    file: 'apps/compliance/src/app/l/[token]/loading.tsx',
    before: 'mx-auto flex min-h-dvh w-full max-w-[560px] flex-col gap-8 px-6 pt-8 pb-12 sm:pt-12',
    now: 'mx-auto flex min-h-dvh w-full max-w-[560px] flex-col gap-8 px-5 pt-8 pb-12 sm:pt-12',
    style: { 'padding-inline-start': '24px', 'padding-inline-end': '24px' },
    computed: { paddingInlineStart: '24px', paddingInlineEnd: '24px' },
  },
  onboardingHeader: {
    file: 'apps/compliance/src/app/onboarding/layout.tsx',
    before: 'mx-auto flex w-full max-w-[1280px] items-center justify-between gap-4 px-5 py-4 md:px-12',
    now: 'mx-auto flex w-full max-w-[1280px] items-center justify-between gap-4 px-[var(--page-pad)] py-4',
    style: { 'padding-inline-start': '48px', 'padding-inline-end': '48px' },
    computed: { paddingInlineStart: '48px', paddingInlineEnd: '48px' },
  },
  /* The link's simulated identity check panel, an index card: 24 (p-6), now 28 (p-7). */
  identityDemo: {
    file: 'apps/compliance/src/components/link/IdentityScreen.tsx',
    before: 'flex flex-col gap-4 rounded-index border border-dashed border-ink-3 p-6',
    now: 'flex flex-col gap-4 rounded-index border border-dashed border-ink-3 p-7',
    style: { padding: '24px' },
    computed: { paddingTop: '24px', paddingInlineStart: '24px' },
  },
  /* The guides list on a desktop: 128 above it (--space-10), now the site's 96 between sections. */
  guidesList: {
    file: 'apps/compliance/src/components/marketing/guides/guides.css',
    before: '.ed-gi-list {\n  padding-block-start: var(--space-10);\n}',
    now: '.ed-gi-list {\n  padding-block-start: var(--site-section-gap);',
    style: { 'padding-block-start': 'var(--space-10)' },
    computed: { paddingBlockStart: '128px' },
  },
  /* The legal pages' body on a desktop: 128 above it (--space-10), now the site's 96. */
  legalBody: {
    file: 'apps/compliance/src/components/marketing/company/company.css',
    before: '.ed-lg-body {\n  padding-block-start: var(--space-10);\n}',
    now: '.ed-lg-body {\n  padding-block-start: var(--site-section-gap);',
    style: { 'padding-block-start': 'var(--space-10)' },
    computed: { paddingBlockStart: '128px' },
  },
} as const satisfies Record<string, OldPadding>
