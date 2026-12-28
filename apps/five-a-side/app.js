import {
  STORAGE_KEY, DEFAULT_RATING, parsePlayerList, mergePlayers, pickTeams, formatWhatsApp, clampRating, clampTeamSize,
} from './balance.js';

const $ = (id) => document.getElementById(id);
const namesEl = $('names');
const rowsEl = $('player-rows');
const editorEl = $('player-editor');
const form = $('picker');
const formMsg = $('form-msg');
const results = $('results');
const live = $('results-live');
const cards = $('team-cards');
const diffLine = $('diff-line');
const waText = $('wa-text');
const copyStatus = $('copy-status');
const clearStatus = $('clear-status');
const teamCountEl = $('team-count');
const teamSizeEl = $('team-size');
const teamSizeMsg = $('team-size-msg');
const reshuffleBtn = $('reshuffle');

const EXAMPLE = ['Alex', 'Sam', 'Jordan', 'Riley', 'Casey', 'Morgan', 'Jamie', 'Quinn', 'Taylor', 'Avery'].join('\n');

let players = [];
let seed = 1;
let lastResult = null;

function showMsg(el, text, kind) {
  el.hidden = !text;
  el.textContent = text || '';
  if (kind) el.className = 'msg ' + kind;
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      names: namesEl.value,
      players,
      teamCount: Number(teamCountEl.value),
      teamSize: Number(teamSizeEl.value),
      seed,
    }));
  } catch { /* private mode or quota: the tool still works for this visit */ }
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (typeof data.names === 'string') namesEl.value = data.names;
    if (Array.isArray(data.players)) players = data.players;
    if (data.teamCount) teamCountEl.value = String(data.teamCount);
    if (data.teamSize) teamSizeEl.value = String(data.teamSize);
    if (Number.isFinite(data.seed)) seed = data.seed;
  } catch { /* ignore a corrupt save */ }
}

function renderEditor() {
  rowsEl.replaceChildren();
  editorEl.hidden = players.length === 0;
  players.forEach((p, i) => {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.className = 'player-name';
    name.textContent = p.name;

    const ratingLabel = document.createElement('label');
    ratingLabel.className = 'rating-label';
    const ratingId = 'rating-' + i;
    ratingLabel.htmlFor = ratingId;
    ratingLabel.append('Rating ');
    const sel = document.createElement('select');
    sel.id = ratingId;
    sel.setAttribute('aria-label', 'Rating for ' + p.name);
    for (let n = 1; n <= 5; n++) {
      const opt = document.createElement('option');
      opt.value = String(n);
      opt.textContent = String(n);
      if (n === clampRating(p.rating)) opt.selected = true;
      sel.append(opt);
    }
    sel.addEventListener('change', () => { players[i].rating = clampRating(sel.value); save(); });
    ratingLabel.append(sel);

    const gkLabel = document.createElement('label');
    gkLabel.className = 'gk-label';
    const gk = document.createElement('input');
    gk.type = 'checkbox';
    gk.checked = !!p.keeper;
    gk.setAttribute('aria-label', p.name + ' is a goalkeeper');
    gk.addEventListener('change', () => { players[i].keeper = gk.checked; save(); });
    gkLabel.append(gk, document.createTextNode(' GK'));

    li.append(name, ratingLabel, gkLabel);
    rowsEl.append(li);
  });
}

function applyTeamSize() {
  const raw = teamSizeEl.value;
  const clamped = clampTeamSize(raw);
  const n = Number(raw);
  const outOfRange = raw === '' || !Number.isFinite(n) || n < 1 || n > 11 || Math.round(n) !== n;
  teamSizeEl.value = String(clamped);
  if (outOfRange) {
    teamSizeMsg.hidden = false;
    teamSizeMsg.textContent = 'Team size must be from 1 to 11. Using ' + clamped + '.';
  } else {
    teamSizeMsg.hidden = true;
    teamSizeMsg.textContent = '';
  }
  return clamped;
}

function applyNames() {
  const parsed = parsePlayerList(namesEl.value);
  players = mergePlayers(parsed, players);
  namesEl.value = players.map((p) => p.name).join('\n');
  renderEditor();
  save();
}

function renderResults(result) {
  cards.replaceChildren();
  if (!result.ok) {
    results.hidden = true;
    showMsg(formMsg, result.error, 'error');
    live.textContent = result.error;
    reshuffleBtn.disabled = true;
    return;
  }
  showMsg(formMsg, '', '');
  results.hidden = false;
  reshuffleBtn.disabled = false;
  for (const team of result.teams) {
    const article = document.createElement('article');
    article.className = 'team-card';
    const h = document.createElement('h3');
    h.textContent = team.label;
    const meta = document.createElement('p');
    meta.className = 'team-meta';
    meta.textContent = `${team.count} player${team.count === 1 ? '' : 's'} · total ${team.total} · avg ${team.count ? team.average.toFixed(1) : '0.0'}`;
    const ul = document.createElement('ul');
    for (const p of team.members) {
      const li = document.createElement('li');
      li.textContent = p.name + (p.keeper ? ' (GK)' : '') + ' · ' + p.rating;
      ul.append(li);
    }
    article.append(h, meta, ul);
    cards.append(article);
  }
  if (result.sitting.length) {
    const article = document.createElement('article');
    article.className = 'team-card sitting';
    const h = document.createElement('h3');
    h.textContent = 'Sitting out';
    const ul = document.createElement('ul');
    for (const p of result.sitting) {
      const li = document.createElement('li');
      li.textContent = p.name + (p.keeper ? ' (GK)' : '');
      ul.append(li);
    }
    article.append(h, ul);
    cards.append(article);
  }
  diffLine.textContent = 'Difference between teams: ' + result.difference;
  const text = formatWhatsApp(result);
  waText.value = text;
  live.textContent = result.teams.map((t) => t.label + ': ' + t.members.map((p) => p.name).join(', ')).join('. ')
    + '. ' + (result.warning ? result.warning + ' ' : '')
    + 'Difference ' + result.difference + '.';
}

function runPick(nextSeed) {
  applyNames();
  const teamSize = applyTeamSize();
  seed = nextSeed;
  lastResult = pickTeams(players, {
    teamCount: Number(teamCountEl.value),
    teamSize,
    seed,
  });
  renderResults(lastResult);
  save();
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  runPick(seed || 1);
});
$('apply-names').addEventListener('click', () => { applyNames(); showMsg(formMsg, '', ''); });
$('example').addEventListener('click', () => {
  namesEl.value = EXAMPLE;
  players = parsePlayerList(EXAMPLE).map((p, i) => ({ ...p, rating: DEFAULT_RATING, keeper: i < 2 }));
  namesEl.value = players.map((p) => p.name).join('\n');
  renderEditor();
  save();
});
reshuffleBtn.addEventListener('click', () => runPick((seed + 1) >>> 0 || 1));
teamCountEl.addEventListener('change', save);
teamSizeEl.addEventListener('change', () => { applyTeamSize(); save(); });
namesEl.addEventListener('change', applyNames);

$('copy-wa').addEventListener('click', async () => {
  const text = waText.value;
  if (!text) { copyStatus.textContent = 'Pick teams first.'; return; }
  try {
    await navigator.clipboard.writeText(text);
    copyStatus.textContent = 'Copied. Paste it into WhatsApp.';
  } catch {
    waText.focus();
    waText.select();
    copyStatus.textContent = 'Copy failed. The text is selected so you can copy it yourself.';
  }
});

$('clear-data').addEventListener('click', () => {
  try { localStorage.removeItem(STORAGE_KEY); } catch {}
  namesEl.value = '';
  players = [];
  seed = 1;
  lastResult = null;
  teamCountEl.value = '2';
  teamSizeEl.value = '5';
  teamSizeMsg.hidden = true;
  teamSizeMsg.textContent = '';
  renderEditor();
  results.hidden = true;
  cards.replaceChildren();
  waText.value = '';
  copyStatus.textContent = '';
  live.textContent = '';
  showMsg(formMsg, '', '');
  reshuffleBtn.disabled = true;
  clearStatus.textContent = 'Saved data cleared from this device.';
});

load();
applyTeamSize();
if (namesEl.value) applyNames();
else renderEditor();
