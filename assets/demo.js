/* SmartFlow — page démo : le même carrefour, deux pilotages, le même trafic. */
(function () {
  'use strict';
  var S = window.SmartFlowSim, d = document;
  var cvA = d.getElementById('cv-fix'), cvB = d.getElementById('cv-smt');
  if (!S || !cvA || !cvB || !cvA.getContext) return;

  var $ = function (id) { return d.getElementById(id); };
  var SEED = 4242, scenario = 'pointe', speed = 1;
  var vA = new S.IsoView(cvA), vB = new S.IsoView(cvB);
  var A = new S.Sim({ mode: 'fixed', seed: SEED, ext: vA.ext }), B = new S.Sim({ mode: 'smart', seed: SEED, ext: vB.ext });
  vB.zone = 1;
  var sA = new S.PhaseStrip($('strip-fix'), 90), sB = new S.PhaseStrip($('strip-smt'), 90);
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var running = !reduce, visible = true, last = 0, lastUi = 0;
  var AXE = { NS: 'nord-sud', EW: 'est-ouest' };

  function fr(n) { return n.toFixed(1).replace('.', ','); }
  function facing(n) {
    return n === 0 ? 'personne n\u2019attend en face' : n === 1 ? '1 véhicule attend en face' : n + ' véhicules attendent en face';
  }
  function phase(sim) {
    return sim.amber ? 'Orange' : 'Vert ' + AXE[sim.phase] + ' depuis ' + Math.round(sim.pt) + ' s';
  }

  function ui() {
    var a = A.stats(), b = B.stats();
    $('fix-q').textContent = a.waiting; $('fix-w').textContent = fr(a.avg); $('fix-co2').textContent = Math.round(a.co2);
    $('smt-q').textContent = b.waiting; $('smt-w').textContent = fr(b.avg); $('smt-co2').textContent = Math.round(b.co2);
    $('fix-phase').textContent = phase(A); $('smt-phase').textContent = phase(B);
    $('why').textContent = B.noteT > 0 && B.note ? B.note
      : B.amber ? 'Changement de phase en cours'
      : 'Vert ' + AXE[B.phase] + ' maintenu : ' + facing(B.phase === 'NS' ? b.ew : b.ns);
    var out = $('result');
    if (A.t > 20 && a.avg > 0.5) {
      var gain = Math.round((1 - b.avg / a.avg) * 100);
      $('result-num').textContent = (gain > 0 ? '\u2212' : '+') + Math.abs(gain) + ' %';
      $('result-text').textContent = 'd\u2019attente moyenne avec le pilotage adaptatif sur ce scénario : '
        + fr(b.avg) + ' s par véhicule contre ' + fr(a.avg) + ' s en cycle fixe, après '
        + Math.round(A.t) + ' s simulées et ' + (A.done + A.cars.length) + ' véhicules.';
      out.hidden = false;
    } else {
      out.hidden = true;
    }
  }

  function draw() { vA.draw(A); vB.draw(B); sA.draw(A); sB.draw(B); }

  function frame(ts) {
    requestAnimationFrame(frame);
    if (!running || !visible || d.hidden) { last = 0; return; }
    if (!last) { last = ts; return; }
    var dt = Math.min((ts - last) / 1000, 0.05), i;
    last = ts;
    for (i = 0; i < speed; i++) { A.step(dt); B.step(dt); vA.tick(A, dt); vB.tick(B, dt); }
    draw();
    if (ts - lastUi > 250) { ui(); lastUi = ts; }
  }

  function restart() {
    A.rates = B.rates = S.SCENARIOS[scenario];
    A.reset(); B.reset(); vA.reset(); vB.reset();
    draw(); ui();
  }

  function setRunning(on) {
    running = on;
    $('pause').textContent = on ? 'Pause' : 'Lecture';
    $('pause').setAttribute('aria-pressed', on ? 'false' : 'true');
  }

  [].forEach.call(d.querySelectorAll('input[name="scenario"]'), function (input) {
    input.addEventListener('change', function () { if (input.checked) { scenario = input.value; restart(); } });
  });
  [].forEach.call(d.querySelectorAll('input[name="vitesse"]'), function (input) {
    input.addEventListener('change', function () { if (input.checked) speed = parseInt(input.value, 10) || 1; });
  });
  $('pause').addEventListener('click', function () { setRunning(!running); });
  $('restart').addEventListener('click', restart);

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (en) { visible = en[0].isIntersecting; }, { threshold: 0.02 }).observe($('sims'));
  }

  restart();
  setRunning(running);
  if (d.fonts && d.fonts.ready) d.fonts.ready.then(draw);
  requestAnimationFrame(frame);
})();
