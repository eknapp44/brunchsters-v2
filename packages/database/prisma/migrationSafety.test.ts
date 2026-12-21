import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Migrations are expand-then-contract (spec 0016, ADR 0018). A release migrates the database
// before it promotes the new build, and a rollback puts the old build back on the new schema, so
// a migration must not take away anything the previous release still uses.
//
// Adding is always fine. Dropping or renaming a table or column, or changing a column's type, goes
// in a later release than the code that stopped using it, and says so in the migration:
//   -- contract: <which release stopped using it>

const MIGRATIONS = fileURLToPath(new URL('./migrations', import.meta.url));

// Applied before anything was deployed, so no release ever depended on their order.
const BEFORE_DEPLOYMENT = new Set([
  '20260614051305_init',
  '20260801063052_invite_email_unique',
  '20261004195530_drop_decision_type',
  '20261004215252_rsvp_status_can_vote',
  '20261004234932_voting_closed_at',
  '20261005001802_single_confirmed_option',
  '20261005010056_option_suggestions',
  '20261006120000_unique_live_place_and_time',
  '20261011120000_normalize_emails',
  '20261022204018_rate_limit_bucket',
  '20261023200732_brunch_lifecycle',
  '20261025120000_notifications',
  '20261026120000_deadline_reminder_claim',
]);

const CONTRACTING: ReadonlyArray<readonly [string, RegExp]> = [
  ['drops a table', /\bDROP\s+TABLE\b/i],
  ['drops a column', /\bDROP\s+COLUMN\b/i],
  ['renames a column', /\bRENAME\s+COLUMN\b/i],
  ['renames a table', /\bALTER\s+TABLE\s+\S+\s+RENAME\s+TO\b/i],
  ['renames an enum value or type', /\bALTER\s+TYPE\b[^;]*\bRENAME\b/i],
  ['changes a column type', /\bALTER\s+COLUMN\s+\S+\s+(SET\s+DATA\s+)?TYPE\b/i],
];

const MARKER = /^[ \t]*--[ \t]*contract:[ \t]*\S.*$/im;

function contractingChanges(sql: string): readonly string[] {
  if (MARKER.test(sql)) return [];
  const statements = sql.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--.*$/gm, '');
  return CONTRACTING.filter(([, pattern]) => pattern.test(statements)).map(([what]) => what);
}

const migrations = readdirSync(MIGRATIONS, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

describe('migrations since the first deployment only add, or say why they take away', () => {
  it('reads the migrations folder, and every grandfathered name is in it', () => {
    expect(migrations).toEqual(expect.arrayContaining([...BEFORE_DEPLOYMENT]));
  });

  it('finds no unexplained contracting change', () => {
    const offences = migrations
      .filter((name) => !BEFORE_DEPLOYMENT.has(name))
      .flatMap((name) =>
        contractingChanges(readFileSync(path.join(MIGRATIONS, name, 'migration.sql'), 'utf8')).map(
          (what) =>
            `${name} ${what}: ship it a release after the code stopped using it, with "-- contract: <reason>"`,
        ),
      );

    expect(offences).toEqual([]);
  });
});

describe('contractingChanges', () => {
  it.each([
    'ALTER TABLE "Brunch" DROP COLUMN "title";',
    'DROP TABLE "Brunch";',
    'ALTER TABLE "Brunch" RENAME COLUMN "title" TO "name";',
    'ALTER TABLE "Brunch" RENAME TO "Meal";',
    'ALTER TABLE "Brunch" ALTER COLUMN "title" SET DATA TYPE VARCHAR(20);',
  ])('flags %s', (sql) => {
    expect(contractingChanges(sql)).toHaveLength(1);
  });

  it('allows one with a reason, and ignores a bare marker', () => {
    const sql = 'ALTER TABLE "Brunch" DROP COLUMN "title";';
    expect(contractingChanges(`-- contract: unused since v1.15.0\n${sql}`)).toEqual([]);
    expect(contractingChanges(`-- contract:\n${sql}`)).toHaveLength(1);
  });

  it('leaves additions, index and constraint changes, and commented-out SQL alone', () => {
    expect(
      contractingChanges(
        'ALTER TABLE "Brunch" ADD COLUMN "note" TEXT;\nDROP INDEX "a_idx";\n' +
          'ALTER TABLE "Brunch" DROP CONSTRAINT "a_fkey";\n-- DROP TABLE "Brunch";',
      ),
    ).toEqual([]);
  });
});
