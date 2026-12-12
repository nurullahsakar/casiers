// Vocabulaire commun des fiches : couleurs, matières, types de pièces.

export const COLORS = [
  { id: 'noir', label: 'Noir', hex: '#1d1f21' },
  { id: 'gris', label: 'Gris', hex: '#868c92' },
  { id: 'blanc', label: 'Blanc', hex: '#f3f3f1' },
  { id: 'metal', label: 'Métal nu', hex: '#c3c8cc' },
  { id: 'laiton', label: 'Laiton / doré', hex: '#c9a227' },
  { id: 'cuivre', label: 'Cuivre', hex: '#b87333' },
  { id: 'rouge', label: 'Rouge', hex: '#c8312b' },
  { id: 'orange', label: 'Orange', hex: '#e8731a' },
  { id: 'jaune', label: 'Jaune', hex: '#f2c80f' },
  { id: 'vert', label: 'Vert', hex: '#2e8b57' },
  { id: 'bleu', label: 'Bleu', hex: '#1f5fa8' },
  { id: 'violet', label: 'Violet', hex: '#7a4fb5' },
  { id: 'marron', label: 'Marron', hex: '#7b4a2a' },
  { id: 'transparent', label: 'Transparent', hex: 'transparent' },
];

/** Couleurs facilement confondues (saleté, usure, éclairage). */
export const COLOR_NEIGHBOURS = {
  noir: ['gris', 'marron'],
  gris: ['noir', 'metal', 'blanc'],
  blanc: ['gris', 'metal', 'transparent'],
  metal: ['gris', 'blanc'],
  laiton: ['jaune', 'cuivre'],
  cuivre: ['laiton', 'orange', 'marron'],
  rouge: ['orange', 'marron'],
  orange: ['rouge', 'cuivre', 'jaune'],
  jaune: ['laiton', 'orange'],
  vert: ['bleu'],
  bleu: ['vert', 'violet'],
  violet: ['bleu'],
  marron: ['noir', 'cuivre', 'rouge'],
  transparent: ['blanc'],
};

export const MATERIALS = [
  { id: 'metal', label: 'Métal' },
  { id: 'plastique', label: 'Plastique' },
  { id: 'caoutchouc', label: 'Caoutchouc' },
  { id: 'electronique', label: 'Électronique' },
  { id: 'verre', label: 'Verre' },
  { id: 'ceramique', label: 'Céramique' },
  { id: 'tissu', label: 'Tissu / feutre' },
  { id: 'mixte', label: 'Mixte' },
];

export const DEFAULT_CATEGORIES = [
  'Courroie', 'Roulement', 'Joint', 'Filtre', 'Fusible', 'Relais', 'Capteur',
  'Moteur', 'Carte électronique', 'Connecteur', 'Interrupteur', 'Ressort',
  'Engrenage', 'Raccord / tuyau', 'Visserie', 'Lampe', 'Électrovanne', 'Pompe', 'Autre',
];

export const colorById = (id) => COLORS.find((c) => c.id === id);
export const materialById = (id) => MATERIALS.find((m) => m.id === id);
