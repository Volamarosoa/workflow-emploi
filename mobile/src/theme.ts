// Fond blanc et rose foncé du portfolio (`roseDeep` et `roseSoft`), quel que soit le thème du téléphone.
// DM Sans partout, jamais d'italique.
const couleurs = {
  fond: '#ffffff', surface: '#ffffff', encre: '#2a1f2d', doux: '#6f6270', trait: '#eadfdc', accent: '#8e4b62', accentPale: '#f7e9ec', surAccent: '#ffffff',
  // Les avertissements sont en brun ambré, pour ne pas se confondre avec les boutons et les scores.
  alerte: '#7a5518', alertePale: '#fbf1df',
};

export type Couleurs = typeof couleurs;
export const useCouleurs = (): Couleurs => couleurs;

export const POLICE = { normale: 'DMSans_400Regular', forte: 'DMSans_600SemiBold' };
/** Largeur de lecture sur tablette et dans l'aperçu web. */
export const LARGEUR = 720;
