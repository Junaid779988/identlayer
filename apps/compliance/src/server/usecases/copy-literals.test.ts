/**
 * CLAUDE.md rule 8: all copy lives in src/messages/en. A use case answers a
 * screen, a server action and the public API, and the sentences it answers
 * with (a form field's message, an error's fallback and its details) are
 * copy like any other: they are read from src/messages/en/usecases.json
 * through ./_words.ts (lists pass, 10 December 2026).
 *
 * This test reads every use case (not the tests) with the TypeScript parser
 * and fails on:
 *  - a sentence passed as a literal to a Zod check (`.min(1, 'Give ...')`,
 *    `.refine(..., 'Use ...')`, `z.literal(x, '...')`, a template literal
 *    included), or written as a literal `message:` (refine options and
 *    addIssue). There are none left, and none may come back.
 *  - more sentences passed as literals to `new UseCaseError(code, message,
 *    details)` in a file than THROWN_BASELINE allows. Those fallbacks were
 *    written before this pass; the files the pass touched (API keys,
 *    policies, training, the business risk assessment) have none left. The
 *    baseline may only go down: move a file's messages into usecases.json
 *    and lower its number, or delete its line.
 *
 * A sentence here is a string with a letter and a space in it, leaving out
 * a leading `field: ` and a template's holes, so field names
 * (`['document']`), codes and `field: ${WORDS...}` are not counted. Not counted on purpose:
 * the engine's and the sector packs' text, which a use case passes on as the
 * pack wrote it beside its source (brief 9 and 13; docs/ARCHITECTURE.md), and
 * event summaries, which are written once into the evidence.
 */
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const DIR = import.meta.dirname

/**
 * Literal sentences in UseCaseError calls, per file, as found when this test was written. Only ever lower these.
 * _ctx.ts and recordDecision.ts rose by one and two in the lists review, when the scan learnt to see a sentence
 * behind a const or a ternary: they were there before, unseen (OFFICER_NOT_APPROVED, the rating lines).
 * Webhook pass (round 15): every number checked against the scan, each equal to its file's real count;
 * billingAccount.ts (13), invitations.ts (14) and onboarding.ts (18) moved to usecases.json (`billing`,
 * `invitations`, `onboarding`) and left the table.
 */
const THROWN_BASELINE: Readonly<Record<string, number>> = {
  '_ctx.ts': 7,
  '_dealer.ts': 1,
  '_engagement.ts': 2,
  '_links.ts': 1,
  'addOwner.ts': 1,
  'apiDeals.ts': 4,
  'apiWebhooks.ts': 7,
  'buyerFiles.ts': 15,
  'completePartyLink.ts': 1,
  'createDeal.ts': 1,
  'dealerOfficer.ts': 1,
  'dealerSales.ts': 5,
  'dealerSuppliers.ts': 1,
  'declareOwner.ts': 4,
  'declareSourceOfFunds.ts': 1,
  'developerAccount.ts': 5,
  'emergencyAccess.ts': 5,
  'engagementReview.ts': 5,
  'engagements.ts': 6,
  'flagSuspicion.ts': 1,
  'giveLinkConsent.ts': 1,
  'identitySdk.ts': 2,
  'inspection.ts': 3,
  'legalHolds.ts': 2,
  'linkFlowView.ts': 1,
  'linkStatus.ts': 2,
  'markReportFiled.ts': 2,
  'operatorQueue.ts': 1,
  'partyDocumentForOfficer.ts': 1,
  'platformAdmin.ts': 4,
  'platformDesks.ts': 8,
  'platformDevelopers.ts': 1,
  'providerScreening.ts': 2,
  'providerView.ts': 2,
  'recordDecision.ts': 4,
  'recordPayment.ts': 3,
  'requestWalkthrough.ts': 1,
  'runIdentityCheck.ts': 1,
  'secondFactorReset.ts': 3,
  'shareReusedIdentity.ts': 4,
  'signUp.ts': 3,
  'submitLinkFlow.ts': 1,
  'submitSourceOfFunds.ts': 2,
  'uploadLinkDocument.ts': 1,
  'uploadPartyDocument.ts': 4,
  'workspaceSettings.ts': 2,
  'workspaceTeam.ts': 1,
}

/* Zod's checks and constructors that take a message as an argument (zod 4: a string, or `{ message }` / `{ error }`). */
const ZOD_METHODS = new Set(['min', 'max', 'length', 'gt', 'gte', 'lt', 'lte', 'regex', 'email', 'url', 'uuid', 'int', 'positive', 'nonnegative', 'negative', 'nonpositive', 'nonempty', 'startsWith', 'endsWith', 'includes', 'refine', 'superRefine', 'check', 'literal', 'custom', 'enum', 'string', 'number', 'array', 'object', 'date', 'iso'])

/* A detail's field name (`field: `) and a template's holes (`{}`) are not words of their own. */
const isSentence = (text: string): boolean => {
  const words = text.replace(/^[\w.]+: /, '').replaceAll('{}', '').trim()
  return /[A-Za-z]/.test(words) && /\s/.test(words)
}

/** The text of a literal: a string, a plain template, or a template with holes (its fixed parts). Null for anything else. */
function literalText(node: ts.Node): string | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text
  if (ts.isTemplateExpression(node)) return [node.head.text, ...node.templateSpans.map((span) => span.literal.text)].join('{}')
  return null
}

export interface Found {
  /** Sentences given to Zod or written as `message:`, as `file:line text`. */
  validation: string[]
  /** Sentences in UseCaseError calls, counted per file. */
  thrown: Record<string, number>
}

/** Scans one file's source. Exported for its own test below. */
export function scan(file: string, source: string, found: Found): void {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true)
  const at = (node: ts.Node) => `${file}:${tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1}`
  /* The file's consts, so a sentence kept in a const or a const table is still seen where it is used. */
  const consts = new Map<string, ts.Expression>()
  const collect = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer !== undefined && ts.isVariableDeclarationList(node.parent) && (node.parent.flags & ts.NodeFlags.Const) !== 0) consts.set(node.name.text, node.initializer)
    ts.forEachChild(node, collect)
  }
  collect(tree)
  /** Every literal sentence `node` can be: through a ternary, a fallback, a const, a const table or an arrow's result. */
  const sentencesIn = (node: ts.Node, seen: Set<string> = new Set()): { node: ts.Node; text: string }[] => {
    const text = literalText(node)
    if (text !== null) return isSentence(text) ? [{ node, text }] : []
    if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isNonNullExpression(node)) return sentencesIn(node.expression, seen)
    if (ts.isConditionalExpression(node)) return [...sentencesIn(node.whenTrue, seen), ...sentencesIn(node.whenFalse, seen)]
    if (ts.isBinaryExpression(node) && [ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.AmpersandAmpersandToken].includes(node.operatorToken.kind)) return [...sentencesIn(node.left, seen), ...sentencesIn(node.right, seen)]
    if (ts.isArrayLiteralExpression(node)) return node.elements.flatMap((element) => sentencesIn(element, seen))
    if (ts.isObjectLiteralExpression(node)) return node.properties.flatMap((property) => (ts.isPropertyAssignment(property) ? sentencesIn(property.initializer, seen) : []))
    if (ts.isArrowFunction(node) && !ts.isBlock(node.body)) return sentencesIn(node.body, seen)
    if (ts.isElementAccessExpression(node) || ts.isPropertyAccessExpression(node)) return sentencesIn(node.expression, seen)
    if (ts.isIdentifier(node)) {
      const initializer = consts.get(node.text)
      if (initializer === undefined || seen.has(node.text) || ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer)) return []
      return sentencesIn(initializer, new Set([...seen, node.text]))
    }
    return []
  }
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && ZOD_METHODS.has(node.expression.name.text)) {
      for (const argument of node.arguments) {
        /* A predicate is code, not copy; an options object is read below through its `message` or `error`. */
        if (ts.isArrowFunction(argument) || ts.isFunctionExpression(argument) || ts.isObjectLiteralExpression(argument)) continue
        for (const hit of sentencesIn(argument)) found.validation.push(`${at(argument)} ${hit.text}`)
      }
    }
    if (ts.isPropertyAssignment(node) && (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)) && (node.name.text === 'message' || node.name.text === 'error')) {
      for (const hit of sentencesIn(node.initializer)) found.validation.push(`${at(node)} ${hit.text}`)
    }
    if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'UseCaseError') {
      const [, message, details] = node.arguments ?? []
      const count = (message === undefined ? 0 : sentencesIn(message).length) + (details === undefined ? 0 : sentencesIn(details).length)
      if (count > 0) found.thrown[file] = (found.thrown[file] ?? 0) + count
    }
    ts.forEachChild(node, visit)
  }
  visit(tree)
}

function scanUseCases(): Found {
  const found: Found = { validation: [], thrown: {} }
  for (const file of fs.readdirSync(DIR).filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts')).sort()) {
    scan(file, fs.readFileSync(path.join(DIR, file), 'utf8'), found)
  }
  return found
}

describe('use case copy lives in src/messages/en', () => {
  const found = scanUseCases()

  it('passes no sentence to Zod as a literal: field messages come from usecases.json', () => {
    expect(found.validation).toEqual([])
  })

  it('throws no more literal sentences than the baseline, file by file', () => {
    const over = Object.entries(found.thrown)
      .filter(([file, count]) => count > (THROWN_BASELINE[file] ?? 0))
      .map(([file, count]) => `${file}: ${count} literal sentences in UseCaseError, the baseline allows ${THROWN_BASELINE[file] ?? 0}. Put the words in src/messages/en/usecases.json and read them through ./_words.ts.`)
    expect(over).toEqual([])
  })

  /* Webhook pass: an allowance above the real count left room for a new literal sentence to slip in unseen. */
  it('allows each file exactly the sentences it still has, no more', () => {
    const slack = Object.entries(THROWN_BASELINE)
      .filter(([file, allowed]) => (found.thrown[file] ?? 0) < allowed)
      .map(([file, allowed]) => `${file}: the baseline allows ${allowed}, the file has ${found.thrown[file] ?? 0}. Lower its number (or delete its line at 0).`)
    expect(slack).toEqual([])
  })

  it('docs/STATUS.md states the real total and the number of files', () => {
    const status = fs.readFileSync(path.join(DIR, '..', '..', '..', '..', '..', 'docs', 'STATUS.md'), 'utf8')
    const total = Object.values(found.thrown).reduce((sum, count) => sum + count, 0)
    const files = Object.keys(found.thrown).length
    expect(status).toContain(`${total} older error fallbacks (\`UseCaseError\` messages and details) in ${files} use case files`)
  })

  it('names only files that exist in the baseline', () => {
    for (const file of Object.keys(THROWN_BASELINE)) expect(fs.existsSync(path.join(DIR, file)), file).toBe(true)
  })

  it('has none left in the files this pass moved', () => {
    for (const file of ['apiKeys.ts', 'policies.ts', 'training.ts', 'businessRisk.ts', '_programme.ts', '_names.ts', 'billingAccount.ts', 'invitations.ts', 'onboarding.ts']) expect(found.thrown[file] ?? 0, file).toBe(0)
  })
})

describe('the scan', () => {
  const run = (source: string): Found => {
    const found: Found = { validation: [], thrown: {} }
    scan('demo.ts', source, found)
    return found
  }

  it('finds a sentence given to a Zod check, a template one, a refine option and an issue', () => {
    const found = run(`
      const a = z.string().min(1, 'Give the demo a name').max(80, \`Keep it under \${max} characters\`)
      const b = z.object({}).refine((v) => true, { message: 'Choose one demo' })
      const c = z.string().superRefine((v, issue) => issue.addIssue({ code: 'custom', message: 'Use a demo name' }))
      const d = z.literal('application/pdf', 'Upload a demo PDF')
    `)
    expect(found.validation.map((line) => line.replace(/^demo\.ts:\d+ /, ''))).toEqual(['Keep it under {} characters', 'Give the demo a name', 'Choose one demo', 'Use a demo name', 'Upload a demo PDF'])
  })

  it('counts sentences thrown in UseCaseError, and not field names or words read from the messages', () => {
    const found = run(`
      throw new UseCaseError('conflict', 'A demo is already active', ['name'])
      throw new UseCaseError('invalid_input', WORDS.demo.title, ['title: Give the demo a title', \`owner: \${WORDS.demo.owner}\`])
      const ok = z.string().min(1, WORDS.demo.name).regex(/^x$/)
    `)
    expect(found.validation).toEqual([])
    expect(found.thrown).toEqual({ 'demo.ts': 2 })
  })

  /* Review of the lists pass: a sentence behind a ternary, a `??` fallback, a const or a const table was not seen, so new copy could slip past. */
  it('sees a sentence behind a ternary, a fallback, a const and a const table', () => {
    const found = run(`
      const PROBLEMS: Record<string, string> = { bad: 'url: use a demo address', worse: 'url: use another demo address' }
      const TAKEN = 'This demo is taken'
      throw new UseCaseError(added ? 'not_found' : 'conflict', ready ? 'The demo could not be added' : 'Try the demo again')
      throw new UseCaseError('invalid_input', TAKEN, [PROBLEMS[problem] ?? 'url: not a demo address'])
      const a = z.string().min(1, ready ? 'Give the demo a name' : WORDS.demo.name)
      const b = z.string().refine((v) => v !== 'a demo value', { error: () => 'Use a demo value' })
    `)
    expect(found.validation.map((line) => line.replace(/^demo\.ts:\d+ /, ''))).toEqual(['Give the demo a name', 'Use a demo value'])
    /* Two in the ternary, the const, the table's two lines and the fallback. */
    expect(found.thrown).toEqual({ 'demo.ts': 6 })
  })

  it('does not count a refine predicate, a code or a const that holds no sentence', () => {
    const found = run(`
      const CODE = 'conflict'
      throw new UseCaseError(CODE, WORDS.demo.taken, ['name'])
      const a = z.string().refine((v) => v !== 'a demo value', WORDS.demo.value)
    `)
    expect(found).toEqual({ validation: [], thrown: {} })
  })
})
