/**
 * The screening and verification claims gate, shared by the marketing site's
 * gate (`src/components/marketing/guides/screening-claim.test.ts`) and the
 * other public surfaces' (`src/test/public-claims.test.ts`, film pass,
 * 11 December 2026). Moved here unchanged from the marketing test so both
 * read one rule.
 *
 * No official sanctions list is downloaded (questions 7, 63 and 139) and
 * Sumsub screening and identity checks are written but not connected
 * (question 132, docs/STATUS.md "Sumsub"). So no string may say, in the
 * present tense, that a name is screened or a person or company verified or
 * identified, unless it says in the same string that it is a demo or that
 * the check is not connected or the list not held.
 */
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

/** `apps/compliance/src`. */
export const SRC = path.resolve(import.meta.dirname, '..')

/*
 * Claims gate on nouns (claims gate pass, 11 December 2026). The verb forms
 * in CLAIMS missed a claim made with a noun: the provider and accountant guides
 * said identlayer keeps "the client's checks, owners and screening on it",
 * which says screening happens today without a verb. These count as claims
 * too, under the same qualifiers. "Sanctions screening" as a topic (a title,
 * a citation, a statement of the law) is allowed by key with its reason.
 */
export const NOUNS: readonly RegExp[] = [
  /\bwith (the |its |their )?(sanctions )?screening\b/i,
  /\bscreening on (it|them|each|every|the)\b/i,
  /\bidentity verification\b/i,
  /\bsanctions screening\b/i,
]

/*
 * Review of the claims gate pass: in identlayer's own voice (the string names
 * identlayer) any screening or identity check noun is a claim, whatever the
 * verb around it, unless the string says the check does not run today.
 */
export const VOICE_NOUNS: readonly RegExp[] = [/\bscreening\b/i, /\bidentity checks?\b/i, /\bID checks?\b/]

export const CLAIMS: readonly RegExp[] = [
  /\bscreened\b/i,
  /\b(identlayer|it|the software) screens\b/i,
  /\bscreens (each|every|all|four|the) names?\b/i,
  /\bno match\b/i,
  /\bverif(ies|ied)\b/i,
  /\bidentif(ies|ied)\b/i,
  /\bidentity (is )?checked\b/i,
  /\bprove who they are\b/i,
  /\bchecks (both|each|every)\b/i,
  /\bidentlayer checks\b/i,
  /\bgets the same checks\b/i,
  /^checked$/i,
  /\bchecked against (the |both |two |each )?(sanctions |official )?lists?\b/i,
  ...NOUNS,
]

/* A claim with identlayer as its subject: "demo" elsewhere in the string does not excuse it; it must say the check does not run today. */
export const VOICE: readonly RegExp[] = [/\b(identlayer|it|the software) (screens|verifies|identifies|checks)\b/i, /\bscreens (each|every|all|four|the) names?\b/i]
export const NOT_RUNNING = /\bdo not run\b|\bnot connected\b|\bneither list\b|\bno (sanctions )?list is held\b|\bnot (yet )?held\b|\bonce the lists are held\b|\bdoes not run\b/i

/* Words that make a claim true today: it is a demo, or it says the check does not run. */
export const QUALIFIED = /\bdemo\b|\bnot connected\b|\bneither list\b|\bno (sanctions )?list is held\b|\bnot (yet )?held\b|\bonce the lists are held\b/i

/** True when the string claims, in the present tense and without saying otherwise, that screening or verification happens. */
export function claimsToday(value: string): boolean {
  if (VOICE.some((pattern) => pattern.test(value)) && !NOT_RUNNING.test(value)) return true
  if (/\bidentlayer\b/i.test(value) && [...NOUNS, ...VOICE_NOUNS].some((pattern) => pattern.test(value)) && !NOT_RUNNING.test(value)) return true
  return CLAIMS.some((pattern) => pattern.test(value)) && !QUALIFIED.test(value)
}

/** Every .ts and .tsx source file under `dir`, tests left out. */
export function sources(dir: string, found: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) sources(full, found)
    else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) found.push(full)
  }
  return found
}

export type Literal = { file: string; line: number; text: string }

export function literalsOf(file: string): Literal[] {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const found: Literal[] = []
  const add = (node: ts.Node, value: string) => {
    const text = value.replace(/\s+/g, ' ').trim()
    if (text === '' || (!/\s/.test(text) && !/^[A-Z]/.test(text))) return
    found.push({ file: path.relative(SRC, file).split(path.sep).join('/'), line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1, text })
  }
  const visit = (node: ts.Node): void => {
    if (ts.isJsxText(node)) add(node, node.text)
    else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      if (!ts.isImportDeclaration(node.parent) && !ts.isExportDeclaration(node.parent)) add(node, node.text)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

/** Every key and string in a message file, keyed by its dotted path. */
export function leaves(node: unknown, trail: string[] = [], found: Array<[string, string]> = []): Array<[string, string]> {
  if (typeof node === 'string') found.push([trail.join('.'), node])
  else if (node !== null && typeof node === 'object') for (const [key, value] of Object.entries(node)) leaves(value, [...trail, key], found)
  return found
}
