// Fond blanc et violet du portfolio, quel que soit le thème du téléphone. DM Sans partout, jamais d'italique.
const couleurs = {
  fond: '#ffffff', surface: '#ffffff', encre: '#2a1f2d', doux: '#6f6270', trait: '#e3dcea', violet: '#5e4580', violetPale: '#f3eff8', surViolet: '#ffffff',
  // Le rose est réservé aux avertissements, pour qu'ils ne se confondent pas avec le reste.
  alerte: '#8e4b62', alertePale: '#f7e9ec',
};

export type Couleurs = typeof couleurs;
export const useCouleurs = (): Couleurs => couleurs;

export const POLICE = { normale: 'DMSans_400Regular', forte: 'DMSans_600SemiBold' };
/** Largeur de lecture sur tablette et dans l'aperçu web. */
export const LARGEUR = 720;
