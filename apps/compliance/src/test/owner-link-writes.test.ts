/**
 * Every owner link is written officer-only through one write (owner links
 * pass, 10 December 2026). Before it, a link holder's check, an officer's
 * retry and "Screen again" wrote `verification.owner_linked` events everyone
 * in the organisation could read, while the companyStructureChanged webhook,
 * the daily job and the first officer's run wrote them officer-only.
 *
 * The one write is `SystemPort.recordOwnerLink` (src/server/system.ts): it
 * reads the company's link hashes as an officer only, defers with no officer,
 * and appends the event with `officerOnly: true`. The app reaches it only
 * through `recordOwnerLinkOnce` (src/server/usecases/_providerOwners.ts).
 *
 * This test reads every non-test `.ts` and `.tsx` in the app, `packages/*`
 * and `scripts` with the TypeScript parser and fails when:
 * - the event's kind is written anywhere but the one write and the officer's
 *   provider view (which lists the kinds it shows), so a new `emit` or
 *   `events.append` of it fails;
 * - the one write's event is not `officerOnly: true`;
 * - `recordOwnerLink`, `recordOwnerLinkOnce`, `linkProviderOwners` or
 *   `reconcileOwnerLinks` gains or loses a caller: each caller is listed
 *   below by file and enclosing function, with its count.
 */
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const repo = path.resolve(import.meta.dirname, '..', '..', '..', '..')
const KIND = 'verification.owner_linked'

/** Where the kind may be named, with the count: the one write (its read and its append) and the provider view's list of kinds it shows. */
export const KIND_PLACES: Record<string, number> = {
  'apps/compliance/src/server/system.ts': 2,
  'apps/compliance/src/server/usecases/providerView.ts': 1,
}

/** Every caller, as `file > enclosing function`, with its count. */
export const CALLERS: Record<string, Record<string, number>> = {
  /* The one write. */
  recordOwnerLink: {
    'apps/compliance/src/server/usecases/_providerOwners.ts > recordOwnerLinkOnce': 1,
  },
  recordOwnerLinkOnce: {
    /* A provider link made, or found already there, during a link: a link holder's or staff check (startVerification) and an officer's or desk retry (retryOwnerLinks). */
    'apps/compliance/src/server/usecases/_providerOwners.ts > linkProviderOwners': 2,
    /* A link the provider holds that the record does not. */
    'apps/compliance/src/server/usecases/_providerOwners.ts > reconcileOwnerLinks': 1,
  },
  linkProviderOwners: {
    'apps/compliance/src/server/usecases/startVerification.ts > startVerification': 1,
    'apps/compliance/src/server/usecases/providerView.ts > retryOwnerLinks': 1,
  },
  reconcileOwnerLinks: {
    /* The first officer's run. */
    'apps/compliance/src/server/jobs/run.ts > reconcileOwnerLinksForFirstOfficer': 1,
    /* The daily re-screening job. */
    'apps/compliance/src/server/jobs/run.ts > rescreenJob': 1,
    /* The companyStructureChanged webhook. */
    'apps/compliance/src/server/webhooks/sumsub.ts > handleSumsubWebhook': 1,
    /* "Screen again" on the console's monitoring page and on the desk (deskRescreenParties calls this). */
    'apps/compliance/src/server/usecases/monitoringForOfficer.ts > reconcileOwnerLinksQuietly': 1,
  },
}

function sourceFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) sourceFiles(full, out)
    else if (/\.tsx?$/.test(entry.name) && !/\.(test|spec)\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts')) out.push(full)
  }
  return out
}

function roots(): string[] {
  const packages = fs.readdirSync(path.join(repo, 'packages')).map((name) => path.join(repo, 'packages', name, 'src'))
  return [path.join(repo, 'apps', 'compliance', 'src'), path.join(repo, 'apps', 'compliance', 'scripts'), path.join(repo, 'scripts'), ...packages]
}

function enclosingName(node: ts.Node): string {
  for (let at: ts.Node | undefined = node.parent; at !== undefined; at = at.parent) {
    if ((ts.isFunctionDeclaration(at) || ts.isMethodDeclaration(at)) && at.name !== undefined) return at.name.getText()
    if ((ts.isArrowFunction(at) || ts.isFunctionExpression(at)) && ts.isVariableDeclaration(at.parent)) return at.parent.name.getText()
    if ((ts.isArrowFunction(at) || ts.isFunctionExpression(at)) && ts.isPropertyAssignment(at.parent)) return at.parent.name.getText()
  }
  return '(top level)'
}

export interface Scan {
  kinds: Record<string, number>
  calls: Record<string, Record<string, number>>
  /** Each append or emit object naming the kind, and whether it says `officerOnly: true`. */
  writes: Array<{ place: string; officerOnly: boolean }>
}

export function scan(files: ReadonlyArray<{ name: string; text: string }>): Scan {
  const result: Scan = { kinds: {}, calls: Object.fromEntries(Object.keys(CALLERS).map((name) => [name, {}])), writes: [] }
  for (const file of files) {
    const source = ts.createSourceFile(file.name, file.text, ts.ScriptTarget.Latest, true, file.name.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    const visit = (node: ts.Node): void => {
      if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && node.text === KIND) {
        result.kinds[file.name] = (result.kinds[file.name] ?? 0) + 1
        const property = node.parent
        if (ts.isPropertyAssignment(property) && property.name.getText() === 'kind' && ts.isObjectLiteralExpression(property.parent)) {
          const flag = property.parent.properties.find((item) => ts.isPropertyAssignment(item) && item.name.getText() === 'officerOnly')
          const officerOnly = flag !== undefined && ts.isPropertyAssignment(flag) && flag.initializer.kind === ts.SyntaxKind.TrueKeyword
          /* A filter ({ kind } passed to a list) is a read; an object with a summary or an actor is a write. */
          const isWrite = property.parent.properties.some((item) => ts.isPropertyAssignment(item) || ts.isShorthandPropertyAssignment(item) ? ['summary', 'actor', 'payloadHash', 'payload'].includes(item.name.getText()) : false)
          if (isWrite) result.writes.push({ place: `${file.name} > ${enclosingName(node)}`, officerOnly })
        }
      }
      if (ts.isCallExpression(node)) {
        const callee = node.expression
        const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : null
        if (name !== null && name in result.calls) {
          const where = `${file.name} > ${enclosingName(node)}`
          const calls = result.calls[name] as Record<string, number>
          calls[where] = (calls[where] ?? 0) + 1
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(source)
  }
  return result
}

function repoScan(): Scan {
  const files = roots()
    .flatMap((root) => sourceFiles(root))
    .map((full) => ({ name: path.relative(repo, full).split(path.sep).join('/'), text: fs.readFileSync(full, 'utf8') }))
  return scan(files)
}

describe('owner link writes', () => {
  const found = repoScan()

  it('names the event kind only in the one write and the provider view', () => {
    expect(found.kinds).toEqual(KIND_PLACES)
  })

  it('writes the event in one place, officer-only', () => {
    expect(found.writes).toEqual([{ place: 'apps/compliance/src/server/system.ts > recordOwnerLink', officerOnly: true }])
  })

  it('lists every caller of the one write and of each path to it', () => {
    expect(found.calls).toEqual(CALLERS)
  })

  it('fails on a stray write, a write that is not officer-only and a new caller (fixture)', () => {
    const stray = scan([
      {
        name: 'apps/compliance/src/server/usecases/demoStray.ts',
        text: `export async function demoStray(ctx) {
          await emit(ctx, { subjectType: 'party', subjectId: 'DEMO-1', kind: '${KIND}', summary: 'Demo', payload: {} })
          await reconcileOwnerLinks(ctx)
        }`,
      },
    ])
    expect(stray.kinds).toEqual({ 'apps/compliance/src/server/usecases/demoStray.ts': 1 })
    expect(stray.writes).toEqual([{ place: 'apps/compliance/src/server/usecases/demoStray.ts > demoStray', officerOnly: false }])
    expect(stray.calls['reconcileOwnerLinks']).toEqual({ 'apps/compliance/src/server/usecases/demoStray.ts > demoStray': 1 })
  })
})
