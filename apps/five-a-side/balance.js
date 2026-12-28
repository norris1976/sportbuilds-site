// Five-a-side team picker: parse names, balance teams, format copy.
// Pure functions, no DOM. Used by the page and by test/five-a-side.test.mjs.

export const STORAGE_KEY = 'sportbuilds.five-a-side.v1';
export const DEFAULT_RATING = 3;
export const MIN_TEAMS = 2;
export const MAX_TEAMS = 4;
export const MIN_TEAM_SIZE = 1;
export const MAX_TEAM_SIZE = 11;
export const MAX_NAME = 40;
export const MAX_PLAYERS = 44;
export const TEAM_LABELS = ['Bibs', 'Non-bibs', 'Blue bibs', 'Yellow bibs'];

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function clampRating(n) {
  // Number('') and Number(null) are 0, which would otherwise clamp to 1.
  if (n === '' || n === null || n === undefined) return DEFAULT_RATING;
  if (typeof n === 'string' && n.trim() === '') return DEFAULT_RATING;
  const v = Number(n);
  if (!Number.isFinite(v)) return DEFAULT_RATING;
  return Math.min(5, Math.max(1, Math.round(v)));
}

export function clampTeamSize(n) {
  if (n === '' || n === null || n === undefined) return 5;
  if (typeof n === 'string' && n.trim() === '') return 5;
  const v = Number(n);
  if (!Number.isFinite(v)) return 5;
  return Math.min(MAX_TEAM_SIZE, Math.max(MIN_TEAM_SIZE, Math.round(v)));
}

export function parsePlayerList(text) {
  const players = [];
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const name = raw.trim().slice(0, MAX_NAME);
    if (!name) continue;
    players.push({ name, rating: DEFAULT_RATING, keeper: false });
    if (players.length >= MAX_PLAYERS) break;
  }
  return players;
}

export function mergePlayers(parsed, previous) {
  const unused = previous.map((p, i) => ({ ...p, i, used: false }));
  return parsed.map((p) => {
    const hit = unused.find((q) => !q.used && q.name === p.name);
    if (!hit) return { name: p.name, rating: DEFAULT_RATING, keeper: false };
    hit.used = true;
    return { name: p.name, rating: clampRating(hit.rating), keeper: !!hit.keeper };
  });
}

function shuffle(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function teamTotal(team) {
  return team.reduce((s, p) => s + p.rating, 0);
}

function keeperCount(team) {
  return team.filter((p) => p.keeper).length;
}

function imbalance(teams) {
  const totals = teams.map(teamTotal);
  return Math.max(...totals) - Math.min(...totals);
}

function keeperSpreadScore(teams) {
  // Higher is better: more teams with a keeper, then fewer teams with two or more.
  const withKeeper = teams.filter((t) => keeperCount(t) > 0).length;
  const extras = teams.reduce((s, t) => s + Math.max(0, keeperCount(t) - 1), 0);
  return withKeeper * 10 - extras;
}

function targetSizes(playing, teamCount, teamSize) {
  const sizes = Array(teamCount).fill(0);
  for (let i = 0; i < playing; i++) {
    let best = 0;
    for (let t = 1; t < teamCount; t++) {
      if (sizes[t] < sizes[best] && sizes[t] < teamSize) best = t;
      else if (sizes[best] >= teamSize && sizes[t] < teamSize) best = t;
    }
    if (sizes[best] >= teamSize) break;
    sizes[best]++;
  }
  return sizes;
}

function chooseSitOuts(players, sitCount, rng) {
  if (sitCount <= 0) return { playing: players.slice(), sitting: [] };
  const shuffled = shuffle(players, rng);
  const keepers = shuffled.filter((p) => p.keeper);
  const others = shuffled.filter((p) => !p.keeper);
  const sitting = [];
  // Prefer sitting outfield players so keepers stay available for the teams.
  for (const p of others) {
    if (sitting.length >= sitCount) break;
    sitting.push(p);
  }
  for (const p of keepers) {
    if (sitting.length >= sitCount) break;
    sitting.push(p);
  }
  const sitIds = new Set(sitting.map((p) => p.id));
  return { playing: players.filter((p) => !sitIds.has(p.id)), sitting };
}

function assignKeepers(keepers, teams, sizes, rng) {
  const remaining = [];
  const order = shuffle(keepers, rng);
  const teamOrder = shuffle(teams.map((_, i) => i), rng);
  for (const k of order) {
    let placed = false;
    // First pass: teams that still need a keeper and have a free slot.
    const need = teamOrder.filter((i) => keeperCount(teams[i]) === 0 && teams[i].length < sizes[i]);
    if (need.length) {
      teams[need[0]].push(k);
      placed = true;
    } else {
      const space = teamOrder.filter((i) => teams[i].length < sizes[i]);
      space.sort((a, b) => keeperCount(teams[a]) - keeperCount(teams[b]) || teamTotal(teams[a]) - teamTotal(teams[b]));
      if (space.length) {
        teams[space[0]].push(k);
        placed = true;
      }
    }
    if (!placed) remaining.push(k);
  }
  return remaining;
}

function assignOutfield(players, teams, sizes, rng) {
  const ranked = shuffle(players, rng).sort((a, b) => b.rating - a.rating);
  for (const p of ranked) {
    const open = teams.map((t, i) => i).filter((i) => teams[i].length < sizes[i]);
    if (!open.length) break;
    open.sort((a, b) => teamTotal(teams[a]) - teamTotal(teams[b]) || teams[a].length - teams[b].length);
    const bestTotal = teamTotal(teams[open[0]]);
    const tied = open.filter((i) => teamTotal(teams[i]) === bestTotal);
    const pick = tied[Math.floor(rng() * tied.length)];
    teams[pick].push(p);
  }
}

function improve(teams, rng) {
  let changed = true;
  let guard = 0;
  while (changed && guard++ < 80) {
    changed = false;
    const pairs = [];
    for (let a = 0; a < teams.length; a++) {
      for (let b = a + 1; b < teams.length; b++) pairs.push([a, b]);
    }
    shuffle(pairs, rng);
    for (const [a, b] of pairs) {
      for (let i = 0; i < teams[a].length; i++) {
        for (let j = 0; j < teams[b].length; j++) {
          const pa = teams[a][i];
          const pb = teams[b][j];
          teams[a][i] = pb;
          teams[b][j] = pa;
          const nextImb = imbalance(teams);
          const nextKeep = keeperSpreadScore(teams);
          teams[a][i] = pa;
          teams[b][j] = pb;
          const curImb = imbalance(teams);
          const curKeep = keeperSpreadScore(teams);
          const better = nextKeep > curKeep || (nextKeep === curKeep && nextImb < curImb);
          if (better) {
            teams[a][i] = pb;
            teams[b][j] = pa;
            changed = true;
          }
        }
      }
    }
  }
}

function withIds(players) {
  return players.map((p, i) => ({
    id: i,
    name: String(p.name ?? '').trim().slice(0, MAX_NAME),
    rating: clampRating(p.rating),
    keeper: !!p.keeper,
  })).filter((p) => p.name);
}

export function pickTeams(rawPlayers, options = {}) {
  const teamCount = Math.min(MAX_TEAMS, Math.max(MIN_TEAMS, Math.round(Number(options.teamCount) || 2)));
  const teamSize = clampTeamSize(options.teamSize);
  const seed = Number.isFinite(Number(options.seed)) ? Number(options.seed) >>> 0 : 1;
  const rng = mulberry32(seed);
  const players = withIds(rawPlayers ?? []);

  if (players.length === 0) {
    return { ok: false, error: 'Add at least two players to pick teams.', teams: [], sitting: [], seed, teamCount, teamSize };
  }
  if (players.length === 1) {
    return { ok: false, error: 'Add at least two players to pick teams.', teams: [], sitting: [], seed, teamCount, teamSize, players };
  }

  const capacity = teamCount * teamSize;
  const playingCount = Math.min(players.length, capacity);
  const sitCount = players.length - playingCount;
  const { playing, sitting } = chooseSitOuts(players, sitCount, rng);
  const sizes = targetSizes(playing.length, teamCount, teamSize);
  const teams = Array.from({ length: teamCount }, () => []);

  const keepers = playing.filter((p) => p.keeper);
  const outfield = playing.filter((p) => !p.keeper);
  const leftoverKeepers = assignKeepers(keepers, teams, sizes, rng);
  assignOutfield(outfield.concat(leftoverKeepers), teams, sizes, rng);
  improve(teams, rng);

  const summaries = teams.map((members, i) => {
    const total = teamTotal(members);
    const count = members.length;
    return {
      label: TEAM_LABELS[i] ?? `Team ${i + 1}`,
      members,
      total,
      average: count ? total / count : 0,
      count,
      keepers: keeperCount(members),
    };
  });
  const totals = summaries.map((t) => t.total);
  const difference = totals.length ? Math.max(...totals) - Math.min(...totals) : 0;

  return {
    ok: true,
    error: '',
    teams: summaries,
    sitting,
    difference,
    seed,
    teamCount,
    teamSize,
    warning: playingCount < teamCount
      ? 'There are fewer players than teams, so some teams are empty.'
      : (sitCount ? `${sitCount} player${sitCount === 1 ? '' : 's'} sitting out this time.` : ''),
  };
}

export function formatWhatsApp(result) {
  if (!result?.ok) return '';
  const lines = ['Five-a-side teams', ''];
  for (const team of result.teams) {
    const avg = team.count ? team.average.toFixed(1) : '0.0';
    lines.push(`${team.label} (total ${team.total}, avg ${avg})`);
    for (const p of team.members) {
      lines.push(`- ${p.name}${p.keeper ? ' (GK)' : ''}`);
    }
    lines.push('');
  }
  if (result.sitting.length) {
    lines.push('Sitting out');
    for (const p of result.sitting) lines.push(`- ${p.name}${p.keeper ? ' (GK)' : ''}`);
    lines.push('');
  }
  lines.push(`Difference between teams: ${result.difference}`);
  return lines.join('\n').trim() + '\n';
}

export function formatTeamsHtml(result) {
  if (!result?.ok) return '';
  const parts = [];
  for (const team of result.teams) {
    parts.push(`<section class="team"><h3>${escapeHtml(team.label)}</h3><ul>`);
    for (const p of team.members) {
      parts.push(`<li>${escapeHtml(p.name)}${p.keeper ? ' (GK)' : ''}</li>`);
    }
    parts.push('</ul></section>');
  }
  return parts.join('');
}
