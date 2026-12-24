import assert from 'node:assert/strict';
import { test } from 'node:test';

import { aRelancer, choisir, comparer, contrat, echeance, filtrer, grouper, ilYA, jour, lienMail, lienSur, lieu, lireAdresse, lireDate } from '../src/format.ts';
import type { Candidature, Etat, Offre } from '../src/types.ts';

const T = Date.parse('2026-12-24T12:00:00Z');
const offre = (id: number, k: Partial<Offre> = {}): Offre => ({
  id, titre: 'Data Engineer', entreprise: 'Acme', description: '', lieu: 'Worldwide', eligible: 'oui', contrat: '',
  publiee_le: '2026-12-22T00:00:00Z', fin_annonce: null, date_limite: null, echeance: null, pertinente: null,
  score: { total: 60, plafond: null, cible: 'QA', cv: '', detail: { competences: 0, missions: 0, experience: 0, lieu: 0, langue: 0 }, atouts: [], manques: [], alertes: [] },
  liens: [{ source: 'Himalayas', url: 'https://exemple.test' }], ...k,
});
const ids = (l: Offre[]) => l.map((o) => o.id);

test('les listes suivent les dates, même hors connexion', () => {
  const offres = [
    offre(1),
    offre(2, { publiee_le: '2026-12-01T00:00:00Z' }),
    offre(3, { publiee_le: '2026-12-01T00:00:00Z', echeance: '2026-12-28T00:00:00Z' }),
    offre(4, { echeance: '2026-12-24T11:59:00Z' }),
    offre(5, { publiee_le: null }),
    offre(6, { eligible: 'inconnu', publiee_le: '2026-12-01T00:00:00Z' }),
  ];
  assert.deepEqual(ids(choisir(offres, [], 'nouvelles', T)), [1]);
  assert.deepEqual(ids(choisir(offres, [], 'expirent', T)), [3]);
  assert.deepEqual(ids(choisir(offres, [], 'a_verifier', T)), [5, 6]);
  assert.deepEqual(ids(choisir(offres, [2, 4], 'a_noter', T)), [2]);
  assert.deepEqual(ids(choisir(offres, [], 'toutes', T)), [1, 2, 3, 5, 6]);
  // Cinq jours plus tard sans synchronisation, l'offre 3 a expiré.
  assert.deepEqual(ids(choisir(offres, [], 'expirent', T + 5 * 86400000)), []);
});

test('filtres', () => {
  const offres = [offre(1), offre(2, { score: { ...offre(0).score, total: 49 } }), offre(3, { liens: [{ source: 'Jobicy', url: '' }] })];
  assert.deepEqual(ids(filtrer(offres, { score: 50, cible: null, source: null })), [1, 3]);
  assert.deepEqual(ids(filtrer(offres, { score: 0, cible: 'QA', source: 'Jobicy' })), [3]);
  assert.deepEqual(ids(filtrer(offres, { score: 0, cible: 'Data Engineer', source: null })), []);
});

test('dates', () => {
  assert.equal(jour('2026-12-27T23:59:00Z'), '27 décembre');
  assert.equal(echeance({ date_limite: '2026-12-27T23:59:00Z', fin_annonce: '2027-01-02T00:00:00Z' }), 'Candidature avant le 27 décembre');
  assert.equal(echeance({ date_limite: null, fin_annonce: null }), 'Échéance non indiquée');
  assert.equal(lireDate('24/12/2026'), '2026-12-24');
  assert.equal(lireDate('31/02/2026'), null);
  assert.equal(lireDate('demain'), null);
  assert.equal(ilYA('2026-12-24T10:30:00Z', T), 'il y a 1 h');
  assert.equal(ilYA('2026-12-22T10:30:00Z', T), 'il y a 2 jours');
});

test('suivi des candidatures', () => {
  const c = (offre_id: number, etat: Etat, relance_le: string | null = null): Candidature => ({
    offre_id, etat, relance_le, destinataire: '', envoi: '', envoyee_le: null, note: '', modifiee_le: '', titre: '', entreprise: '', objet: null, mail: null, lettre: null,
  });
  const l = [c(1, 'envoyee', '2026-12-23T00:00:00Z'), c(2, 'envoyee', '2026-12-30T00:00:00Z'), c(3, 'a_postuler'), c(4, 'refus', '2026-12-01T00:00:00Z')];
  assert.deepEqual(grouper(l, T).map(([n, x]) => [n, x.map((y) => y.offre_id)]), [['À relancer', [1]], ['À postuler', [3]], ['Envoyée', [2]], ['Refusée', [4]]]);
  assert.equal(aRelancer(l[3], T), false);
});

test('avant et après', () => {
  assert.deepEqual(comparer('Bonjour,\n\nUn.\n\nDeux.', 'Bonjour,\n\nUn plus court.\n\nDeux.\n\nTrois.'), { avant: ['Un.'], apres: ['Un plus court.', 'Trois.'] });
  assert.deepEqual(comparer('a', 'a'), { avant: [], apres: [] });
  assert.deepEqual(comparer('', 'a'), { avant: [], apres: ['a'] });
  assert.equal(lienMail('a+b@c.test', 'Été & co', 'x\ny?'), 'mailto:a%2Bb@c.test?subject=%C3%89t%C3%A9%20%26%20co&body=x%0D%0Ay%3F');
});

test('textes et adresses', () => {
  assert.equal(lieu({ eligible: 'oui', lieu: 'A, B, C, D, Madagascar' }), '5 pays ou zones, dont Madagascar');
  assert.equal(lieu({ eligible: 'inconnu', lieu: 'A, B, C, D, E' }), 'A, B, C, D, E');
  assert.equal(contrat('Full-Time'), 'Temps plein');
  assert.equal(contrat('full_time'), 'Temps plein');
  assert.equal(contrat('CDI'), 'CDI');
  assert.equal(lireAdresse(' http://192.168.1.5:8010/ '), '192.168.1.5:8010');
  assert.equal(lireAdresse('192.168.1.5'), '192.168.1.5:8010');
  assert.equal(lireAdresse('deux mots'), null);
  assert.equal(lienSur('javascript:alert(1)'), false);
});
