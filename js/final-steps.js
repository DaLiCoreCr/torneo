/* Guion de la presentación de finalistas: lo comparten la pantalla de control y la pantalla pública.
   Todo es local (sin internet, sin Firebase): los datos vienen de js/final-datos.js */
(function (w) {
  const D = w.FINAL_DATA;
  const steps = [];
  D.cats.forEach(c => {
    steps.push({ k: 'title', c });
    steps.push({ k: 'vs', c }); // primero se presentan los dos equipos de la final
    c.teams.forEach((t, ti) => {
      steps.push({ k: 'team', c, t, ti });
      /* capitanes de último (cada grupo conserva el orden del registro) */
      const ps = t.players.filter(p => !p.cap).concat(t.players.filter(p => p.cap));
      ps.forEach((p, pi) => steps.push({ k: 'player', c, t, p, pi, n: ps.length }));
      steps.push({ k: 'coaches', c, t });
      steps.push({ k: 'roster', c, t, ps }); // plantilla completa, después de los coaches
    });
    steps.push({ k: 'end', c }); // cada categoría se presenta por aparte y termina con su propio cierre
  });
  /* rangos: la presentación de cada categoría es independiente (horarios distintos) */
  const ranges = D.cats.map(c => { const ix = steps.map((s, i) => (s.c === c ? i : -1)).filter(i => i >= 0); return { c, from: ix[0], to: ix[ix.length - 1] }; });

  /* milisegundos que dura cada paso en modo automático (los jugadores usan el intervalo elegido) */
  function duration(s, sec) {
    switch (s.k) {
      case 'title': return 7000;
      case 'team': return 6200;
      case 'player': return sec * 1000;
      case 'coaches': return Math.max(8000, sec * 1600);
      case 'roster': return 10000;
      case 'vs': return 9000;
      default: return 0;
    }
  }
  function label(s) {
    switch (s.k) {
      case 'title': return 'Presentación · ' + s.c.name;
      case 'team': return 'Equipo · ' + s.t.name;
      case 'player': return s.p.name + (s.p.cap ? '  (C)' : '');
      case 'coaches': return 'Coaches · ' + s.t.name;
      case 'roster': return 'Plantilla completa · ' + s.t.name;
      case 'vs': return 'Frente a frente · ' + s.c.name;
      default: return 'Cierre · ' + s.c.name;
    }
  }
  w.FinalShow = { data: D, steps, ranges, duration, label, KEY: 'hoopz-final-state', CH: 'hoopz-final' };
})(window);
