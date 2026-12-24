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
};

export type Synchro = {
  faite_le: string;
  offres: Offre[];
  a_noter: number[];
  sources: Source[];
  profil: Profil;
  en_cours: boolean;
};

export type Connexion = { adresse: string; code: string };
export type Liste = 'nouvelles' | 'toutes' | 'expirent' | 'a_verifier' | 'a_noter';
export type Filtres = { score: number; cible: string | null; source: string | null };
