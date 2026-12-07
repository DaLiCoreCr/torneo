/* Núcleo: datos, reglas del juego, estadísticas y posiciones.
   Capa de almacenamiento = localStorage (prototipo). Para Firebase solo se reemplaza el bloque "Store". */
(function (w) {
  'use strict';

  /* Versión con la que se cargó este archivo (?v=NN): se usa también para cargar js/store-firebase.js, así nunca se mezcla un core.js nuevo con un store viejo en caché */
  const SCRIPT_V = (() => { try { const m = /[?&]v=([\w.-]+)/.exec(document.currentScript.src); return m ? m[1] : ''; } catch (e) { return ''; } })();

  const KEY = 'torneo.v1';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = p => p + Math.random().toString(36).slice(2, 8);

  const DEFAULT_CONFIG = {
    name: 'Torneo interno Hoopz',
    categories: [
      { id: 'u12', name: 'U12' },
      { id: 'plus12', name: 'Plus 12' }
    ],
    rules: { periods: 4, minutes: 8, otMinutes: 5, foulsOut: 5, bonusFouls: 5, timeouts: 4, onCourt: 5, ptsWin: 3, ptsDraw: 2, ptsLoss: 1, forfeitWin: 20, forfeitLoss: 0 },
    refreshSec: 15
  };

  /* lvl = nivel mínimo de captura: 0 básico, 1 intermedio, 2 completo */
  const ACTIONS = {
    P1: { l: '+1', name: 'Tiro libre anotado', pts: 1, lvl: 0, k: 'score' },
    P2: { l: '+2', name: 'Tiro de 2 anotado', pts: 2, lvl: 0, k: 'score' },
    P3: { l: '+3', name: 'Triple anotado', pts: 3, lvl: 0, k: 'score' },
    M1: { l: 'Falla TL', name: 'Tiro libre fallado', lvl: 1, k: 'miss' },
    M2: { l: 'Falla 2', name: 'Tiro de 2 fallado', lvl: 1, k: 'miss' },
    M3: { l: 'Falla 3', name: 'Triple fallado', lvl: 1, k: 'miss' },
    OREB: { l: 'Reb. ofensivo', name: 'Rebote ofensivo', lvl: 1, k: 'stat' },
    DREB: { l: 'Reb. defensivo', name: 'Rebote defensivo', lvl: 1, k: 'stat' },
    AST: { l: 'Asistencia', name: 'Asistencia', lvl: 1, k: 'stat' },
    STL: { l: 'Robo', name: 'Robo de balón', lvl: 1, k: 'stat' },
    BLK: { l: 'Tapón', name: 'Tapón', lvl: 1, k: 'stat' },
    TO: { l: 'Pérdida', name: 'Pérdida de balón', lvl: 1, k: 'stat' },
    FOUL: { l: 'Falta cometida', name: 'Falta cometida', lvl: 0, k: 'foul' },
    FD: { l: 'Falta recibida', name: 'Falta recibida', lvl: 2, k: 'stat' },
    TMO: { l: 'Tiempo muerto', name: 'Tiempo muerto', lvl: 0, team: true },
    TF: { l: 'Falta técnica', name: 'Falta técnica', lvl: 0, team: true }, // se anota al equipo (sin jugador) y no cuenta en las colectivas
    SUB_IN: { l: 'Entra', name: 'Entra a cancha', lvl: 0, sub: true },
    SUB_OUT: { l: 'Sale', name: 'Sale a la banca', lvl: 0, sub: true }
  };
  const MODES = ['Básico', 'Intermedio', 'Completo'];

  /* ---------- Store (localStorage) ---------- */
  let state = null;
  const subs = [];

  function readRaw() {
    try { const raw = localStorage.getItem(KEY); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  let backend = null;
  const notify = () => subs.forEach(f => f(state));
  function persist() {
    if (backend) return backend.save(state);
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* sin almacenamiento */ }
  }
  /* Con Firebase configurado se usa la nube; con ?local=1 se usan datos de ejemplo en este navegador */
  function useCloud() {
    try {
      if (/[?&]local=1/.test(location.search)) sessionStorage.setItem('torneo.local', '1');
      if (/[?&]local=0/.test(location.search)) sessionStorage.removeItem('torneo.local');
      return !!w.FIREBASE_CONFIG && sessionStorage.getItem('torneo.local') !== '1';
    } catch (e) { return !!w.FIREBASE_CONFIG; }
  }
  /* load({ live: false }): páginas que no necesitan tiempo real (leen una vez y refrescan cada tanto, para ahorrar lecturas) */
  function load(opts) {
    w.T.live = !(opts && opts.live === false);
    if (useCloud()) {
      const emptyState = () => ({ v: 1, config: JSON.parse(JSON.stringify(DEFAULT_CONFIG)), teams: [], games: [], draft: {} });
      state = emptyState();
      return import(new URL('js/store-firebase.js' + (SCRIPT_V ? '?v=' + SCRIPT_V : ''), document.baseURI).href)
        .then(m => m.connect(w.FIREBASE_CONFIG, {
          DEFAULT_CONFIG,
          setState: s => { state = s; notify(); },
          onError: err => { console.error(err); if (w.UI) w.UI.toast(err.code === 'permission-denied' ? 'Sin permiso para guardar: inicia sesión con un correo autorizado' : 'No se pudo guardar: ' + err.message, 'bad'); }
        }, opts))
        .then(b => { backend = b; w.T.cloud = true; w.T.auth = b.auth; w.T.setStaff = b.setStaff; w.T.watchUsage = b.watchUsage; ['fetchGame', 'watchGame', 'fetchTeams', 'streamAuto'].forEach(k => { if (typeof b[k] === 'function') w.T[k] = b[k]; }); return state; })
        .catch(err => { console.error(err); w.T.offline = true; return state; });
    }
    state = readRaw();
    if (!state) { state = w.Seed.real(JSON.parse(JSON.stringify(DEFAULT_CONFIG))); persist(); }
    state.draft = state.draft || {};
    return Promise.resolve(state);
  }
  function reload() { if (backend) return state; const s = readRaw(); if (s) state = s; return state; }
  function mutate(fn) { fn(state); persist(); subs.forEach(f => f(state)); }
  function subscribe(f) { subs.push(f); }
  function replaceAll(s) { state = s; persist(); if (backend && backend.bumpEpoch) backend.bumpEpoch(); notify(); }
  w.addEventListener('storage', e => {
    if (e.key === KEY && e.newValue) { state = JSON.parse(e.newValue); subs.forEach(f => f(state)); }
  });

  const cfg = () => (state ? state.config : DEFAULT_CONFIG);
  const game = id => state.games.find(g => g.id === id);

  /* ---------- Reloj ---------- */
  /* Minutos por período y de prórroga: se pueden fijar por categoría (config.minutesByCat / otMinutesByCat); si no, valen los generales de rules */
  const byCat = (map, cat, general) => { const v = map && cat != null ? +map[cat] : NaN; return v > 0 ? v : general; };
  const periodMinutes = cat => byCat(cfg().minutesByCat, cat, cfg().rules.minutes);
  const otMinutes = cat => byCat(cfg().otMinutesByCat, cat, cfg().rules.otMinutes);
  const periodLen = (p, cat) => (p <= cfg().rules.periods ? periodMinutes(cat) : otMinutes(cat)) * 60000;
  const periodLabel = p => (p <= cfg().rules.periods ? 'Q' + p : 'OT' + (p - cfg().rules.periods));
  const remaining = (g, now = Date.now()) =>
    g.clock.running ? Math.max(0, g.clock.remainingMs - (now - g.clock.startedAt)) : g.clock.remainingMs;
  function fmtClock(ms) {
    const s = Math.ceil(ms / 1000);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  /* ---------- Partidos ---------- */
  function newGame({ cat, home, away, date, mode }) {
    return {
      id: uid('g'), cat, home, away, date, mode: mode ?? 1, status: 'scheduled',
      clock: { period: 1, running: false, remainingMs: periodLen(1, cat), startedAt: null },
      score: { h: 0, a: 0 }, events: []
    };
  }
  function score(events) {
    const s = { h: 0, a: 0 };
    events.forEach(e => { const a = ACTIONS[e.type]; if (a && a.pts) s[e.team] += a.pts; });
    return s;
  }
  function addEvent(g, ev) {
    g.events.push(Object.assign({ id: uid('e'), p: g.clock.period, c: remaining(g), ts: Date.now() }, ev));
    g.score = score(g.events);
    // Un tiempo muerto o un cambio (p. ej. el quinteto inicial) no inician el partido: solo el reloj o una jugada lo ponen en vivo
    if (g.status === 'scheduled' && ev.type !== 'TMO' && ev.type !== 'TF' && !(ACTIONS[ev.type] && ACTIONS[ev.type].sub)) g.status = 'live';
  }
  /* Un partido en vivo sin jugadas, con el reloj detenido en el primer período, vuelve a "programado" */
  const isUnstarted = g => g.status === 'live' && !g.events.length && !g.clock.running && g.clock.period === 1 && !g.forfeit;
  function resetToScheduled(g) {
    g.status = 'scheduled'; g.score = { h: 0, a: 0 };
    g.clock = { period: 1, running: false, remainingMs: periodLen(1, g.cat), startedAt: null };
  }
  function undo(g) {
    const e = g.events.pop(); g.score = score(g.events);
    if (isUnstarted(g) && g.clock.remainingMs === periodLen(1, g.cat)) g.status = 'scheduled';
    return e;
  }
  function startClock(g) {
    if (g.clock.running || g.clock.remainingMs <= 0) return;
    g.clock.running = true; g.clock.startedAt = Date.now();
    if (g.status === 'scheduled') g.status = 'live';
  }
  function pauseClock(g) {
    if (!g.clock.running) return;
    g.clock.remainingMs = remaining(g); g.clock.running = false; g.clock.startedAt = null;
  }
  function setClock(g, ms) {
    g.clock.remainingMs = Math.max(0, ms);
    if (g.clock.running) g.clock.startedAt = Date.now();
  }
  function nextPeriod(g) {
    pauseClock(g); g.clock.period++; g.clock.remainingMs = periodLen(g.clock.period, g.cat);
  }
  function finishGame(g) { pauseClock(g); g.status = 'final'; if (!g.forfeit) g.score = score(g.events); }
  /* Quita la última jugada de un jugador (captura sin tiempos) */
  function removeEvent(g, team, pid, type) {
    for (let i = g.events.length - 1; i >= 0; i--) {
      const e = g.events[i];
      if (e.team === team && e.pid === pid && e.type === type) { g.events.splice(i, 1); g.score = score(g.events); return true; }
    }
    return false;
  }
  /* No presentación: 'side' es el equipo que NO llegó; el otro gana con el marcador definido en Reglas */
  function forfeitGame(g, side, R) {
    const win = R.forfeitWin ?? 20, loss = R.forfeitLoss ?? 0;
    pauseClock(g);
    g.events = []; g.forfeit = side; g.status = 'final';
    g.score = side === 'h' ? { h: loss, a: win } : { h: win, a: loss };
  }
  function clearForfeit(g) { delete g.forfeit; g.status = 'live'; g.score = score(g.events); }

  /* ---------- En cancha, minutos y +/- (se calculan recorriendo los cambios registrados) ---------- */
  const elapsed = (cat, p, c) => { let t = 0; for (let i = 1; i < p; i++) t += periodLen(i, cat); return t + periodLen(p, cat) - c; };
  const hasSubs = g => g.events.some(e => e.type === 'SUB_IN');
  function onCourt(g) {
    const on = { h: new Set(), a: new Set() };
    g.events.forEach(e => {
      if (e.type === 'SUB_IN') on[e.team].add(e.pid);
      else if (e.type === 'SUB_OUT') on[e.team].delete(e.pid);
    });
    return on;
  }
  function minutesPM(g) {
    const out = {}, open = {}, sc = { h: 0, a: 0 };
    const acc = pid => out[pid] || (out[pid] = { ms: 0, pm: 0 });
    const diff = team => sc[team] - sc[team === 'h' ? 'a' : 'h'];
    const close = (pid, t) => {
      const o = open[pid];
      if (!o) return;
      const a = acc(pid);
      a.ms += Math.max(0, t - o.t); a.pm += diff(o.team) - o.diff;
      delete open[pid];
    };
    g.events.forEach(e => {
      const a = ACTIONS[e.type];
      if (a && a.pts) sc[e.team] += a.pts;
      if (e.type === 'SUB_IN' && !open[e.pid]) { open[e.pid] = { t: elapsed(g.cat, e.p, e.c), diff: diff(e.team), team: e.team }; acc(e.pid); }
      else if (e.type === 'SUB_OUT') close(e.pid, elapsed(g.cat, e.p, e.c));
    });
    const now = elapsed(g.cat, g.clock.period, remaining(g));
    Object.keys(open).forEach(pid => close(pid, now));
    return out;
  }

  const teamFouls = (g, team, period) => g.events.filter(e => e.team === team && e.type === 'FOUL' && e.p === period).length;
  const techFouls = (g, team) => g.events.filter(e => e.team === team && e.type === 'TF').length;
  const timeoutsUsed = (g, team) => g.events.filter(e => e.team === team && e.type === 'TMO').length;

  /* ---------- Estadísticas ---------- */
  const blank = () => ({ gp: 0, pts: 0, p1m: 0, p1a: 0, p2m: 0, p2a: 0, p3m: 0, p3a: 0, oreb: 0, dreb: 0, ast: 0, stl: 0, to: 0, blk: 0, pf: 0, fd: 0 });
  function applyEvent(s, t) {
    switch (t) {
      case 'P1': s.pts += 1; s.p1m++; s.p1a++; break;
      case 'P2': s.pts += 2; s.p2m++; s.p2a++; break;
      case 'P3': s.pts += 3; s.p3m++; s.p3a++; break;
      case 'M1': s.p1a++; break;
      case 'M2': s.p2a++; break;
      case 'M3': s.p3a++; break;
      case 'OREB': s.oreb++; break;
      case 'DREB': s.dreb++; break;
      case 'AST': s.ast++; break;
      case 'STL': s.stl++; break;
      case 'TO': s.to++; break;
      case 'BLK': s.blk++; break;
      case 'FOUL': s.pf++; break;
      case 'FD': s.fd++; break;
    }
  }
  function playerStats(events, into) {
    const out = into || {};
    events.forEach(e => { if (e.pid) applyEvent(out[e.pid] || (out[e.pid] = blank()), e.type); });
    return out;
  }
  function derive(s) {
    return Object.assign({}, s, { reb: s.oreb + s.dreb, fgm: s.p2m + s.p3m, fga: s.p2a + s.p3a });
  }
  function sumStats(list) {
    const t = blank();
    list.forEach(s => Object.keys(t).forEach(k => { if (k !== 'gp') t[k] += s[k] || 0; }));
    return t;
  }
  const pct = (m, a) => (a ? Math.round((m / a) * 100) + '%' : '–');

  function playerIndex(S) {
    const idx = {};
    S.teams.forEach(t => t.players.forEach(p => { idx[p.id] = { p, team: t }; }));
    return idx;
  }

  /* Acumulado del torneo por jugador (partidos en vivo y finalizados) */
  function tournamentStats(S, cat) {
    const idx = playerIndex(S);
    const acc = {};
    S.games.filter(g => g.cat === cat && g.status === 'final').forEach(g => {
      const per = playerStats(g.events);
      const mp = hasSubs(g) ? minutesPM(g) : {};
      Object.keys(per).forEach(pid => {
        const a = acc[pid] || (acc[pid] = Object.assign(blank(), { ms: 0, pm: 0, mgp: 0 }));
        a.gp++;
        if (mp[pid]) { a.ms += mp[pid].ms; a.pm += mp[pid].pm; a.mgp++; }
        Object.keys(per[pid]).forEach(k => { if (k !== 'gp') a[k] += per[pid][k]; });
      });
    });
    return Object.keys(acc).filter(pid => idx[pid]).map(pid => Object.assign(derive(acc[pid]), { pid, player: idx[pid].p, team: idx[pid].team }));
  }

  /* ---------- Posiciones ---------- */
  function standings(S, cat) {
    const R = S.config.rules;
    const rows = {};
    S.teams.filter(t => t.cat === cat).forEach(t => { rows[t.id] = { team: t, pj: 0, g: 0, e: 0, p: 0, pf: 0, pc: 0, pts: 0 }; });
    S.games.filter(g => g.cat === cat && !g.stage && g.status === 'final').forEach(g => { // las llaves (semifinal, final) no cuentan en la tabla
      const h = rows[g.home], a = rows[g.away];
      if (!h || !a) return;
      h.pj++; a.pj++;
      const wo = g.forfeit ? (g.forfeit === 'h' ? h : a) : null; // el que no se presentó no suma punto de participación
      h.pf += g.score.h; h.pc += g.score.a; a.pf += g.score.a; a.pc += g.score.h;
      if (g.score.h > g.score.a) { h.g++; a.p++; h.pts += R.ptsWin; a.pts += R.ptsLoss; }
      else if (g.score.h < g.score.a) { a.g++; h.p++; a.pts += R.ptsWin; h.pts += R.ptsLoss; }
      else { h.e++; a.e++; h.pts += R.ptsDraw; a.pts += R.ptsDraw; }
      if (wo) wo.pts -= R.ptsLoss;
    });
    return Object.values(rows).map(r => Object.assign(r, { dif: r.pf - r.pc }))
      .sort((x, y) => y.pts - x.pts || y.dif - x.dif || y.pf - x.pf || x.team.name.localeCompare(y.team.name));
  }

  /* ---------- Sorteo de partidos y llaves ----------
     Fase regular: todos contra todos a una vuelta (partidos sin "stage"). Llaves: games con stage 'sf' (slot 1-2), 'final' o 'third'.
     Las categorías nunca se mezclan. Las llaves se arman con los mejores de la tabla de posiciones. */
  const STAGES = { sf: 'Semifinal', final: 'Final', third: 'Tercer lugar' };
  const shuffleArr = arr => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pad2 = n => String(n).padStart(2, '0');
  const isoLocal = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  const addMin = (iso, m) => (iso ? isoLocal(new Date(new Date(iso).getTime() + m * 60000)) : '');
  const stageName = g => (g.stage === 'sf' ? 'Semifinal ' + g.slot : STAGES[g.stage] || '');
  const leagueGames = (S, cat) => S.games.filter(g => g.cat === cat && !g.stage);
  const playoffGames = (S, cat) => S.games.filter(g => g.cat === cat && g.stage);
  const gameWinner = g => (g.status === 'final' && g.score.h !== g.score.a ? (g.score.h > g.score.a ? g.home : g.away) : null);
  const gameLoser = g => (g.status === 'final' && g.score.h !== g.score.a ? (g.score.h > g.score.a ? g.away : g.home) : null);
  const pushGame = (S, cat, o, date, stage, slot, h, a, extra) => {
    const g = newGame({ cat, home: h, away: a, date: date || '', mode: o.mode ?? 1 });
    g.order = S.games.length;
    if (stage) { g.stage = stage; g.slot = slot; }
    S.games.push(Object.assign(g, extra || {}));
  };
  /* Todos contra todos (método del círculo, orden al azar). o = { start, gapMin, mode }. Devuelve cuántos partidos creó, o -1 si ya hay partidos iniciados */
  function drawLeague(S, cat, o) {
    if (leagueGames(S, cat).some(g => g.status !== 'scheduled')) return -1;
    const ids = shuffleArr(S.teams.filter(t => t.cat === cat).map(t => t.id));
    if (ids.length < 2) return 0;
    S.games = S.games.filter(g => !(g.cat === cat && !g.stage));
    if (ids.length % 2) ids.push(null);
    const n = ids.length;
    let t = o.start, count = 0;
    for (let r = 0; r < n - 1; r++) {
      for (let i = 0; i < n / 2; i++) {
        const a = ids[i], b = ids[n - 1 - i];
        if (!a || !b) continue;
        const flip = Math.random() < 0.5;
        pushGame(S, cat, o, t, null, 0, flip ? a : b, flip ? b : a);
        t = addMin(t, o.gapMin); count++;
      }
      ids.splice(1, 0, ids.pop());
    }
    return count;
  }
  /* Llaves: los n mejores de la tabla (2 = solo final, 4 = semifinales 1.º vs 4.º y 2.º vs 3.º). o = { start, gapMin, mode, n, third } */
  function drawPlayoffs(S, cat, o) {
    if (playoffGames(S, cat).some(g => g.status !== 'scheduled')) return -1;
    const top = standings(S, cat).slice(0, o.n).map(r => r.team.id);
    if (top.length < o.n) return 0;
    S.games = S.games.filter(g => !(g.cat === cat && g.stage));
    const bd = (S.config.bracketDates || {})[cat] || {}; // fechas de las llaves puestas de antemano (antes de conocer los equipos)
    if (o.n === 2) { pushGame(S, cat, o, bd.final || o.start, 'final', 1, top[0], top[1], { seeds: { h: 1, a: 2 } }); return 1; }
    pushGame(S, cat, o, bd.sf1 || o.start, 'sf', 1, top[0], top[3], { seeds: { h: 1, a: 4 }, thirdPlace: !!o.third });
    pushGame(S, cat, o, bd.sf2 || addMin(o.start, o.gapMin), 'sf', 2, top[1], top[2], { seeds: { h: 2, a: 3 }, thirdPlace: !!o.third });
    return 2;
  }
  /* Con las semifinales terminadas crea la final (y el tercer lugar). Devuelve: ok | nosf | exists | pending | tie */
  function advancePlayoffs(S, cat, o) {
    const sf = S.games.filter(g => g.cat === cat && g.stage === 'sf').sort((a, b) => a.slot - b.slot);
    if (sf.length < 2) return 'nosf';
    if (S.games.some(g => g.cat === cat && g.stage === 'final')) return 'exists';
    if (sf.some(g => g.status !== 'final')) return 'pending';
    if (sf.some(g => !gameWinner(g))) return 'tie';
    const bd = (S.config.bracketDates || {})[cat] || {};
    if (sf[0].thirdPlace) pushGame(S, cat, o, bd.third || '', 'third', 1, gameLoser(sf[0]), gameLoser(sf[1]));
    pushGame(S, cat, o, bd.final || '', 'final', 1, gameWinner(sf[0]), gameWinner(sf[1]));
    return 'ok';
  }

  /* ---------- Sorteo de equipos ----------
     state.draft[cat] = { pool: [jugadores sin equipo], last: última asignación suelta, group: último equipo sorteado, done: [equipos ya sorteados] } */
  const draftOf = (S, cat) => Object.assign({ pool: [], last: null, group: null, done: [] }, (S.draft || {})[cat]);
  function draftW(S, cat) {
    S.draft = S.draft || {};
    const d = S.draft[cat] || (S.draft[cat] = { pool: [], last: null, group: null, done: [] });
    d.pool = d.pool || [];
    return d;
  }
  function freeNum(t, want) {
    const used = new Set(t.players.map(p => p.num));
    if (Number.isInteger(want) && want > 0 && !used.has(want)) return want;
    let n = 1; while (used.has(n)) n++;
    return n;
  }
  function draftAssign(S, cat, pid, teamId) {
    if (draftLocked(S, cat)) return false;
    const t = S.teams.find(x => x.id === teamId);
    if (!t) return false;
    const d = draftW(S, cat);
    let p = null;
    const i = d.pool.findIndex(x => x.id === pid);
    if (i >= 0) p = d.pool.splice(i, 1)[0];
    else {
      const from = S.teams.find(x => x.players.some(y => y.id === pid));
      if (!from || from.id === teamId) return false;
      if (from.players.find(y => y.id === pid).captain) return false; // un capitán no cambia de equipo: primero se devuelve con ✕
      p = from.players.splice(from.players.findIndex(y => y.id === pid), 1)[0];
    }
    p.num = freeNum(t, p.num);
    t.players.push(p);
    d.last = { pid: p.id, name: p.name, teamId, cap: !!p.captain, ts: Date.now() };
    return true;
  }
  function draftReturn(S, cat, pid) {
    if (draftLocked(S, cat)) return false;
    const from = S.teams.find(x => x.players.some(y => y.id === pid));
    if (!from) return false;
    const p = from.players.splice(from.players.findIndex(y => y.id === pid), 1)[0];
    delete p.num;
    if (p.captain && coachList(from).includes(p.name)) setCoaches(from, coachList(from).filter(n => n !== p.name));
    const d = draftW(S, cat);
    d.done = (d.done || []).filter(x => x !== from.id);
    d.pool.push(p); d.last = null;
    return true;
  }
  const capCount = t => t.players.filter(p => p.captain).length;
  /* Capitanes por equipo: puede fijarse por categoría (config.captainsByCat); si no, vale el general (config.captainsPerTeam) */
  const capsPer = (S, cat) => Math.max(1, (S.config.captainsByCat && S.config.captainsByCat[cat]) || S.config.captainsPerTeam || 2);
  const draftLocked = (S, cat) => !!(S.draft && S.draft[cat] && S.draft[cat].locked);
  function setDraftLock(S, cat, on) { draftW(S, cat).locked = !!on; return true; }
  const hasCaptain = t => t.players.some(p => p.captain);
  /* Un equipo cuenta como sorteado solo si está marcado Y tiene jugadores además de sus capitanes (evita marcas viejas tras deshacer o reiniciar) */
  const isTeamDone = (d, t) => (d.done || []).includes(t.id) && t.players.length > capCount(t);
  /* Fase 1: sortea los capitanes de un equipo (por defecto 2) entre los marcados con C y sin equipo. Un capitán nunca queda en dos equipos. */
  function draftCaptain(S, cat, teamId) {
    if (draftLocked(S, cat)) return 'locked';
    const t = S.teams.find(x => x.id === teamId && x.cat === cat);
    const d = draftW(S, cat);
    if (!t) return 'noteam';
    const need = capsPer(S, cat) - capCount(t);
    if (need <= 0) return 'has';
    const caps = d.pool.filter(p => p.captain);
    if (!caps.length) return 'none';
    const shuf = arr => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    /* Equilibrio también entre capitanes: el género de los capitanes se reparte parejo entre los equipos que aún faltan */
    const isF = p => p.gender === 'F';
    const F = shuf(caps.filter(isF)), R = shuf(caps.filter(p => !isF(p)));
    const slots = S.teams.filter(x => x.cat === cat).reduce((n, x) => n + Math.max(0, capsPer(S, cat) - capCount(x)), 0);
    const exp = F.length * need / Math.max(need, slots);
    const want = Math.floor(exp) + (Math.random() < exp - Math.floor(exp) ? 1 : 0);
    const nTake = Math.min(need, caps.length);
    const fN = Math.max(Math.max(0, nTake - R.length), Math.min(Math.min(nTake, F.length), want));
    const picked = F.slice(0, fN).concat(R.slice(0, nTake - fN));
    picked.forEach(p => {
      d.pool.splice(d.pool.findIndex(x => x.id === p.id), 1);
      p.num = freeNum(t, p.num);
      t.players.push(p);
    });
    d.group = { teamId, kind: 'cap', pids: picked.map(p => p.id), roster: t.players.map(p => ({ id: p.id, name: p.name, cap: !!p.captain })), ts: Date.now() };
    d.last = null;
    return picked.length < need ? 'short' : 'ok';
  }
  /* Fase 1 alterna: un grupo de capitanes elegido a mano (p. ej. 3) se sortea a un equipo al azar entre los que aún no tienen capitanes */
  function draftCaptainGroup(S, cat, pids, asCoach) {
    if (draftLocked(S, cat)) return 'locked';
    const d = draftW(S, cat);
    const caps = pids.map(id => d.pool.find(p => p.id === id && p.captain)).filter(Boolean);
    if (!caps.length) return 'none';
    const free = S.teams.filter(x => x.cat === cat && capCount(x) === 0);
    if (!free.length) return 'noteam';
    const t = free[Math.floor(Math.random() * free.length)];
    caps.forEach(p => {
      d.pool.splice(d.pool.findIndex(x => x.id === p.id), 1);
      p.num = freeNum(t, p.num);
      t.players.push(p);
    });
    if (asCoach) setCoaches(t, coachList(t).concat(caps.map(p => p.name).filter(n => !coachList(t).includes(n))));
    d.group = { teamId: t.id, kind: 'cap', pick: 'team', coachNames: asCoach ? caps.map(p => p.name) : [], pids: caps.map(p => p.id), roster: t.players.map(p => ({ id: p.id, name: p.name, cap: !!p.captain })), ts: Date.now() };
    d.last = null;
    return 'ok';
  }
  /* Padres / coaches adultos: lista por categoría; se arman grupos a mano y se sortea el equipo (queda como coaches del equipo). */
  function addParents(S, cat, names) {
    if (draftLocked(S, cat)) return 0;
    const d = draftW(S, cat); d.parents = d.parents || [];
    const seen = new Set(d.parents.map(p => p.name.toLowerCase()).concat(S.teams.filter(t => t.cat === cat).flatMap(t => coachList(t).map(c => c.toLowerCase()))));
    let n = 0;
    names.forEach(nm => { const k = nm.toLowerCase(); if (nm && !seen.has(k)) { seen.add(k); d.parents.push({ id: uid('c'), name: nm }); n++; } });
    return n;
  }
  function draftParentGroup(S, cat, ids) {
    if (draftLocked(S, cat)) return 'locked';
    const d = draftW(S, cat); d.parents = d.parents || [];
    const ps = ids.map(id => d.parents.find(p => p.id === id)).filter(Boolean);
    if (!ps.length) return 'none';
    const teams = S.teams.filter(x => x.cat === cat);
    const done = d.parentsDone || [];
    let free = teams.filter(x => !done.includes(x.id));
    if (!free.length) free = teams; // ya todos recibieron un grupo: los siguientes pueden ir a cualquiera
    if (!free.length) return 'noteam';
    const t = free[Math.floor(Math.random() * free.length)];
    const names = ps.map(p => p.name);
    d.parents = d.parents.filter(p => !ids.includes(p.id));
    setCoaches(t, coachList(t).concat(names.filter(n => !coachList(t).includes(n))));
    d.parentsDone = done.filter(x => x !== t.id).concat(t.id);
    d.group = { teamId: t.id, kind: 'parent', pick: 'team', pids: [], coachNames: names, parents: ps, roster: names.map(n => ({ id: 'c-' + n, name: n, cap: false })), ts: Date.now() };
    d.last = null;
    return 'ok';
  }
  /* Reinicia el sorteo de la categoría: devuelve a la lista a todos los jugadores (all = false conserva a los capitanes en sus equipos). Las marcas de capitán se conservan. */
  function draftReset(S, cat, all) {
    if (draftLocked(S, cat)) return false;
    const d = draftW(S, cat);
    S.teams.filter(t => t.cat === cat).forEach(t => {
      const keep = all ? [] : t.players.filter(p => p.captain);
      t.players.filter(p => !keep.includes(p)).forEach(p => { delete p.num; d.pool.push(p); if (p.captain && coachList(t).includes(p.name)) setCoaches(t, coachList(t).filter(n => n !== p.name)); });
      t.players = keep;
    });
    d.done = []; d.group = null; d.last = null;
    return true;
  }
  /* Fase 2: sortea el equipo completo con los jugadores sin equipo (los capitanes no entran). Equilibrio automático:
     entre los equipos que faltan por sortear, cada uno recibe piso o techo del promedio, tanto en cantidad total como en género
     (se cuentan los jugadores que el equipo ya tiene, p. ej. su capitán). Se recalcula con lo que queda en cada sorteo. */
  function draftGroup(S, cat, teamId) {
    if (draftLocked(S, cat)) return 0;
    const t = S.teams.find(x => x.id === teamId && x.cat === cat);
    const d = draftW(S, cat);
    if (!t) return 0;
    const shuffle = arr => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const isF = p => p.gender === 'F';
    const elig = d.pool.filter(p => !p.captain);
    if (!elig.length) return 0;
    const done = d.done || [];
    const left = S.teams.filter(x => x.cat === cat && (x.id === teamId || !isTeamDone(d, x)));
    const k = left.length;
    const F = shuffle(elig.filter(isF)), R = shuffle(elig.filter(p => !isF(p)));
    const share = tot => { const base = Math.floor(tot / k), rem = tot % k; return base + (Math.random() < rem / k ? 1 : 0); };
    const have = left.reduce((n, x) => n + x.players.length, 0), haveF = left.reduce((n, x) => n + x.players.filter(isF).length, 0);
    const size = share(have + elig.length), fTarget = share(haveF + F.length);
    const tF = t.players.filter(isF).length;
    const nNew = Math.min(elig.length, Math.max(0, size - t.players.length));
    const fNew = Math.max(Math.max(0, nNew - R.length), Math.min(Math.min(nNew, F.length), Math.max(0, fTarget - tF)));
    const picked = F.slice(0, fNew).concat(R.slice(0, nNew - fNew));
    picked.forEach(p => {
      d.pool.splice(d.pool.findIndex(x => x.id === p.id), 1);
      p.num = freeNum(t, p.num);
      t.players.push(p);
    });
    d.done = done.filter(x => x !== teamId).concat(teamId);
    d.group = { teamId, pids: picked.map(p => p.id), roster: t.players.map(p => ({ id: p.id, name: p.name, cap: !!p.captain })), ts: Date.now() };
    d.last = null;
    return picked.length;
  }
  /* Sorteo jugador por jugador: sale UN jugador al azar y se sortea su equipo. Primero los capitanes marcados (cada uno a un equipo
     que aún necesite capitanes, repartiendo parejo), luego el resto (al equipo con menos jugadores; a igualdad, con menos de su mismo género). */
  function draftNext(S, cat) {
    if (draftLocked(S, cat)) return 'locked';
    const d = draftW(S, cat);
    const teams = S.teams.filter(x => x.cat === cat);
    if (!teams.length) return 'noteam';
    const pick = arr => arr[Math.floor(Math.random() * arr.length)];
    const caps = d.pool.filter(p => p.captain);
    let p, cands;
    if (caps.length) {
      const need = teams.filter(t => capCount(t) < capsPer(S, cat));
      if (!need.length) return 'nocapslot';
      p = pick(caps);
      const m = Math.min(...need.map(capCount));
      cands = need.filter(t => capCount(t) === m);
    } else {
      if (!d.pool.length) return 'empty';
      p = pick(d.pool);
      const m = Math.min(...teams.map(t => t.players.length));
      cands = teams.filter(t => t.players.length === m);
      const g = x => x.players.filter(y => (y.gender === 'F') === (p.gender === 'F')).length;
      const mg = Math.min(...cands.map(g));
      cands = cands.filter(t => g(t) === mg);
    }
    const t = pick(cands);
    d.group = null;
    return draftAssign(S, cat, p.id, t.id) ? 'ok' : 'fail';
  }
  /* Deshace lo más reciente: el equipo sorteado completo o la última asignación suelta */
  function draftUndo(S, cat) {
    if (draftLocked(S, cat)) return false;
    const d = draftW(S, cat), g = d.group, l = d.last;
    if (g && (!l || g.ts >= l.ts)) {
      const team = S.teams.find(x => x.id === g.teamId);
      if (g.kind === 'parent') {
        if (team) setCoaches(team, coachList(team).filter(n => !g.coachNames.includes(n)));
        d.parents = (d.parents || []).concat(g.parents);
        d.parentsDone = (d.parentsDone || []).filter(x => x !== g.teamId);
      }
      g.pids.forEach(pid => { if (team && team.players.some(y => y.id === pid)) draftReturn(S, cat, pid); });
      if (!g.kind) d.done = (d.done || []).filter(x => x !== g.teamId);
      d.group = null; d.last = null;
      return true;
    }
    if (l) return draftReturn(S, cat, l.pid);
    return false;
  }

  /* Un equipo puede tener varios coaches: t.coaches es la lista; t.coach guarda los nombres unidos para compatibilidad */
  const coachList = t => (Array.isArray(t.coaches) ? t.coaches : (t.coach ? [t.coach] : []));
  function setCoaches(t, list) { t.coaches = list; t.coach = list.join(', '); }

  /* Transmisión: id de un video de YouTube a partir de un enlace (watch?v=, youtu.be/, /live/, /embed/, /shorts/) o del id suelto */
  const ytId = s => {
    s = String(s || '').trim();
    const m = s.match(/(?:v=|youtu\.be\/|\/live\/|\/embed\/|\/shorts\/)([\w-]{11})/) || s.match(/^([\w-]{11})$/);
    return m ? m[1] : '';
  };

  /* Plantillas para Hoopz Live: equipos, colores, coaches y jugadores en un archivo pequeño (plantillas.json) que se publica junto al sitio,
     así los espectadores no leen los equipos de Firebase. "hash" sirve para saber si el archivo publicado coincide con los datos actuales. */
  function plantillas(S) {
    const teams = S.teams.map(t => ({
      id: t.id, name: t.name, cat: t.cat, color: t.color || '', logo: t.logo && !/^data:/.test(t.logo) ? t.logo : '', coaches: coachList(t),
      players: (t.players || []).map(p => ({ id: p.id, num: p.num, name: p.name, captain: !!p.captain }))
    })).sort((a, b) => a.id.localeCompare(b.id));
    const str = JSON.stringify(teams);
    let h = 5381; for (let i = 0; i < str.length; i++) h = ((h * 33) ^ str.charCodeAt(i)) >>> 0;
    return { v: 1, generated: new Date().toISOString(), hash: h + '-' + str.length, teams };
  }

  w.T = {
    ytId, plantillas, fetchGame: id => Promise.resolve(game(id) || null),
    /* Hoopz Live: en modo local se siguen los datos del navegador; con Firebase load() los reemplaza por las versiones de la nube */
    watchGame: (id, cb) => { const f = () => cb(game(id) || null); subs.push(f); f(); return () => { const i = subs.indexOf(f); if (i >= 0) subs.splice(i, 1); }; },
    fetchTeams: () => Promise.resolve(state ? state.teams : []), streamAuto: () => {},
    coachList, setCoaches,
    STAGES, stageName, leagueGames, playoffGames, gameWinner, gameLoser, isoLocal, addMin, drawLeague, drawPlayoffs, advancePlayoffs,
    draft: draftOf, draftW, draftAssign, draftReturn, draftGroup, draftCaptain, draftLocked, setDraftLock, draftCaptainGroup, draftParentGroup, addParents, draftReset, draftNext, isTeamDone, hasCaptain, capCount, capsPer, draftUndo,
    cloud: false, live: true, offline: false, auth: null, setStaff: () => {}, watchUsage: null,
    KEY, esc, uid, DEFAULT_CONFIG, ACTIONS, MODES,
    load, reload, mutate, subscribe, replaceAll, state: () => state, game, cfg,
    periodLen, periodMinutes, otMinutes, periodLabel, remaining, fmtClock,
    onCourt, hasSubs, minutesPM, newGame, score, addEvent, undo, isUnstarted, resetToScheduled, startClock, pauseClock, setClock, nextPeriod, finishGame, removeEvent, forfeitGame, clearForfeit, teamFouls, techFouls, timeoutsUsed,
    blank, playerStats, derive, sumStats, pct, playerIndex, tournamentStats, standings
  };
})(window);
