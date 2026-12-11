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

/*
 * Copy pass (11 December 2026): two holes in the component scan.
 *
 * 1. A claim split across concatenation ('Every name is ' + 'screened') or around a template's placeholders
 *    (`identlayer ${verb} every name`) was read piece by piece, and no piece claimed alone. A `+` chain with a
 *    string in it, and a template with placeholders, are now read as one text, each part that is not words standing
 *    as PLACEHOLDER.
 * 2. A single lower-case word was left out as a message key or a code ("verified" in `t('verified')`), so a drawn
 *    result typed in lower case ("verified", "screened", "no match" is two words and was read) passed. A single word
 *    is now read whenever it would be a claim alone, except where it is plainly code: an argument to a call (a
 *    message key), an element access, a comparison or a `case`, a property name, an import or a type. Anything else
 *    that is code and a claim goes on the scan's allowlist with its reason, as a drawn result does.
 */
export const PLACEHOLDER = '{}'

type Piece = ts.StringLiteral | ts.NoSubstitutionTemplateLiteral | ts.TemplateExpression

const isPiece = (node: ts.Node): node is Piece => ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node)
const isPlus = (node: ts.Node): node is ts.BinaryExpression => ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken
const unwrap = (node: ts.Node): ts.Node => (ts.isParenthesizedExpression(node) ? unwrap(node.expression) : node)
/* Review of the copy pass: the node a chain sits in, past any parentheses around it (unwrapping the parent found the chain itself). */
const outside = (node: ts.Node): ts.Node => (ts.isParenthesizedExpression(node.parent) ? outside(node.parent) : node.parent)

/** The words of a string, a template (placeholders as PLACEHOLDER) or a `+` chain, or null when no part is words. */
function joined(node: ts.Node): string | null {
  const inner = unwrap(node)
  if (ts.isStringLiteral(inner) || ts.isNoSubstitutionTemplateLiteral(inner)) return inner.text
  if (ts.isTemplateExpression(inner)) return inner.head.text + inner.templateSpans.map((span) => PLACEHOLDER + span.literal.text).join('')
  if (isPlus(inner)) {
    const left = joined(inner.left)
    const right = joined(inner.right)
    if (left === null && right === null) return null
    return (left ?? PLACEHOLDER) + (right ?? PLACEHOLDER)
  }
  return null
}

/** True where a single word is plainly code: a message key, an index, a value compared or switched on, a name, a type. */
function codeWord(node: ts.Node): boolean {
  let at: ts.Node = node
  while (ts.isParenthesizedExpression(at.parent) || isPlus(at.parent)) at = at.parent
  const parent = at.parent
  if (ts.isCallExpression(parent) || ts.isNewExpression(parent)) return parent.arguments?.some((argument) => argument === at) ?? false
  if (ts.isElementAccessExpression(parent)) return parent.argumentExpression === at
  if (ts.isBinaryExpression(parent)) return [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken].includes(parent.operatorToken.kind)
  if (ts.isCaseClause(parent)) return true
  if (ts.isPropertyAssignment(parent) || ts.isPropertySignature(parent) || ts.isPropertyDeclaration(parent) || ts.isMethodDeclaration(parent)) return parent.name === at
  if (ts.isLiteralTypeNode(parent) || ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent) || ts.isExternalModuleReference(parent)) return true
  return false
}

export function literalsOf(file: string): Literal[] {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const found: Literal[] = []
  const add = (node: ts.Node, value: string) => {
    const text = value.replace(/\s+/g, ' ').trim()
    if (text === '' || text === PLACEHOLDER) return
    /* A single lower-case word is a key or a code unless it would be a claim alone and is not plainly code. */
    if (!/\s/.test(text) && !/^[A-Z]/.test(text) && (!claimsToday(text) || codeWord(node))) return
    found.push({ file: path.relative(SRC, file).split(path.sep).join('/'), line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1, text })
  }
  const visit = (node: ts.Node): void => {
    if (ts.isJsxText(node)) {
      add(node, node.text)
      return
    }
    /*
     * Review of the copy pass (11 December 2026): an element's own text and the strings in braces beside it render
     * as one sentence ("Checked against {'the sanctions lists'}"), so they are also read together, any other child
     * standing as PLACEHOLDER. Read only where a string in braces sits beside text; each part is still read alone.
     */
    if (ts.isJsxElement(node) || ts.isJsxFragment(node)) {
      const parts = node.children.map((child) => {
        if (ts.isJsxText(child)) return { text: child.text, kind: 'text' as const }
        if (ts.isJsxExpression(child)) {
          if (child.expression === undefined) return { text: '', kind: 'empty' as const }
          const text = joined(child.expression)
          return text === null ? { text: PLACEHOLDER, kind: 'other' as const } : { text, kind: 'string' as const }
        }
        return { text: PLACEHOLDER, kind: 'other' as const }
      })
      const words = parts.filter((part) => part.kind === 'text' && part.text.trim() !== '').length
      if (parts.some((part) => part.kind === 'string') && words + parts.filter((part) => part.kind === 'string').length > 1) {
        const text = parts.map((part) => part.text).join('').replace(/\s+/g, ' ').trim()
        const whole = text.replace(/^(\{\} ?)+|( ?\{\})+$/g, '').trim()
        if (/\s/.test(whole)) found.push({ file: path.relative(SRC, file).split(path.sep).join('/'), line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1, text: whole })
      }
    }
    /* The top of a `+` chain holding words: read once as a whole, then visit only the parts that are not words. */
    if (isPlus(node) && !isPlus(outside(node))) {
      const text = joined(node)
      if (text !== null) {
        add(node, text)
        const rest = (part: ts.Node): void => {
          const inner = unwrap(part)
          if (isPlus(inner)) {
            rest(inner.left)
            rest(inner.right)
          } else if (ts.isTemplateExpression(inner)) for (const span of inner.templateSpans) visit(span.expression)
          else if (!isPiece(inner)) visit(inner)
        }
        rest(node)
        return
      }
    }
    if (isPiece(node)) {
      if (!ts.isImportDeclaration(node.parent) && !ts.isExportDeclaration(node.parent)) add(node, joined(node) ?? '')
      if (ts.isTemplateExpression(node)) for (const span of node.templateSpans) visit(span.expression)
      return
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
