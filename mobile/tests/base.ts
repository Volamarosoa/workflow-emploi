import { DatabaseSync } from 'node:sqlite';

import { ecrireInfo, preparer, type Base } from '../src/local/moteur.ts';
import type { ProfilComplet } from '../src/local/score.ts';

/** La base de Node, avec les mêmes appels que celle du téléphone. */
export async function ouvrir(profil?: ProfilComplet, chemin = ':memory:'): Promise<Base> {
  const db = new DatabaseSync(chemin);
  const args = (p: unknown) => (p === undefined ? [] : Array.isArray(p) ? p : [p]) as never[];
  const cx = {
    execAsync: async (sql: string) => db.exec(sql),
    runAsync: async (sql: string, p?: unknown) => db.prepare(sql).run(...args(p)),
    getFirstAsync: async (sql: string, p?: unknown) => db.prepare(sql).get(...args(p)) ?? null,
    getAllAsync: async (sql: string, p?: unknown) => db.prepare(sql).all(...args(p)),
    withTransactionAsync: async (f: () => Promise<void>) => {
      db.exec('BEGIN');
      try {
        await f();
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  } as unknown as Base;
  await preparer(cx);
  if (profil) await ecrireInfo(cx, 'profil', profil);
  return cx;
}
