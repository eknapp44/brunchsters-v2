import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

// `User.role` is dormant (spec 0016): there is no admin console and nothing checks it, so nothing
// may set it either. The first code that needs a role needs a decision first (an ADR), and this
// test is where that decision is recorded.

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const SCANNED = [
  'apps/web/src',
  'apps/web/scripts',
  'apps/web/e2e/support',
  'packages/core/src',
  'packages/database/src',
  'packages/shared/src',
  'scripts',
];
const WRITES = new Set(['create', 'createMany', 'update', 'updateMany', 'upsert']);
const RAW_SQL = /(UPDATE|INSERT\s+INTO)\s+"User"[^;`]*"role"/i;

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sources(full);
    return /\.(ts|tsx|mjs)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

function namesRole(node: ts.Node): boolean {
  if (
    (ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node)) &&
    node.name.getText() === 'role'
  ) {
    return true;
  }
  return ts.forEachChild(node, (child) => (namesRole(child) ? true : undefined)) === true;
}

// `something.user.create({ ... role ... })`, or a nested `user: { create: { role } }`.
function writesRole(source: string): boolean {
  if (RAW_SQL.test(source)) return true;
  const file = ts.createSourceFile('x.ts', source, ts.ScriptTarget.Latest, true);
  let found = false;
  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      WRITES.has(node.expression.name.text) &&
      ts.isPropertyAccessExpression(node.expression.expression) &&
      node.expression.expression.name.text === 'user' &&
      node.arguments.some(namesRole)
    ) {
      found = true;
    }
    if (ts.isPropertyAssignment(node) && node.name.getText() === 'user') {
      const value = node.initializer;
      if (ts.isObjectLiteralExpression(value)) {
        const nested = value.properties.some(
          (property) =>
            ts.isPropertyAssignment(property) &&
            WRITES.has(property.name.getText()) &&
            namesRole(property.initializer),
        );
        if (nested) found = true;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

describe('User.role stays dormant', () => {
  const files = SCANNED.flatMap((dir) => sources(path.join(ROOT, dir)));

  it('scans the code that writes users', () => {
    expect(files.some((file) => file.endsWith('signInWithProvider.ts'))).toBe(true);
  });

  it('finds nothing that sets it', () => {
    expect(files.filter((file) => writesRole(readFileSync(file, 'utf8')))).toEqual([]);
  });

  it('would notice a write', () => {
    expect(writesRole("db.user.update({ where: { id }, data: { role: 'admin' } })")).toBe(true);
    expect(writesRole('tx.user.create({ data: { name, role } })')).toBe(true);
    expect(writesRole("db.x.create({ data: { user: { create: { role: 'a' } } } })")).toBe(true);
    expect(writesRole('await db.$executeRaw`UPDATE "User" SET "role" = 1`')).toBe(true);
    expect(writesRole("db.user.create({ data: { name } }); page.getByRole({ role: 'x' })")).toBe(
      false,
    );
  });
});
