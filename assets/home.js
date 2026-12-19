/* SmartFlow — page d'accueil : le carrefour vu d'en haut est une simulation
   en direct. Une simulation visible (pilotage au choix) et deux témoins
   invisibles, un par pilotage, qui reçoivent exactement le même trafic. */
(function () {
  'use strict';
  var S = window.SmartFlowSim, d = document;
  var hero = d.querySelector('.hero'), map = d.querySelector('.hero__map'), cv = d.getElementById('hero-canvas');
  if (!S || !hero || !cv || !cv.getContext) return;

  var SEED = 1907;
  var view = new S.PlanView(cv);
  var live = new S.Sim({ mode: 'smart', seed: SEED });
  var ref = { fixed: new S.Sim({ mode: 'fixed', seed: SEED }), smart: new S.Sim({ mode: 'smart', seed: SEED }) };
  var strip = new S.PhaseStrip(d.getElementById('hero-strip'), 60);
  var el = {
    now: d.getElementById('hero-now'),
    fixed: d.getElementById('hero-fixed'), smart: d.getElementById('hero-smart'),
    fixedBar: d.getElementById('hero-fixed-bar'), smartBar: d.getElementById('hero-smart-bar'),
    pause: d.getElementById('hero-pause')
  };
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var running = !reduce, visible = true, last = 0, lastUi = 0;

  function fr(n) { return n.toFixed(1).replace('.', ','); }

  function layout() {
    var r = map.getBoundingClientRect(), x = d.querySelector('.hero__x');
    var cx = r.width / 2, cy = r.height / 2;
    var road = parseFloat(getComputedStyle(map).getPropertyValue('--road')) || 60;
    if (x && x.offsetParent !== null) {
      var xr = x.getBoundingClientRect();
      cx = xr.left + xr.width / 2 - r.left;
      cy = xr.top + xr.height / 2 - r.top;
      road = xr.width;
    }
    live.ext = view.layout(r.width, r.height, cx, cy, road);
    view.draw(live);
  }

  function ui() {
    var a = ref.fixed.stats(), b = ref.smart.stats(), n = live.stats().waiting, max = Math.max(a.avg, b.avg, 1);
    el.now.textContent = n + (n > 1 ? ' véhicules à l\u2019arrêt' : ' véhicule à l\u2019arrêt');
    el.fixed.textContent = fr(a.avg) + ' s';
    el.smart.textContent = fr(b.avg) + ' s';
    el.fixedBar.style.width = (a.avg / max * 100).toFixed(1) + '%';
    el.smartBar.style.width = (b.avg / max * 100).toFixed(1) + '%';
  }

  function stepAll(dt) { live.step(dt); ref.fixed.step(dt); ref.smart.step(dt); }

  function frame(ts) {
    requestAnimationFrame(frame);
    if (!running || !visible || d.hidden) { last = 0; return; }
    if (!last) { last = ts; return; }
    var dt = Math.min((ts - last) / 1000, 0.05);
    last = ts;
    stepAll(dt);
    view.zone += ((live.mode === 'smart' ? 1 : 0) - view.zone) * Math.min(1, dt * 5);
    view.draw(live);
    strip.draw(live);
    if (ts - lastUi > 300) { ui(); lastUi = ts; }
  }

  [].forEach.call(d.querySelectorAll('input[name="pilotage"]'), function (input) {
    input.addEventListener('change', function () {
      if (!input.checked) return;
      live.setMode(input.value);
      if (!running) { view.zone = input.value === 'smart' ? 1 : 0; view.draw(live); }
    });
  });

  function setRunning(on) {
    running = on;
    el.pause.textContent = on ? 'Mettre en pause' : 'Relancer la simulation';
    el.pause.setAttribute('aria-pressed', on ? 'false' : 'true');
  }
  el.pause.addEventListener('click', function () { setRunning(!running); });

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (en) { visible = en[0].isIntersecting; }, { threshold: 0 }).observe(hero);
  }
  if ('ResizeObserver' in window) new ResizeObserver(layout).observe(map);
  else window.addEventListener('resize', layout);

  layout();
  // Mise en régime : 60 secondes simulées avant le premier affichage
  for (var i = 0; i < 1800; i++) stepAll(1 / 30);
  view.draw(live); strip.draw(live); ui();
  setRunning(running);
  if (d.fonts && d.fonts.ready) d.fonts.ready.then(layout);
  requestAnimationFrame(frame);
})();
