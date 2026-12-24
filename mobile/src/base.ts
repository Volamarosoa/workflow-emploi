// La base SQLite du téléphone. Aucune donnée ne sort d'ici sans une action de ta part.
import { openDatabaseAsync } from 'expo-sqlite';

import { ecrireInfo, lireInfo, preparer, type Base } from './local/moteur.ts';

let ouverture: Promise<Base> | null = null;
export function base(): Promise<Base> {
  ouverture ??= (async () => {
    const cx = await openDatabaseAsync('workflow-emploi.db');
    await preparer(cx);
    return cx;
  })();
  ouverture.catch(() => (ouverture = null));
  return ouverture;
}

export const lireNotifications = async () => (await lireInfo<boolean>(await base(), 'notifications')) ?? false;
export const ecrireNotifications = async (v: boolean) => ecrireInfo(await base(), 'notifications', v);
