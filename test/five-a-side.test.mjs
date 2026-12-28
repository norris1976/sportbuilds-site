// Unit tests for the Five-a-side Team Picker balancing algorithm.
import assert from 'node:assert/strict';
import {
  pickTeams, parsePlayerList, mergePlayers, escapeHtml, formatTeamsHtml, formatWhatsApp, mulberry32, DEFAULT_RATING, clampRating, clampTeamSize,
} from '../apps/five-a-side/balance.js';

let passed = 0;
const t = (name, fn) => { try { fn(); passed++; console.log('ok  ', name); } catch (e) { console.error('FAIL', name, '\n    ', e.message); process.exitCode = 1; } };

const P = (name, rating = 3, keeper = false) => ({ name, rating, keeper });

t('seeded RNG is deterministic', () => {
  const a = mulberry32(42); const b = mulberry32(42);
  assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
  assert.notEqual(mulberry32(1)(), mulberry32(2)());
});

t('same seed and players give the same teams', () => {
  const players = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'].map((n, i) => P(n, (i % 5) + 1, i < 2));
  const x = pickTeams(players, { teamCount: 2, teamSize: 5, seed: 7 });
  const y = pickTeams(players, { teamCount: 2, teamSize: 5, seed: 7 });
  assert.equal(x.ok, true);
  assert.deepEqual(x.teams.map((tm) => tm.members.map((p) => p.name)), y.teams.map((tm) => tm.members.map((p) => p.name)));
});

t('reshuffle with a new seed can change a tied split', () => {
  const players = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'].map((n) => P(n, 3));
  const seen = new Set();
  for (let seed = 1; seed <= 20; seed++) {
    const r = pickTeams(players, { teamCount: 2, teamSize: 5, seed });
    seen.add(r.teams.map((tm) => tm.members.map((p) => p.name).sort().join(',')).sort().join('|'));
  }
  assert.ok(seen.size > 1, 'expected more than one fair split across seeds, got ' + seen.size);
});

t('keepers are spread one per team when there are enough teams', () => {
  const players = [
    P('K1', 3, true), P('K2', 3, true),
    P('A', 4), P('B', 2), P('C', 5), P('D', 1), P('E', 3), P('F', 3), P('G', 4), P('H', 2),
  ];
  const r = pickTeams(players, { teamCount: 2, teamSize: 5, seed: 3 });
  assert.equal(r.ok, true);
  assert.equal(r.teams[0].keepers, 1);
  assert.equal(r.teams[1].keepers, 1);
});

t('three keepers and two teams: no team is left without a keeper if possible', () => {
  const players = [
    P('K1', 3, true), P('K2', 4, true), P('K3', 2, true),
    P('A', 3), P('B', 3), P('C', 3), P('D', 3), P('E', 3), P('F', 3), P('G', 3),
  ];
  const r = pickTeams(players, { teamCount: 2, teamSize: 5, seed: 9 });
  assert.ok(r.teams.every((tm) => tm.keepers >= 1));
  assert.equal(r.teams[0].keepers + r.teams[1].keepers, 3);
});

t('odd numbers: 11 players, 2 teams, size 6 gives 6 and 5', () => {
  const players = Array.from({ length: 11 }, (_, i) => P('P' + i, 3));
  const r = pickTeams(players, { teamCount: 2, teamSize: 6, seed: 1 });
  const counts = r.teams.map((tm) => tm.count).sort((a, b) => b - a);
  assert.deepEqual(counts, [6, 5]);
  assert.equal(r.sitting.length, 0);
});

t('odd numbers: 11 players, 2 teams of 5, one sits out', () => {
  const players = Array.from({ length: 11 }, (_, i) => P('P' + i, 3, i === 0));
  const r = pickTeams(players, { teamCount: 2, teamSize: 5, seed: 4 });
  assert.equal(r.sitting.length, 1);
  assert.equal(r.teams[0].count + r.teams[1].count, 10);
  assert.equal(r.sitting[0].keeper, false, 'outfield player sits before the keeper');
});

t('rating difference is minimal on a known split', () => {
  const players = [5, 5, 5, 5, 1, 1, 1, 1].map((rating, i) => P('P' + i, rating));
  const r = pickTeams(players, { teamCount: 2, teamSize: 4, seed: 11 });
  assert.equal(r.difference, 0);
  assert.deepEqual(r.teams.map((tm) => tm.total).sort(), [12, 12]);
});

t('two strong players are not stacked on the same team', () => {
  const players = [5, 5, 1, 1, 3, 3, 3, 3, 2, 2].map((rating, i) => P('P' + i, rating));
  const r = pickTeams(players, { teamCount: 2, teamSize: 5, seed: 2 });
  assert.ok(r.difference <= 1, 'difference ' + r.difference);
});

t('empty and 1-player lists are rejected without throwing', () => {
  const empty = pickTeams([], { seed: 1 });
  assert.equal(empty.ok, false); assert.match(empty.error, /two players/);
  const one = pickTeams([P('Solo')], { seed: 1 });
  assert.equal(one.ok, false); assert.match(one.error, /two players/);
});

t('parsePlayerList takes one name per line and ignores blanks', () => {
  const list = parsePlayerList('  Alex \n\nSam\nJordan  ');
  assert.deepEqual(list.map((p) => p.name), ['Alex', 'Sam', 'Jordan']);
  assert.ok(list.every((p) => p.rating === DEFAULT_RATING && p.keeper === false));
});

t('mergePlayers keeps ratings and keeper marks for names that stay', () => {
  const prev = [{ name: 'Alex', rating: 5, keeper: true }, { name: 'Sam', rating: 2, keeper: false }];
  const next = mergePlayers(parsePlayerList('Sam\nJordan'), prev);
  assert.equal(next[0].rating, 2); assert.equal(next[0].keeper, false);
  assert.equal(next[1].name, 'Jordan'); assert.equal(next[1].rating, DEFAULT_RATING);
});

t('blank, null, undefined and NaN ratings count as 3, not 1', () => {
  assert.equal(clampRating(''), DEFAULT_RATING);
  assert.equal(clampRating('   '), DEFAULT_RATING);
  assert.equal(clampRating(null), DEFAULT_RATING);
  assert.equal(clampRating(undefined), DEFAULT_RATING);
  assert.equal(clampRating(NaN), DEFAULT_RATING);
  assert.equal(clampRating('nope'), DEFAULT_RATING);
  assert.equal(clampRating(0), 1);
  assert.equal(clampRating(9), 5);
  const merged = mergePlayers(parsePlayerList('Alex'), [{ name: 'Alex', rating: '', keeper: false }]);
  assert.equal(merged[0].rating, DEFAULT_RATING);
  const picked = pickTeams([{ name: 'Alex', rating: '' }, { name: 'Sam', rating: null }], { seed: 1, teamCount: 2, teamSize: 1 });
  assert.equal(picked.ok, true);
  assert.ok(picked.teams.every((tm) => tm.members.every((p) => p.rating === DEFAULT_RATING)));
});

t('team size 0 and 99 clamp to 1 and 11', () => {
  assert.equal(clampTeamSize(0), 1);
  assert.equal(clampTeamSize(99), 11);
  assert.equal(clampTeamSize(''), 5);
  assert.equal(clampTeamSize(5), 5);
  const low = pickTeams([P('A'), P('B'), P('C'), P('D')], { teamCount: 2, teamSize: 0, seed: 1 });
  assert.equal(low.teamSize, 1);
  assert.equal(low.teams[0].count + low.teams[1].count, 2);
  const high = pickTeams(Array.from({ length: 12 }, (_, i) => P('P' + i)), { teamCount: 2, teamSize: 99, seed: 1 });
  assert.equal(high.teamSize, 11);
  assert.equal(high.teams[0].count + high.teams[1].count, 12);
});

t('HTML-escaping of player names (no XSS via names)', () => {
  const nasty = '<img src=x onerror=alert(1)>';
  assert.equal(escapeHtml(nasty), '&lt;img src=x onerror=alert(1)&gt;');
  assert.equal(escapeHtml('A & B "C"'), 'A &amp; B &quot;C&quot;');
  const r = pickTeams([P(nasty, 4), P('Safe', 3), P('Pat', 2), P('Lee', 5)], { teamCount: 2, teamSize: 2, seed: 1 });
  const html = formatTeamsHtml(r);
  assert.doesNotMatch(html, /<img /);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  const wa = formatWhatsApp(r);
  assert.match(wa, /Bibs/); assert.match(wa, /Non-bibs/);
  assert.ok(wa.includes(nasty), 'plain-text copy keeps the typed name');
});

t('WhatsApp copy includes totals, averages and the difference', () => {
  const r = pickTeams([P('A', 5), P('B', 1), P('C', 4), P('D', 2)], { teamCount: 2, teamSize: 2, seed: 1 });
  const wa = formatWhatsApp(r);
  assert.match(wa, /total /); assert.match(wa, /avg /); assert.match(wa, /Difference between teams:/);
});

console.log(`\n${passed} passed`);
