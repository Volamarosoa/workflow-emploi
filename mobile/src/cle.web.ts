// L'aperçu web n'a pas de stockage protégé : la clé est oubliée quand la page est fermée.
let cle: string | null = null;
export const lireCle = async () => cle;
export const ecrireCle = async (c: string) => void (cle = c);
export const effacerCle = async () => void (cle = null);
