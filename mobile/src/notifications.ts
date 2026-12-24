// Notifications du téléphone. Rien ne passe par un serveur extérieur : elles sont créées ici.
import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import { router, type Href } from 'expo-router';
import * as TaskManager from 'expo-task-manager';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import * as base from './base';
import { dejaLu, ranger, synchro } from './local/moteur.ts';
import { chercher } from './local/sources.ts';
import { nouveautes, rappels } from './rappels';
import type { Synchro } from './types';

const TACHE = 'chercher-nouvelles-offres';
const CANAL = 'offres';

export const disponibles = true;

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldPlaySound: false, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
});

// Déclarée au chargement du fichier : Android peut réveiller l'application sans ouvrir d'écran.
TaskManager.defineTask(TACHE, async () => {
  try {
    // Application ouverte : elle se met à jour elle-même.
    if (AppState.currentState === 'active' || !(await base.lireNotifications())) return BackgroundTask.BackgroundTaskResult.Success;
    const cx = await base.base();
    const avant = await synchro(cx);
    if (!avant) return BackgroundTask.BackgroundTaskResult.Success;
    await ranger(cx, await chercher(await dejaLu(cx)));
    const apres = (await synchro(cx))!;
    await programmer(apres);
    const nouvelles = nouveautes(avant, apres);
    if (nouvelles.length) {
      const [o] = nouvelles;
      await Notifications.scheduleNotificationAsync({
        content: {
          title: nouvelles.length > 1 ? `${nouvelles.length} offres très proches de ton profil` : 'Une offre très proche de ton profil',
          body: `${o.titre}, ${o.entreprise} : ${o.score.total} sur 100`,
          data: { lien: nouvelles.length > 1 ? '/' : `/offre/${o.id}` },
        },
        trigger: { channelId: CANAL },
      });
    }
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed; // Nouvel essai plus tard.
  }
});

let file: Promise<unknown> = Promise.resolve();
/** Remplace tous les rappels prévus par ceux de ces données. */
export function programmer(s: Synchro): Promise<void> {
  const suite = file.then(async () => {
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (!(await base.lireNotifications())) return;
    for (const r of rappels(s)) {
      await Notifications.scheduleNotificationAsync({
        content: { title: r.titre, body: r.texte, data: { lien: r.lien } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.quand, channelId: CANAL },
      });
    }
  });
  file = suite.catch(() => undefined);
  return suite;
}

/** Rend un message si le téléphone refuse. */
export async function activer(s: Synchro): Promise<string | null> {
  // Android 13 n'affiche la demande d'autorisation qu'une fois le canal créé.
  await Notifications.setNotificationChannelAsync(CANAL, { name: 'Offres et candidatures', importance: Notifications.AndroidImportance.DEFAULT });
  const { granted } = await Notifications.requestPermissionsAsync();
  if (!granted) return "Le téléphone bloque les notifications. Autorise-les dans les réglages Android de l'application.";
  await base.ecrireNotifications(true);
  await programmer(s);
  await BackgroundTask.registerTaskAsync(TACHE, { minimumInterval: 12 * 60 });
  return null;
}

export async function desactiver(): Promise<void> {
  await base.ecrireNotifications(false);
  if (await TaskManager.isTaskRegisteredAsync(TACHE)) await BackgroundTask.unregisterTaskAsync(TACHE);
  await Notifications.cancelAllScheduledNotificationsAsync();
}

/** Ouvre l'offre ou la candidature de la notification touchée. */
export function OuvrirDepuisNotification() {
  const reponse = Notifications.useLastNotificationResponse();
  useEffect(() => {
    const lien = reponse?.notification.request.content.data?.lien;
    if (typeof lien !== 'string') return;
    Notifications.clearLastNotificationResponse();
    router.push(lien as Href);
  }, [reponse]);
  return null;
}
