export type Critere = 'competences' | 'missions' | 'experience' | 'lieu' | 'langue';

export type Score = {
  total: number;
  plafond: number | null;
  cible: string;
  cv: string;
  detail: Record<Critere, number>;
  atouts: { competence: string; preuve: string; demande: boolean }[];
  manques: { competence: string; proche: string | null; demande: boolean }[];
  alertes: string[];
};

export type Offre = {
  id: number;
  titre: string;
  entreprise: string;
  description: string;
  lieu: string;
  eligible: 'oui' | 'non' | 'inconnu';
  contrat: string;
  publiee_le: string | null;
  fin_annonce: string | null;
  date_limite: string | null;
  echeance: string | null;
  pertinente: boolean | null;
  score: Score;
  liens: { source: string; url: string }[];
};

export type Source = { source: string; faite_le: string; recues: number; erreur: string | null };

export type Profil = {
  personnel: boolean;
  pays: string;
  annees_experience: number;
  langues: Record<string, string>;
  cibles: { nom: string; cv: string; active: boolean }[];
  competences: { nom: string; preuve: string }[];
  connues: string[];
  identite: { nom: string; telephone: string; email: string; liens: string[] };
};

/** `texte` : ce que Claude lit pour rédiger. `fichier` : le PDF est prêt à être joint. */
export type Cv = { nom: string; texte: string; fichier: boolean };

/** Résultat du tri sur l'échantillon noté. `haut_…` : les 10 offres au meilleur score. */
export type Mesure = { total: number; notees: number; pertinentes: number; haut_pertinentes: number; haut_non_notees: number };

/** Tout ce que les écrans affichent, lu dans la base du téléphone. */
export type Synchro = {
  faite_le: string | null; // Dernière recherche réussie.
  offres: Offre[];
  a_noter: number[];
  sources: Source[];
  profil: Profil;
  cvs: Cv[];
  candidatures: Candidature[];
};

export type Etat = 'a_postuler' | 'envoyee' | 'relance' | 'entretien' | 'refus' | 'acceptee';
export type Textes = { objet: string; mail: string; lettre: string };

type SuiviCandidature = {
  offre_id: number;
  etat: Etat;
  destinataire: string;
  envoi: '' | 'en_cours' | 'fait';
  envoyee_le: string | null;
  relance_le: string | null;
  note: string;
  modifiee_le: string;
};
/** Avec les derniers textes. */
export type Candidature = SuiviCandidature & { titre: string; entreprise: string; objet: string | null; mail: string | null; lettre: string | null };
export type Version = Textes & { id: number; origine: 'claude' | 'chat' | 'toi'; creee_le: string };
export type Echange = { id: number; demande: string; reponse: string; proposition: Textes | null; decision: 'acceptee' | 'refusee' | null };

export type Atelier = {
  offre: { id: number; titre: string; entreprise: string };
  liens: { source: string; url: string }[];
  candidature: SuiviCandidature | null;
  versions: Version[];
  messages: Echange[];
  controles: string[];
  adresses: string[];
  signature: string;
  cv: { nom: string; fichier: boolean; texte: boolean };
};

export type Liste = 'nouvelles' | 'toutes' | 'expirent' | 'a_verifier' | 'a_noter';
export type Filtres = { score: number; cible: string | null; source: string | null };
