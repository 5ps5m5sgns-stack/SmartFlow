/* SmartFlow — simulation d'un carrefour à feux. Aucune dépendance.
   Repère : origine au centre du carrefour, x vers l'est, y vers le sud.
   Circulation à droite. Chaque voiture avance le long de son axe ; `q` est
   sa progression (négative avant le carrefour, positive après). */
(function () {
  'use strict';

  var RH = 26;            // demi-largeur de chaussée
  var LO = 13;            // distance axe de chaussée → axe de voie
  var CL = 18, CW = 10;   // longueur et largeur d'une voiture
  var VMAX = 2;           // unités par image à 60 images/s
  var GAP = 5;            // interdistance minimale à l'arrêt
  var STOP = 40;          // centre → ligne d'arrêt
  var ZONE = 120;         // longueur de la zone de détection
  var AMBER = 2.5;        // durée de l'orange, en secondes
  var G_PER_S = 0.5;      // g de CO₂ par seconde au ralenti (≈ 0,8 L/h)

  var DIRS = ['S', 'N', 'E', 'W'];
  var AXIS = { S: 'NS', N: 'NS', E: 'EW', W: 'EW' };
  var NAME = { NS: 'nord-sud', EW: 'est-ouest' };

  // Intervalle moyen entre deux arrivées, en secondes, par sens de circulation
  var SCENARIOS = {
    pointe:    { S: 1.3, N: 1.5, E: 8,   W: 9 },
    equilibre: { S: 3,   N: 3.2, E: 3,   W: 3.2 },
    nuit:      { S: 13,  N: 17,  E: 15,  W: 19 }
  };

  var P = {
    road: '#2B2F36', walk: '#E2E6DF', paint: 'rgba(245,246,243,.9)', tree: '#B9D6C4',
    green: '#13C99A', amber: '#FFB224', red: '#F2483F', ink: '#1D2025',
    tints: ['#F5F6F3', '#DDE2E7', '#F3E7C6', '#CBDFEF', '#F1D3CB', '#C9CED4', '#FFFFFF', '#D5E6D8']
  };

  // Générateur pseudo-aléatoire à graine : deux simulations de même graine
  // reçoivent exactement les mêmes arrivées de véhicules.
  function lcg(seed) {
    var s = (seed >>> 0) || 1;
    return function () {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  /* ───────────────────────── Moteur ───────────────────────── */

  function Sim(opts) {
    opts = opts || {};
    this.mode = opts.mode || 'smart';
    this.seed = opts.seed || 2025;
    this.rates = opts.rates || SCENARIOS.pointe;
    this.ext = opts.ext || { n: 230, s: 230, w: 230, e: 230 };
    this.fixedGreen = 22;   // plan fixe : 22 s de vert par axe
    this.minGreen = 5;      // adaptatif : vert minimal
    this.maxGreen = 30;     // adaptatif : vert maximal si quelqu'un attend en face
    this.maxWait = 25;      // adaptatif : attente maximale tolérée en face
    this.reset();
  }

  Sim.prototype.reset = function () {
    var r = this.rand = lcg(this.seed), self = this;
    this.cars = [];
    this.pend = { S: [], N: [], E: [], W: [] };
    this.next = {};
    DIRS.forEach(function (d) { self.next[d] = self.rates[d] * r(); });
    this.phase = 'NS'; this.amber = false; this.pt = 0; this.at = 0; this.t = 0;
    this.done = 0; this.totalWait = 0; this.idle = 0; this.count = 0;
    this.hist = [{ t: 0, ns: 'g', ew: 'r' }];
    this.note = ''; this.noteT = 0;
  };

  Sim.prototype.setMode = function (mode) { this.mode = mode; };

  Sim.prototype.setRates = function (rates) {
    var self = this;
    this.rates = rates;
    DIRS.forEach(function (d) { self.next[d] = Math.min(self.next[d], rates[d]); });
  };

  Sim.prototype.up = function (d) { var e = this.ext; return d === 'S' ? e.n : d === 'N' ? e.s : d === 'E' ? e.w : e.e; };
  Sim.prototype.down = function (d) { var e = this.ext; return d === 'S' ? e.s : d === 'N' ? e.n : d === 'E' ? e.e : e.w; };
  Sim.prototype.green = function (d) { return !this.amber && AXIS[d] === this.phase; };
  Sim.prototype.lamp = function (axis) { return this.phase !== axis ? 'r' : this.amber ? 'a' : 'g'; };

  // Véhicules arrêtés avant la ligne, plus ceux qui patientent hors champ
  Sim.prototype.queue = function (axis) {
    var n = 0, i, c;
    for (i = 0; i < this.cars.length; i++) {
      c = this.cars[i];
      if (AXIS[c.d] === axis && c.w && c.q <= -STOP + 1) n++;
    }
    for (i = 0; i < 4; i++) if (AXIS[DIRS[i]] === axis) n += this.pend[DIRS[i]].length;
    return n;
  };

  // Véhicules présents dans la zone de détection, arrêtés ou non
  Sim.prototype.demand = function (axis) {
    var n = 0, i, c;
    for (i = 0; i < this.cars.length; i++) {
      c = this.cars[i];
      if (AXIS[c.d] === axis && c.q <= -STOP + 1 && c.q >= -STOP - ZONE) n++;
    }
    return n;
  };

  Sim.prototype.longest = function (axis) {
    var m = 0, i, c;
    for (i = 0; i < this.cars.length; i++) {
      c = this.cars[i];
      if (AXIS[c.d] === axis && c.w && c.wait > m) m = c.wait;
    }
    return m;
  };

  Sim.prototype._mark = function () {
    var on = this.amber ? 'a' : 'g';
    this.hist.push({ t: this.t, ns: this.phase === 'NS' ? on : 'r', ew: this.phase === 'EW' ? on : 'r' });
    if (this.hist.length > 120) this.hist.shift();
  };

  Sim.prototype._toAmber = function (note) {
    this.amber = true; this.at = 0;
    this.note = note || ''; this.noteT = 5;
    this._mark();
  };

  Sim.prototype._phase = function (dt) {
    if (this.amber) {
      this.at += dt;
      if (this.at >= AMBER) {
        this.amber = false;
        this.phase = this.phase === 'NS' ? 'EW' : 'NS';
        this.pt = 0;
        this._mark();
      }
      return;
    }
    this.pt += dt;
    if (this.mode === 'fixed') {
      if (this.pt >= this.fixedGreen) this._toAmber('');
      return;
    }
    if (this.pt < this.minGreen) return;
    var other = this.phase === 'NS' ? 'EW' : 'NS';
    var waiting = this.queue(other);
    if (!waiting) return;                       // personne n'attend en face : le vert reste
    var here = this.demand(this.phase);
    if (!here) return this._toAmber('Axe ' + NAME[this.phase] + ' vide : le vert passe à l\u2019axe ' + NAME[other]);
    if (waiting > here + 2) return this._toAmber(waiting + ' véhicules attendent sur l\u2019axe ' + NAME[other] + ' : priorité');
    if (this.longest(other) > this.maxWait) return this._toAmber('Attente maximale atteinte sur l\u2019axe ' + NAME[other]);
    if (this.pt >= this.maxGreen) return this._toAmber('Vert maximal atteint : rotation');
  };

  Sim.prototype._arrive = function (dt) {
    var i, j, d, q0, blocked, t0;
    for (i = 0; i < 4; i++) {
      d = DIRS[i];
      this.next[d] -= dt;
      if (this.next[d] <= 0) {
        this.next[d] += this.rates[d] * (0.5 + this.rand());
        if (this.pend[d].length < 80) this.pend[d].push(this.t);
      }
      this.idle += this.pend[d].length * dt;
      if (!this.pend[d].length) continue;
      q0 = -this.up(d) - CL;
      blocked = false;
      for (j = 0; j < this.cars.length; j++) {
        if (this.cars[j].d === d && this.cars[j].q < q0 + CL + GAP + 14) { blocked = true; break; }
      }
      if (blocked) continue;
      t0 = this.pend[d].shift();
      this.cars.push({ d: d, q: q0, v: VMAX, w: false, wait: this.t - t0, tint: this.count++ % P.tints.length });
    }
  };

  Sim.prototype._move = function (dt) {
    var by = { S: [], N: [], E: [], W: [] }, i, k, d, list, car, lead, go, tgt, stop, dist, g, out = [];
    for (i = 0; i < this.cars.length; i++) by[this.cars[i].d].push(this.cars[i]);
    for (k = 0; k < 4; k++) {
      d = DIRS[k];
      list = by[d].sort(function (a, b) { return b.q - a.q; });
      for (i = 0; i < list.length; i++) {
        car = list[i]; lead = list[i - 1];
        go = car.q > -STOP || this.green(d);
        tgt = VMAX; stop = false;
        if (!go) {
          dist = -STOP - car.q;
          if (dist <= 0.5) stop = true;
          else if (dist < 34) tgt = VMAX * dist / 34;
        }
        if (lead) {
          g = lead.q - CL - car.q;
          if (g <= GAP) stop = true;
          else if (g < 30) tgt = Math.min(tgt, VMAX * (g - GAP) / 25);
        }
        car.v = stop ? 0 : Math.max(0, Math.min(VMAX, tgt));
        car.w = car.v < 0.15;
        if (car.w) { car.wait += dt; this.idle += dt; }
        car.q += car.v * dt * 60;
        if (car.q > this.down(d) + CL + 6) { this.done++; this.totalWait += car.wait; out.push(car); }
      }
    }
    for (i = 0; i < out.length; i++) this.cars.splice(this.cars.indexOf(out[i]), 1);
  };

  Sim.prototype.step = function (dt) {
    this.t += dt;
    this._phase(dt);
    this._arrive(dt);
    this._move(dt);
    if (this.noteT > 0) this.noteT -= dt;
  };

  Sim.prototype.stats = function () {
    var waiting = 0, cur = 0, pend = 0, i, j, list;
    for (i = 0; i < this.cars.length; i++) {
      if (this.cars[i].w) waiting++;
      cur += this.cars[i].wait;
    }
    for (i = 0; i < 4; i++) {
      list = this.pend[DIRS[i]];
      pend += list.length;
      for (j = 0; j < list.length; j++) cur += this.t - list[j];
    }
    var total = this.done + this.cars.length + pend;
    return {
      waiting: waiting + pend,
      avg: total ? (this.totalWait + cur) / total : 0,
      co2: this.idle * G_PER_S,
      ns: this.queue('NS'), ew: this.queue('EW')
    };
  };

  // Emprise au sol d'une voiture : [x1, y1, x2, y2]
  function box(c) {
    var h = CW / 2;
    if (c.d === 'S') return [-LO - h, c.q - CL, -LO + h, c.q];
    if (c.d === 'N') return [LO - h, -c.q, LO + h, -c.q + CL];
    if (c.d === 'E') return [c.q - CL, LO - h, c.q, LO + h];
    return [-c.q, -LO - h, -c.q + CL, -LO + h];
  }

  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
  }

  function lampColor(s) { return s === 'g' ? P.green : s === 'a' ? P.amber : P.red; }

  // Marquage au sol commun aux deux vues, dessiné dans le repère du monde
  function markings(c, e, zone) {
    var i, t;
    // zones de détection (mode adaptatif)
    if (zone > 0.01) {
      c.fillStyle = 'rgba(19,201,154,' + (0.2 * zone).toFixed(3) + ')';
      c.fillRect(-RH + 2, -STOP - ZONE, RH - 4, ZONE - 2);
      c.fillRect(2, STOP + 2, RH - 4, ZONE - 2);
      c.fillRect(-STOP - ZONE, 2, ZONE - 2, RH - 4);
      c.fillRect(STOP + 2, -RH + 2, ZONE - 2, RH - 4);
      c.strokeStyle = 'rgba(19,201,154,' + (0.75 * zone).toFixed(3) + ')';
      c.lineWidth = 1; c.setLineDash([4, 4]);
      c.strokeRect(-RH + 2, -STOP - ZONE, RH - 4, ZONE - 2);
      c.strokeRect(2, STOP + 2, RH - 4, ZONE - 2);
      c.strokeRect(-STOP - ZONE, 2, ZONE - 2, RH - 4);
      c.strokeRect(STOP + 2, -RH + 2, ZONE - 2, RH - 4);
      c.setLineDash([]);
    }
    // axes en pointillés
    c.strokeStyle = P.paint; c.lineWidth = 1.3; c.setLineDash([9, 11]);
    c.beginPath();
    c.moveTo(0, -STOP - 3); c.lineTo(0, -e.n);
    c.moveTo(0, STOP + 3); c.lineTo(0, e.s);
    c.moveTo(-STOP - 3, 0); c.lineTo(-e.w, 0);
    c.moveTo(STOP + 3, 0); c.lineTo(e.e, 0);
    c.stroke(); c.setLineDash([]);
    // lignes d'arrêt
    c.lineWidth = 2.4;
    c.beginPath();
    c.moveTo(-RH + 1.5, -STOP); c.lineTo(-1, -STOP);
    c.moveTo(1, STOP); c.lineTo(RH - 1.5, STOP);
    c.moveTo(-STOP, 1); c.lineTo(-STOP, RH - 1.5);
    c.moveTo(STOP, -RH + 1.5); c.lineTo(STOP, -1);
    c.stroke();
    // passages piétons
    c.fillStyle = P.paint;
    for (i = 0, t = -RH + 2.6; t < RH - 3; t += 6, i++) {
      c.fillRect(t, -STOP + 4, 3.4, STOP - RH - 7);
      c.fillRect(t, RH + 3, 3.4, STOP - RH - 7);
      c.fillRect(-STOP + 4, t, STOP - RH - 7, 3.4);
      c.fillRect(RH + 3, t, STOP - RH - 7, 3.4);
    }
  }

  // Arbres d'alignement, plantés sur les trottoirs
  function trees(c, e) {
    var far = Math.max(e.n, e.s, e.w, e.e), t, i;
    c.fillStyle = P.tree;
    for (t = RH + 46; t < far; t += 52) {
      for (i = -1; i <= 1; i += 2) {
        if (t < e.n) { c.beginPath(); c.arc(i * (RH + 3.5), -t, 3.2, 0, 6.3); c.fill(); }
        if (t < e.s) { c.beginPath(); c.arc(i * (RH + 3.5), t, 3.2, 0, 6.3); c.fill(); }
        if (t < e.w) { c.beginPath(); c.arc(-t, i * (RH + 3.5), 3.2, 0, 6.3); c.fill(); }
        if (t < e.e) { c.beginPath(); c.arc(t, i * (RH + 3.5), 3.2, 0, 6.3); c.fill(); }
      }
    }
  }

  /* ─────────────── Vue en plan (page d'accueil) ─────────────── */

  function PlanView(canvas) {
    this.cv = canvas; this.ctx = canvas.getContext('2d');
    this.w = 0; this.h = 0; this.cx = 0; this.cy = 0; this.k = 1; this.dpr = 1;
    this.zone = 1;
  }

  // Calcule l'échelle depuis la largeur de chaussée voulue, renvoie l'étendue du monde visible
  PlanView.prototype.layout = function (w, h, cx, cy, road) {
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    if (w * h > 1.3e6) dpr = Math.min(dpr, 1.5);
    this.dpr = dpr; this.w = w; this.h = h; this.cx = cx; this.cy = cy;
    this.k = road / (RH * 2);
    this.cv.width = Math.max(1, Math.round(w * dpr));
    this.cv.height = Math.max(1, Math.round(h * dpr));
    return { n: cy / this.k, s: (h - cy) / this.k, w: cx / this.k, e: (w - cx) / this.k };
  };

  PlanView.prototype.draw = function (sim) {
    var c = this.ctx, k = this.k, d = this.dpr, e = sim.ext, i, b, car;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.cv.width, this.cv.height);
    c.setTransform(k * d, 0, 0, k * d, this.cx * d, this.cy * d);

    // trottoirs puis chaussée
    c.fillStyle = P.walk;
    c.fillRect(-RH - 7, -e.n, 2 * RH + 14, e.n + e.s);
    c.fillRect(-e.w, -RH - 7, e.w + e.e, 2 * RH + 14);
    c.fillStyle = P.road;
    c.fillRect(-RH, -e.n, 2 * RH, e.n + e.s);
    c.fillRect(-e.w, -RH, e.w + e.e, 2 * RH);

    trees(c, e);
    markings(c, e, this.zone);

    // voitures
    for (i = 0; i < sim.cars.length; i++) {
      car = sim.cars[i]; b = box(car);
      c.fillStyle = 'rgba(0,0,0,.34)';
      rr(c, b[0] + 1.3, b[1] + 1.6, b[2] - b[0], b[3] - b[1], 2.6); c.fill();
      c.fillStyle = P.tints[car.tint];
      rr(c, b[0], b[1], b[2] - b[0], b[3] - b[1], 2.6); c.fill();
      c.fillStyle = 'rgba(29,32,37,.72)';
      if (car.d === 'S') c.fillRect(b[0] + 1.4, b[3] - 7.5, CW - 2.8, 3.4);
      else if (car.d === 'N') c.fillRect(b[0] + 1.4, b[1] + 4.1, CW - 2.8, 3.4);
      else if (car.d === 'E') c.fillRect(b[2] - 7.5, b[1] + 1.4, 3.4, CW - 2.8);
      else c.fillRect(b[0] + 4.1, b[1] + 1.4, 3.4, CW - 2.8);
      if (car.v < 0.9) {
        c.fillStyle = P.red;
        if (car.d === 'S') { c.fillRect(b[0] + 0.8, b[1], 2.6, 1.5); c.fillRect(b[2] - 3.4, b[1], 2.6, 1.5); }
        else if (car.d === 'N') { c.fillRect(b[0] + 0.8, b[3] - 1.5, 2.6, 1.5); c.fillRect(b[2] - 3.4, b[3] - 1.5, 2.6, 1.5); }
        else if (car.d === 'E') { c.fillRect(b[0], b[1] + 0.8, 1.5, 2.6); c.fillRect(b[0], b[3] - 3.4, 1.5, 2.6); }
        else { c.fillRect(b[2] - 1.5, b[1] + 0.8, 1.5, 2.6); c.fillRect(b[2] - 1.5, b[3] - 3.4, 1.5, 2.6); }
      }
    }

    // feux : un par approche, sur le trottoir à droite de la voie
    var ns = lampColor(sim.lamp('NS')), ew = lampColor(sim.lamp('EW'));
    this._lamp(c, -RH - 3.5, -STOP, ns);
    this._lamp(c, RH + 3.5, STOP, ns);
    this._lamp(c, -STOP, RH + 3.5, ew);
    this._lamp(c, STOP, -RH - 3.5, ew);
  };

  PlanView.prototype._lamp = function (c, x, y, col) {
    var g = c.createRadialGradient(x, y, 0, x, y, 13);
    g.addColorStop(0, col); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.globalAlpha = 0.34; c.fillStyle = g;
    c.beginPath(); c.arc(x, y, 13, 0, 6.3); c.fill();
    c.globalAlpha = 1;
    c.fillStyle = P.ink; c.beginPath(); c.arc(x, y, 5, 0, 6.3); c.fill();
    c.fillStyle = col; c.beginPath(); c.arc(x, y, 3.3, 0, 6.3); c.fill();
  };

  /* ─────────────── Vue isométrique (page démo) ─────────────── */

  function shade(hex, f) {
    var n = parseInt(hex.slice(1), 16);
    return 'rgb(' + (((n >> 16) & 255) * f | 0) + ',' + (((n >> 8) & 255) * f | 0) + ',' + ((n & 255) * f | 0) + ')';
  }

  function IsoView(canvas) {
    this.cv = canvas; this.ctx = canvas.getContext('2d');
    this.W = 460; this.H = 300;
    // le canvas est affiché plus large que 460 px : on dessine plus fin que l'écran
    var dpr = this.dpr = Math.min(3, (window.devicePixelRatio || 1) * 1.4);
    canvas.width = Math.round(this.W * dpr); canvas.height = Math.round(this.H * dpr);
    this.K = 0.62;
    this.ox = this.W / 2; this.oy = this.H / 2 + 12;
    // Étendue à simuler pour que les quatre branches sortent du cadre
    var far = Math.ceil(this.W / 2 / this.K) + CL;
    this.ext = { n: far, s: far, w: far, e: far };
    this.zone = 0; this.puffs = []; this.puffT = 0;
  }

  IsoView.prototype.X = function (x, y) { return this.ox + (x - y) * this.K; };
  IsoView.prototype.Y = function (x, y, z) { return this.oy + (x + y) * this.K * 0.5 - (z || 0); };

  IsoView.prototype.reset = function () { this.puffs = []; this.puffT = 0; };

  // Fumée d'échappement des véhicules à l'arrêt
  IsoView.prototype.tick = function (sim, dt) {
    var wait, c, b, i, p;
    this.puffT -= dt;
    if (this.puffT <= 0) {
      this.puffT = 0.14;
      wait = sim.cars.filter(function (x) { return x.w; });
      if (wait.length && this.puffs.length < 70) {
        c = wait[(Math.random() * wait.length) | 0]; b = box(c);
        this.puffs.push({
          x: c.d === 'E' ? b[0] : c.d === 'W' ? b[2] : (b[0] + b[2]) / 2,
          y: c.d === 'S' ? b[1] : c.d === 'N' ? b[3] : (b[1] + b[3]) / 2,
          z: 4, vz: 9 + Math.random() * 8, life: 0, max: 1.2 + Math.random() * 0.7
        });
      }
    }
    for (i = this.puffs.length - 1; i >= 0; i--) {
      p = this.puffs[i];
      p.life += dt; p.z += p.vz * dt; p.x += Math.sin(p.life * 4 + p.z) * 3 * dt;
      if (p.life >= p.max) this.puffs.splice(i, 1);
    }
  };

  IsoView.prototype.draw = function (sim) {
    var c = this.ctx, d = this.dpr, K = this.K, e = sim.ext, self = this, items = [], i;
    c.setTransform(d, 0, 0, d, 0, 0);
    c.clearRect(0, 0, this.W, this.H);

    // sol : le plan (x, y) est projeté en losange, les routes sortent du cadre
    c.save();
    c.setTransform(K * d, 0.5 * K * d, -K * d, 0.5 * K * d, this.ox * d, this.oy * d);
    c.fillStyle = P.walk;
    c.fillRect(-RH - 7, -e.n, 2 * RH + 14, e.n + e.s);
    c.fillRect(-e.w, -RH - 7, e.w + e.e, 2 * RH + 14);
    c.fillStyle = P.road;
    c.fillRect(-RH, -e.n, 2 * RH, e.n + e.s);
    c.fillRect(-e.w, -RH, e.w + e.e, 2 * RH);
    trees(c, e);
    markings(c, e, this.zone);
    c.restore();

    for (i = 0; i < sim.cars.length; i++) {
      var b = box(sim.cars[i]);
      items.push({ z: (b[0] + b[2] + b[1] + b[3]) / 2, car: sim.cars[i], b: b });
    }
    var o = RH + 9;
    items.push({ z: -o - STOP, lamp: [-o, -STOP], col: lampColor(sim.lamp('NS')) });
    items.push({ z: o + STOP, lamp: [o, STOP], col: lampColor(sim.lamp('NS')) });
    items.push({ z: -STOP + o, lamp: [-STOP, o], col: lampColor(sim.lamp('EW')) });
    items.push({ z: STOP - o, lamp: [STOP, -o], col: lampColor(sim.lamp('EW')) });
    for (i = 0; i < this.puffs.length; i++) items.push({ z: this.puffs[i].x + this.puffs[i].y, puff: this.puffs[i] });
    items.sort(function (a, b2) { return a.z - b2.z; });
    items.forEach(function (it) {
      if (it.car) self._car(c, it.car, it.b);
      else if (it.lamp) self._light(c, it.lamp[0], it.lamp[1], it.col);
      else self._puff(c, it.puff);
    });
    this._badges(c, sim);
  };

  IsoView.prototype._quad = function (c, a, b, d2, e2) {
    c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(d2[0], d2[1]); c.lineTo(e2[0], e2[1]); c.closePath(); c.fill();
  };

  IsoView.prototype._car = function (c, car, b) {
    var hp = 6.5, tint = P.tints[car.tint], self = this;
    function pt(x, y, z) { return [self.X(x, y), self.Y(x, y, z)]; }
    var A = pt(b[0], b[1]), B = pt(b[2], b[1]), C = pt(b[2], b[3]), D = pt(b[0], b[3]);
    var At = pt(b[0], b[1], hp), Bt = pt(b[2], b[1], hp), Ct = pt(b[2], b[3], hp), Dt = pt(b[0], b[3], hp);
    c.fillStyle = 'rgba(0,0,0,.2)';
    this._quad(c, [A[0] + 2, A[1] + 1.5], [B[0] + 2, B[1] + 1.5], [C[0] + 2, C[1] + 1.5], [D[0] + 2, D[1] + 1.5]);
    c.fillStyle = shade(tint, 0.66); this._quad(c, B, C, Ct, Bt);
    c.fillStyle = shade(tint, 0.8); this._quad(c, D, C, Ct, Dt);
    c.fillStyle = tint; this._quad(c, At, Bt, Ct, Dt);
    c.strokeStyle = 'rgba(29,32,37,.28)'; c.lineWidth = 0.6;
    c.beginPath(); c.moveTo(At[0], At[1]); c.lineTo(Bt[0], Bt[1]); c.lineTo(Ct[0], Ct[1]); c.lineTo(Dt[0], Dt[1]); c.closePath(); c.stroke();
    // pare-brise : bande sombre à l'avant du toit
    function mix(p, q, t) { return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; }
    var f1, f2, r1, r2;
    if (car.d === 'S') { f1 = Dt; f2 = Ct; r1 = At; r2 = Bt; }
    else if (car.d === 'N') { f1 = At; f2 = Bt; r1 = Dt; r2 = Ct; }
    else if (car.d === 'E') { f1 = Bt; f2 = Ct; r1 = At; r2 = Dt; }
    else { f1 = At; f2 = Dt; r1 = Bt; r2 = Ct; }
    c.fillStyle = 'rgba(29,32,37,.6)';
    this._quad(c, mix(f1, r1, 0.14), mix(f2, r2, 0.14), mix(f2, r2, 0.42), mix(f1, r1, 0.42));
    // feux stop
    if (car.v < 0.9) {
      var m = mix(r1, r2, 0.5), g = c.createRadialGradient(m[0], m[1] + 3, 0, m[0], m[1] + 3, 8);
      g.addColorStop(0, 'rgba(242,72,63,.75)'); g.addColorStop(1, 'rgba(242,72,63,0)');
      c.fillStyle = g; c.beginPath(); c.arc(m[0], m[1] + 3, 8, 0, 6.3); c.fill();
    }
  };

  IsoView.prototype._light = function (c, wx, wy, col) {
    var gx = this.X(wx, wy), gy = this.Y(wx, wy), hp = 28, i, ly;
    c.globalAlpha = 0.28; c.fillStyle = col;
    c.beginPath(); c.ellipse(gx, gy, 13, 6, 0, 0, 6.3); c.fill();
    c.globalAlpha = 1;
    c.strokeStyle = '#4A5059'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(gx, gy); c.lineTo(gx, gy - hp); c.stroke();
    c.fillStyle = P.ink; rr(c, gx - 5, gy - hp - 18, 10, 20, 3); c.fill();
    var cols = [P.red, P.amber, P.green], act = col === P.red ? 0 : col === P.amber ? 1 : 2;
    for (i = 0; i < 3; i++) {
      ly = gy - hp - 13 + i * 5.6;
      if (i === act) {
        c.save(); c.shadowColor = cols[i]; c.shadowBlur = 8;
        c.fillStyle = cols[i]; c.beginPath(); c.arc(gx, ly, 2.4, 0, 6.3); c.fill(); c.restore();
      } else {
        c.fillStyle = 'rgba(255,255,255,.16)'; c.beginPath(); c.arc(gx, ly, 2.2, 0, 6.3); c.fill();
      }
    }
  };

  IsoView.prototype._puff = function (c, p) {
    c.fillStyle = 'rgba(85,92,101,' + (0.3 * (1 - p.life / p.max)).toFixed(3) + ')';
    c.beginPath(); c.arc(this.X(p.x, p.y), this.Y(p.x, p.y, p.z), 2.4 + p.life * 4, 0, 6.3); c.fill();
  };

  // Nombre de véhicules arrêtés, affiché au bout de chaque branche
  IsoView.prototype._badges = function (c, sim) {
    var n = { S: 0, N: 0, E: 0, W: 0 }, self = this, i;
    for (i = 0; i < sim.cars.length; i++) if (sim.cars[i].w) n[sim.cars[i].d]++;
    DIRS.forEach(function (d) { n[d] += sim.pend[d].length; });
    c.font = '700 11px "Sofia Sans", system-ui, sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    function badge(wx, wy, v) {
      if (!v) return;
      var x = self.X(wx, wy), y = self.Y(wx, wy) - 20, txt = String(v), w = c.measureText(txt).width + 12;
      c.fillStyle = P.ink; rr(c, x - w / 2, y - 9, w, 18, 9); c.fill();
      c.fillStyle = '#F5F6F3'; c.fillText(txt, x, y + 0.5);
    }
    badge(-LO, -sim.ext.n + 52, n.S);
    badge(LO, sim.ext.s - 52, n.N);
    badge(-sim.ext.w + 52, LO, n.E);
    badge(sim.ext.e - 52, -LO, n.W);
  };

  /* ─────────────── Plan de feux déroulant ───────────────
     Convention des diagrammes de phases : vert et orange en barre pleine,
     rouge en trait fin. Une ligne par axe, le présent à droite. */

  function PhaseStrip(canvas, span) {
    this.cv = canvas; this.ctx = canvas.getContext('2d'); this.span = span || 60;
    this.w = 0; this.h = 0;
  }

  PhaseStrip.prototype.draw = function (sim) {
    var cv = this.cv, w = cv.clientWidth, h = cv.clientHeight, c = this.ctx, i, a, b, x0, x1, row, s, y, rh;
    if (!w || !h) return;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    if (w !== this.w || h !== this.h) { this.w = w; this.h = h; cv.width = w * dpr; cv.height = h * dpr; }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    rh = (h - 6) / 2;
    for (i = 0; i < sim.hist.length; i++) {
      a = sim.hist[i]; b = sim.hist[i + 1];
      x0 = w - (sim.t - a.t) / this.span * w;
      x1 = b ? w - (sim.t - b.t) / this.span * w : w;
      if (x1 <= 0) continue;
      x0 = Math.max(0, x0);
      for (row = 0; row < 2; row++) {
        s = row ? a.ew : a.ns; y = row * (rh + 6);
        if (s === 'r') { c.fillStyle = P.red; c.fillRect(x0, y + rh / 2 - 1.5, x1 - x0, 3); }
        else { c.fillStyle = s === 'g' ? P.green : P.amber; c.fillRect(x0, y, x1 - x0, rh); }
      }
    }
  };

  window.SmartFlowSim = { Sim: Sim, PlanView: PlanView, IsoView: IsoView, PhaseStrip: PhaseStrip, SCENARIOS: SCENARIOS };
})();
