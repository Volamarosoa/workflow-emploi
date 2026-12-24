// Charte du portfolio : porcelaine, encre prune, rose ancien, violet. DM Sans partout, jamais d'italique.
import { useColorScheme } from 'react-native';

const clair = {
  fond: '#f8f3f1', surface: '#fffaf8', encre: '#2a1f2d', doux: '#6f6270', trait: '#eadfdc', rose: '#c48a98',
  roseFonce: '#8e4b62', rosePale: '#f7e9ec', violet: '#5e4580', surViolet: '#ffffff',
};
const sombre: typeof clair = {
  fond: '#1c1322', surface: '#2a1e33', encre: '#f5ecf2', doux: '#c3b2c1', trait: '#4a3756', rose: '#d495a6',
  roseFonce: '#eeafc1', rosePale: '#4d2b40', violet: '#d2bdf2', surViolet: '#1c1322',
};

export type Couleurs = typeof clair;
export const useCouleurs = (): Couleurs => (useColorScheme() === 'dark' ? sombre : clair);

export const POLICE = { normale: 'DMSans_400Regular', forte: 'DMSans_600SemiBold' };
/** Largeur de lecture sur tablette et dans l'aperçu web. */
export const LARGEUR = 720;
