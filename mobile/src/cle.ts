// La clé Claude, chiffrée par le téléphone. Elle n'est ni dans la base, ni dans les sauvegardes.
import { deleteItemAsync, getItemAsync, setItemAsync } from 'expo-secure-store';

const NOM = 'cle-claude';
export const lireCle = () => getItemAsync(NOM);
export const ecrireCle = (cle: string) => setItemAsync(NOM, cle);
export const effacerCle = () => deleteItemAsync(NOM);
