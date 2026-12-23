import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

const SCHEMA_VERSION = 2;

/** Thin wrapper over Node's own SQLite. Every statement is prepared and bound. */
export class Database {
  readonly #connection: DatabaseSync;

  constructor(file: string) {
    if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true });
    this.#connection = new DatabaseSync(file);
    this.#connection.exec(
      'PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA secure_delete = ON; PRAGMA busy_timeout = 3000;',
    );
    this.#migrate();
  }

  all<Row>(sql: string, ...values: SQLInputValue[]): Row[] {
    return this.#connection.prepare(sql).all(...values) as Row[];
  }

  get<Row>(sql: string, ...values: SQLInputValue[]): Row | undefined {
    return this.#connection.prepare(sql).get(...values) as Row | undefined;
  }

  run(sql: string, ...values: SQLInputValue[]): number {
    return Number(this.#connection.prepare(sql).run(...values).changes);
  }

  /** Inserts rows with one prepared statement. Table and columns come from code only. */
  insert(table: string, rows: Record<string, SQLInputValue>[]): void {
    const [first] = rows;
    if (!first) return;
    const columns = Object.keys(first);
    const statement = this.#connection.prepare(
      `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
    );
    for (const row of rows) statement.run(...columns.map((column) => row[column] ?? null));
  }

  transaction<T>(work: () => T): T {
    this.#connection.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      this.#connection.exec('COMMIT');
      return result;
    } catch (error) {
      this.#connection.exec('ROLLBACK');
      throw error;
    }
  }

  close(): void {
    this.#connection.close();
  }

  #migrate(): void {
    const version = this.get<{ user_version: number }>('PRAGMA user_version')?.user_version ?? 0;
    if (version === SCHEMA_VERSION) return;
    if (version === 1) {
      this.transaction(() => {
        this.#connection.exec('ALTER TABLE analyses ADD COLUMN conflicts INTEGER');
        this.#connection.exec('PRAGMA user_version = 2');
      });
      return;
    }
    if (version !== 0) {
      throw new Error(
        `Database is at version ${version}; this build needs ${SCHEMA_VERSION}. Run pnpm db:reset.`,
      );
    }
    const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
    this.transaction(() => {
      this.#connection.exec(schema);
      this.#connection.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
    });
  }
}
