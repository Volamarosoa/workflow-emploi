// L'aperçu web n'a ni rappels ni vérification en arrière-plan.
import type { Synchro } from './types';

export const disponibles = false;
export const programmer = async (_: Synchro): Promise<void> => undefined;
export const activer = async (_: Synchro): Promise<string | null> => 'Les notifications existent seulement sur le téléphone.';
export const desactiver = async (): Promise<void> => undefined;
export const OuvrirDepuisNotification = () => null;
