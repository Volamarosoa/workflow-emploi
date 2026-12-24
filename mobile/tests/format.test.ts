import assert from 'node:assert/strict';
import { test } from 'node:test';

import { aRelancer, choisir, comparer, contrat, echeance, filtrer, grouper, ilYA, jour, lienMail, lienSur, lieu, lireAdresse, lireDate, lirePartage } from '../src/format.ts';
import { nouveautes, rappels } from '../src/rappels.ts';
import type { Candidature, Etat, Offre } from '../src/types.ts';

const T = Date.parse('2026-12-24T12:00:00Z');
const offre = (id: number, k: Partial<Offre> = {}): Offre => ({
  id, titre: 'Data Engineer', entreprise: 'Acme', description: 'SQL', lieu: 'Worldwide', eligible: 'oui', contrat: '',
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
  assert.deepEqual(ids(choisir(offres, [6, 4, 2], 'a_noter', T)), [6, 2]);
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

test('un partage remplit ce qu\'il peut, sans traceur', () => {
  const p = (t: string) => { const { url, entreprise, titre, texte } = lirePartage(t); return [url, entreprise, titre, texte.length]; };
  assert.deepEqual(p('Check out this job at Acme SARL: https://www.linkedin.com/jobs/view/4335042741/?refId=moi&trackingId=x'), ['https://www.linkedin.com/jobs/view/4335042741/', 'Acme SARL', '', 0]);
  assert.deepEqual(p('Découvrez cette offre chez Acme : https://mg.linkedin.com/jobs/view/data-engineer-at-acme-4335042741'), ['https://www.linkedin.com/jobs/view/4335042741/', 'Acme', '', 0]);
  assert.deepEqual(p('Data Engineer H/F\nhttps://fr.indeed.com/m/viewjob?from=app&jk=a1b2c3d4e5f60001&alid=moi'), ['https://fr.indeed.com/viewjob?jk=a1b2c3d4e5f60001', '', 'Data Engineer H/F', 0]);
  assert.deepEqual(p('https://www.asako.mg/offre/12'), ['https://www.asako.mg/offre/12', '', '', 0]);
  assert.deepEqual(p('x'.repeat(400)), ['', '', '', 400]);
  assert.deepEqual(p('  '), ['', '', '', 0]);
  // Un site qui imite LinkedIn garde sa propre adresse : on voit où l'on va.
  assert.equal(p('https://linkedin.com.pirate.test/jobs/view/4335042741')[0], 'https://linkedin.com.pirate.test/jobs/view/4335042741');
});

test('une offre reçue par mail reste visible, en tête, malgré le filtre de score', () => {
  const offres = [offre(1, { eligible: 'inconnu' }), offre(2, { description: '', publiee_le: null, score: { ...offre(0).score, total: 12 } })];
  const f = { score: 50, cible: null, source: null };
  assert.deepEqual(ids(filtrer(choisir(offres, [], 'a_verifier', T), f)), [2, 1]);
});

test('rappels : relance, veille d\'échéance, rien de passé ni d\'inutile', () => {
  const c = (offre_id: number, etat: Etat, relance_le: string | null = null) => ({ offre_id, etat, relance_le, titre: 'Poste', entreprise: 'Acme' }) as Candidature;
  const o = (id: number, total: number, echeance: string | null, k: Partial<Offre> = {}) => offre(id, { echeance, score: { ...offre(0).score, total }, ...k });
  const l = rappels({
    candidatures: [c(1, 'envoyee', '2026-12-31T10:00:00Z'), c(2, 'entretien', '2026-12-31T10:00:00Z'), c(3, 'a_postuler'), c(4, 'envoyee', '2026-12-20T10:00:00Z')],
    offres: [
      o(3, 20, '2026-12-28T23:59:00Z'), // À postuler : rappelée même avec un faible score.
      o(1, 90, '2026-12-28T23:59:00Z'), // Déjà envoyée.
      o(5, 80, '2026-12-27T23:59:00Z'), o(6, 60, '2026-12-27T23:59:00Z'), o(7, 60, '2026-12-29T00:00:00Z', { pertinente: true }), o(8, 90, '2026-12-27T23:59:00Z', { pertinente: false }),
      o(9, 90, '2026-12-24T23:59:00Z'), o(10, 90, null),
    ],
  }, T);
  const local = (j: number) => new Date(2026, 11, j, 9).getTime();
  assert.deepEqual(l.map((r) => [r.lien, r.quand]), [['/offre/5', local(26)], ['/offre/3', local(27)], ['/offre/7', local(28)], ['/candidature/1', local(31)]]);
});

test('seules les offres très proches et jamais vues sont annoncées', () => {
  const o = (id: number, total: number, k: Partial<Offre> = {}) => offre(id, { score: { ...offre(0).score, total }, ...k });
  const apres = { offres: [o(1, 90), o(2, 75), o(3, 74), o(4, 90, { pertinente: false }), o(5, 90, { echeance: '2026-12-24T11:00:00Z' })] };
  assert.deepEqual(ids(nouveautes({ offres: [o(1, 90)] }, apres, T)), [2]);
  assert.deepEqual(nouveautes(null, apres, T), []);
});
