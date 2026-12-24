import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { mesurer } from '../src/format.ts';
import { ajouterVersion, atelier, changerEtat, collerModification, collerRedaction, decider, envoiCommence, preparerModification, preparerRedaction, retirer, suivi } from '../src/local/candidature.ts';
import { reperer } from '../src/local/competences.ts';
import { ajouter, dejaLu, lireSauvegarde, modifierCv, modifierIdentite, modifierProfil, ranger, restaurer, retour, sauvegarder, synchro } from '../src/local/moteur.ts';
import { lettreHtml, lireReponse, nomLettre, signaler, sources } from '../src/local/redaction.ts';
import { noter, type ProfilComplet } from '../src/local/score.ts';
import { eligibilite, type OffreRecue } from '../src/local/sources.ts';
import { dateLimite, htmlVersTexte, iso, lireInstant } from '../src/local/texte.ts';
import { ouvrir } from './base.ts';

const PROFIL: ProfilComplet = JSON.parse(readFileSync(new URL('../src/local/profil.exemple.json', import.meta.url), 'utf8'));
const ANNONCE = 'We are looking for a data engineer to build data pipelines for our analytics team.\nRequirements\nPython, SQL, dbt and Spark\nTerraform\nNice to have\nBigQuery';
const dans = (jours: number) => iso(Date.now() + jours * 24 * 3600 * 1000);
const recue = (k: Partial<OffreRecue> = {}): OffreRecue => ({
  source: 'Himalayas', url: 'https://exemple.test/1', titre: 'Data Engineer', entreprise: 'Acme', description: ANNONCE, lieu: 'Worldwide', eligible: 'oui', contrat: '',
  publiee_le: dans(-1), fin_annonce: dans(20), date_limite: null, ...k,
});
const site = (offres: OffreRecue[], source = 'Himalayas') => [{ source, offres, erreur: null }];
const note = (k: Partial<OffreRecue> = {}) => noter(recue(k), PROFIL);

test('dates et texte des annonces', () => {
  const cas: [string, string | null][] = [
    ['Date limite : 15 janvier 2027', '2027-01-15'], ['Date limite de candidature : 05/01/2027', '2027-01-05'], ['Please apply by January 9th, 2027.', '2027-01-09'],
    ['Application deadline: 2027-02-01', '2027-02-01'], ['Date limite : bientôt', null], ['Date limite : 31/02/2027', null], ['Fondée le 3 mars 2020', null],
  ];
  for (const [t, attendu] of cas) assert.equal(dateLimite(t)?.slice(0, 10) ?? null, attendu, t);
  assert.equal(lireInstant(1766534400), '2025-12-24T00:00:00Z');
  assert.equal(lireInstant('2026-12-23T17:31:14+03:00'), '2026-12-23T14:31:14Z');
  assert.equal(lireInstant('2026-12-23 17:31:14'), '2026-12-23T17:31:14Z');
  assert.equal(lireInstant('hier'), null);
  assert.equal(htmlVersTexte('Weâ\x80\x99re \ufeffhiring'), 'We’re hiring');
  assert.equal(htmlVersTexte('Développeur · été'), 'Développeur · été');
  assert.equal(htmlVersTexte('<p>Un &amp; deux</p><script>x</script><ul><li>Trois</li></ul>'), 'Un & deux\nTrois');
});

test('pays acceptés', () => {
  const cas: [string[], string][] = [[['Worldwide'], 'oui'], [['USA', 'Madagascar'], 'oui'], [['EMEA'], 'oui'], [['US Only'], 'non'], [['South Africa'], 'non'], [[], 'inconnu'], [['Remote'], 'inconnu']];
  for (const [lieux, attendu] of cas) assert.equal(eligibilite(lieux), attendu, lieux.join());
});

test('score : atouts, manques et plafonds', () => {
  const s = note();
  assert.equal(s.cible, 'Data Engineer');
  assert.ok(s.atouts.some((a) => a.competence === 'dbt') && s.atouts.every((a) => a.preuve === PROFIL.competences[a.competence]));
  assert.deepEqual(s.manques.find((m) => m.competence === 'BigQuery'), { competence: 'BigQuery', proche: 'StarRocks', demande: false });
  assert.equal(s.manques.find((m) => m.competence === 'Terraform')?.proche, null);
  assert.ok(note({ titre: 'Senior Data Engineer' }).total <= 70);
  assert.ok(note({ titre: 'Principal Data Engineer' }).total <= 55);
  assert.ok(note({ description: `${ANNONCE}\n8+ years of experience required` }).alertes.includes("8 ans d'expérience demandés"));
  assert.ok(note({ description: `${ANNONCE}\nSome tasks may require payment.` }).total <= 20);
  assert.equal(note({ description: `${ANNONCE}\nYou must be based in the United States.` }).detail.lieu, 3);
  assert.deepEqual([...reperer('JavaScript')], ['JavaScript']);
  assert.ok(!reperer('NoSQL').has('SQL') && !reperer('React Native').has('React') && reperer('C#, ASP.NET').has('C# / .NET'));
});

test('une offre vue deux fois reste unique et garde le meilleur', async () => {
  const cx = await ouvrir(PROFIL);
  await ranger(cx, [...site([recue({ source: 'Remotive', eligible: 'non', lieu: 'US' })], 'Remotive'), ...site([recue({ titre: 'Data Engineer | Remote' })])]);
  await ranger(cx, site([recue({ entreprise: 'Fermée', eligible: 'non' })]));
  const s = (await synchro(cx))!;
  assert.equal(s.offres.length, 1);
  assert.equal(s.offres[0].eligible, 'oui');
  assert.equal(s.offres[0].description, ANNONCE);
  assert.deepEqual(s.offres[0].liens.map((l) => l.source), ['Himalayas', 'Remotive']);
  // Une annonce complétée est notée de nouveau.
  await ranger(cx, site([recue({ description: `${ANNONCE}\n8+ years of experience required` })]));
  assert.ok((await synchro(cx))!.offres[0].score.total <= 55);
});

test('un site en panne ne fait pas oublier sa dernière lecture', async () => {
  const cx = await ouvrir(PROFIL);
  await ranger(cx, site([recue()]));
  const lu = await dejaLu(cx);
  await ranger(cx, [{ source: 'Himalayas', offres: [], erreur: 'Réponse 500' }]);
  assert.deepEqual(Object.keys(await dejaLu(cx)), Object.keys(lu));
  const s = (await synchro(cx))!;
  assert.equal(s.sources[0].erreur, 'Réponse 500');
  assert.ok(s.faite_le && s.offres.length === 1);
});

test('expirées, échantillon fixe et notes', async () => {
  const cx = await ouvrir(PROFIL);
  await ranger(cx, site(Array.from({ length: 70 }, (_, i) => recue({ entreprise: `Société ${i}`, titre: i < 40 ? 'Data Engineer' : 'QA Engineer' }))));
  await ranger(cx, site([recue({ entreprise: 'Finie', fin_annonce: dans(-1) })]));
  const avant = (await synchro(cx))!;
  assert.equal(avant.offres.length, 70);
  assert.equal(avant.a_noter.length, 50);
  await ranger(cx, site([recue({ entreprise: 'Nouvelle' })]));
  const id = avant.a_noter[0];
  await retour(cx, id, true);
  await cx.runAsync('UPDATE offre SET fin_annonce = ? WHERE id = ?', [dans(-1), id]);
  const apres = (await synchro(cx))!;
  assert.deepEqual([...apres.a_noter].sort(), [...avant.a_noter].sort());
  assert.equal(apres.a_noter.at(-1), id);
  const mesure = mesurer(apres.offres.filter((o) => apres.a_noter.includes(o.id)));
  assert.deepEqual([mesure.total, mesure.notees, mesure.pertinentes], [50, 1, 1]);
  await retour(cx, id, null);
  assert.equal((await synchro(cx))!.a_noter.length, 49); // Sans note, une offre expirée ne compte plus.
});

test('ajout manuel et profil modifié', async () => {
  const cx = await ouvrir(PROFIL);
  const id = await ajouter(cx, { titre: 'Data Engineer', entreprise: 'Locale', url: 'https://exemple.test/x', lieu: 'Antananarivo', texte: `${ANNONCE}\nDate limite : 15 janvier 2099` });
  let s = (await synchro(cx))!;
  assert.equal(s.offres[0].id, id);
  assert.equal(s.offres[0].echeance, '2099-01-15T23:59:00Z');
  assert.equal(s.profil.personnel, false);
  const avant = s.offres[0].score.total;
  await modifierProfil(cx, { annees: 2, competences: { Git: 'Utilisé en équipe' }, cibles: ['Data Engineer'] });
  s = (await synchro(cx))!;
  assert.ok(s.offres[0].score.total < avant && s.profil.personnel);
  assert.deepEqual(s.profil.cibles.filter((c) => c.active).map((c) => c.nom), ['Data Engineer']);
  await assert.rejects(modifierProfil(cx, { annees: 2, competences: { Git: 'x' }, cibles: [] }));
});

const REPONSE = 'OBJET\nCandidature au poste\n\n**MAIL :**\nBonjour,\nVoici ma candidature.\n\n## LETTRE\nMadame, Monsieur,\n\nJe connais dbt.';

test('candidature : rédiger, modifier, envoyer, suivre', async () => {
  const cx = await ouvrir(PROFIL);
  await ranger(cx, site([recue({ description: `${ANNONCE}\nContact: jobs@acme.test` })]));
  const id = (await synchro(cx))!.offres[0].id;
  await modifierCv(cx, 'Data Engineer', { texte: 'Pipeline dbt. moi@exemple.test +261 34 00 000 00', fichier: { nom: 'cv.pdf', contenu: 'JVBERi0=' } });
  await modifierIdentite(cx, { nom: 'Prénom NOM', telephone: '+261 34 00 000 00', email: 'moi@exemple.test', liens: [] });
  const demande = await preparerRedaction(cx, id, { langue: 'fr', ton: 'naturel', longueur: 'courte' });
  assert.ok(demande.includes('Pipeline dbt.') && demande.includes('en français') && demande.includes('Terraform'));
  assert.ok(!demande.includes('moi@exemple.test') && !demande.includes('+261'));
  await assert.rejects(preparerModification(cx, id, 'plus court'));
  await assert.rejects(collerRedaction(cx, id, 'Bonjour'));
  await collerRedaction(cx, id, REPONSE);
  let a = await atelier(cx, id);
  assert.deepEqual([a.versions[0].objet, a.versions[0].mail], ['Candidature au poste', 'Bonjour,\nVoici ma candidature.']);
  assert.deepEqual([a.adresses, a.cv, a.controles], [['jobs@acme.test'], { nom: 'cv.pdf', fichier: true, texte: true }, []]);

  assert.ok((await preparerModification(cx, id, 'plus court')).includes('Je connais dbt.'));
  await collerModification(cx, id, 'plus court', `J'ai raccourci.\n\n${REPONSE.replace('Je connais dbt.', 'Je connais Kafka depuis 9 ans.')}`);
  a = await atelier(cx, id);
  assert.equal(a.messages[0].reponse, "J'ai raccourci.");
  assert.equal(a.versions.length, 1); // Rien ne change sans accord.
  await decider(cx, id, a.messages[0].id, true);
  await assert.rejects(decider(cx, id, a.messages[0].id, true));
  a = await atelier(cx, id);
  assert.equal(a.versions[0].origine, 'chat');
  assert.equal(a.controles.length, 2); // Kafka et 9 : absents du profil.

  await envoiCommence(cx, id, 'jobs@acme.test');
  await assert.rejects(retirer(cx, id));
  await changerEtat(cx, id, 'a_postuler');
  assert.equal((await suivi(cx))[0].envoi, '');
  await changerEtat(cx, id, 'envoyee');
  const [c] = await suivi(cx);
  assert.ok(c.envoi === 'fait' && c.envoyee_le && Date.parse(c.relance_le!) > Date.now() + 6 * 24 * 3600 * 1000);
  await changerEtat(cx, id, 'entretien');
  assert.equal((await suivi(cx))[0].relance_le, null);
});

test('textes : contrôles et lettre', () => {
  const v = { objet: 'Poste', mail: 'Bonjour [Nom],', lettre: 'J’ai traité 5 000 lignes.\n\n<b>Fin</b>' };
  const preuves = sources(PROFIL, 'Traitement de 5,000 lignes');
  assert.deepEqual(signaler(v, preuves, PROFIL, ''), ['Passage à compléter : [Nom]']);
  assert.throws(() => lireReponse('OBJET\nx\nMAIL\ny'));
  assert.ok(lettreHtml(PROFIL, 'A & B', v).includes('&lt;b&gt;Fin') && lettreHtml(PROFIL, 'A & B', v).includes('A &amp; B'));
  assert.equal(nomLettre({ ...PROFIL, identite: { nom: 'Prénom NOM' } }), 'Lettre_Prénom_NOM.pdf');
});

test('la sauvegarde rend exactement les mêmes données', async () => {
  const cx = await ouvrir(PROFIL);
  await ranger(cx, site([recue(), recue({ entreprise: 'Autre' })]));
  const [o] = (await synchro(cx))!.offres;
  await retour(cx, o.id, true);
  await ajouterVersion(cx, o.id, { objet: 'a', mail: 'b', lettre: 'c' }, 'toi');
  await modifierCv(cx, 'Data Engineer', { texte: 'Mon CV', fichier: { nom: 'cv.pdf', contenu: 'JVBERi0=' } });
  const fichier = JSON.stringify(await sauvegarder(cx));
  const autre = await ouvrir();
  assert.equal(await synchro(autre), null);
  await restaurer(autre, lireSauvegarde(fichier));
  assert.deepEqual((await sauvegarder(autre)).tables, (await sauvegarder(cx)).tables);
  assert.deepEqual((await synchro(autre))!.offres, (await synchro(cx))!.offres);

  for (const t of ['', '{}', '[]', 'null', fichier.replace('workflow-emploi', 'autre')]) assert.throws(() => lireSauvegarde(t), /mes-donnees-emploi/);
  // Un fichier abîmé laisse les données en place.
  const abime = lireSauvegarde(fichier);
  abime.tables.retour.push([99999, 1, 'x']);
  await assert.rejects(restaurer(autre, abime));
  assert.equal((await synchro(autre))!.offres.length, 2);
});
