// Throw demo: a simplified flight model (lift, drag, turn and fade) drawn the way the
// app's Throw Stats and 3D flight path show a real throw. Simulated, not disc data.
(function () {
  'use strict';
  var root = document.getElementById('demo');
  if (!root) return;

  var FT = 3.28084, MPH = 0.44704, D2R = Math.PI / 180;

  // ---- model
  // A spinning disc as a rigid body. Lift, drag and a pitching moment come from the angle of
  // attack; the spin turns the moment into a roll of the disc (precession), and the disc's
  // attitude is carried through the flight, so the angle of attack grows on its own as the
  // path falls away beneath it. The moment is nose-down while the disc is fast and the angle
  // small (the turn) and nose-up as it slows and the angle grows (the fade). Turn grows with
  // speed squared, so any disc thrown harder flies less stable.
  //
  // The driver's coefficients are our own, tuned so typical releases land near typical real
  // distances and hang times. Too much lift at a flat release climbed too high and floated;
  // too nose-down a moment turned every throw over past 60 mph. The midrange and putter are
  // the driver with offsets, chosen, not measured: more drag for a shorter carry, a gentler
  // fade at the end, and a speed rating. Faster than its rating a disc takes extra turn in
  // proportion, easing as it slows, so a putter thrown hard turns over whatever its
  // stability - an overstable one about straight at 65 mph and turning at 75.
  var AERO = { CL0: 0.067, CLa: 2.8, CD0: 0.042, CDa: 2.3, CDmin: -1 * D2R, CM0: -0.012, CMa: 0.31 };
  var OVERSPEED = 0.015; // nose-down moment per rating's worth of speed past it
  var DISCS = {
    driver:   { CD: 0,     fade: 1,   rated: 0 },
    midrange: { CD: 0.025, fade: 0.85, rated: 50 * MPH },
    putter:   { CD: 0.05,  fade: 0.7, rated: 40 * MPH }
  };
  // Stability is two numbers, as on a disc: the turn early (a nose-down moment while fast) and
  // the fade late. Overstable turns less and fades harder, understable the reverse; with the
  // turn alone, overstable and neutral flew the same line at ordinary speeds.
  var STABILITY = {
    over:    { CM: 0.006,  fade: 1.35 },
    neutral: { CM: -0.002, fade: 0.9 },
    under:   { CM: -0.009, fade: 0.7 }
  };

  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function unit(a) { var l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }

  function simulate(o) {
    var disc = DISCS[o.disc], m = 0.172, rho = 1.225, g = 9.81, dt = 0.01, d = 0.211;
    var S = Math.PI * d * d / 4, Iz = 0.67 * m * d * d / 4; // rim-heavy, so nearer a ring than a plate
    var st = STABILITY[o.stability], cd0 = AERO.CD0 + disc.CD;
    var cm0 = AERO.CM0 + st.CM, cma = AERO.CMa * disc.fade * st.fade;
    // s is the side a throw fades to: left for a right-hand backhand, which spins clockwise
    // seen from above, mirrored by a forehand or a left hand, whose spins are mirrored too.
    var s = (o.forehand ? -1 : 1) * (o.lefty ? -1 : 1), w = -s * o.spin * Math.PI / 30;
    // world: x downrange, y left, z up. n is the disc's top-face normal: tipped back by the
    // launch plus the nose angle, and hyzer drops the edge on the side the throw fades to.
    var th = o.launch * D2R, pitch = th + o.nose * D2R, b = o.hyzer * D2R, t = 0;
    var n = unit([-Math.sin(pitch) * Math.cos(b), s * Math.sin(b), Math.cos(pitch) * Math.cos(b)]);
    var p = [0, 0, 1.5], v = [o.speed * Math.cos(th), 0, o.speed * Math.sin(th)];
    var pts = [];
    while (t < 15) {
      var sp = Math.hypot(v[0], v[1], v[2]);
      pts.push({ x: p[0], y: p[1], z: p[2], v: sp, t: t });
      var u = [v[0] / sp, v[1] / sp, v[2] / sp], nu = dot(n, u);
      var a = -Math.asin(Math.max(-1, Math.min(1, nu))); // positive with the air under the disc
      var CL = Math.max(-0.6, Math.min(1.6, AERO.CL0 + AERO.CLa * a)); // stalls past ~25°
      var CD = cd0 + AERO.CDa * (a - AERO.CDmin) * (a - AERO.CDmin);
      var CM = cm0 + cma * a - (disc.rated ? OVERSPEED * Math.max(0, sp / disc.rated - 1) : 0);
      var lift = unit([n[0] - nu * u[0], n[1] - nu * u[1], n[2] - nu * u[2]]);
      var q = 0.5 * rho * S * sp * sp;
      for (var i = 0; i < 3; i++) v[i] += ((q * CL * lift[i] - q * CD * u[i]) / m - (i === 2 ? g : 0)) * dt;
      for (i = 0; i < 3; i++) p[i] += v[i] * dt;
      t += dt;
      // The moment acts about the axis that lifts the leading edge, e x n, e being the
      // airflow's direction in the disc's plane; the spin turns it into a tilt of n.
      var e = unit([u[0] - nu * n[0], u[1] - nu * n[1], u[2] - nu * n[2]]), k = cross(e, n);
      var rate = q * d * CM / (Iz * w);
      n = unit([n[0] + k[0] * rate * dt, n[1] + k[1] * rate * dt, n[2] + k[2] * rate * dt]);
      if (p[2] <= 0) { p[2] = 0; break; }
    }
    var flight = t, land = pts.length;
    var hs = Math.hypot(v[0], v[1]), vx = v[0], vy = v[1];
    while (hs > 0.3) {
      pts.push({ x: p[0], y: p[1], z: 0, v: hs, t: t, ground: true });
      var nh = Math.max(0, hs - 0.21); // ~0.7 g of grass
      vx *= nh / hs; vy *= nh / hs; hs = nh;
      p[0] += vx * 0.03; p[1] += vy * 0.03; t += 0.03;
    }
    pts.push({ x: p[0], y: p[1], z: 0, v: 0, t: t, ground: true });
    return { pts: pts, flight: flight, land: land, end: t, dist: Math.hypot(p[0], p[1]) };
  }

  // ---- controls
  var $ = function (sel) { return root.querySelector(sel); };
  var inputs = { power: $('#d-power'), spin: $('#d-spin'), hyzer: $('#d-hyzer'), launch: $('#d-launch') };
  function out(id, txt) { $('#' + id).textContent = txt; }
  function syncLabels() {
    out('d-power-v', inputs.power.value + ' mph');
    out('d-spin-v', inputs.spin.value + ' RPM');
    var h = +inputs.hyzer.value;
    out('d-hyzer-v', h === 0 ? 'Flat' : Math.abs(h) + '° ' + (h > 0 ? 'hyzer' : 'anhyzer'));
    out('d-launch-v', inputs.launch.value + '°');
  }
  Object.keys(inputs).forEach(function (k) { inputs[k].addEventListener('input', syncLabels); });
  // segmented choices: hand, shot, disc, stability
  var pick = {};
  root.querySelectorAll('.d-seg').forEach(function (seg) {
    var btns = seg.querySelectorAll('button');
    btns.forEach(function (btn) {
      if (btn.getAttribute('aria-pressed') === 'true') pick[seg.dataset.seg] = btn.value;
      btn.addEventListener('click', function () {
        pick[seg.dataset.seg] = btn.value;
        btns.forEach(function (b) { b.setAttribute('aria-pressed', String(b === btn)); });
      });
    });
  });

  // ---- stats panel
  var stats = {};
  root.querySelectorAll('[data-stat]').forEach(function (el) { stats[el.dataset.stat] = el; });
  function setStats(r, o) {
    stats.dist.textContent = Math.round(r.dist * FT) + ' ft';
    stats.spin.textContent = Math.round(o.spin) + ' RPM';
    stats.speed.textContent = Math.round(o.speed / MPH) + ' mph';
    stats.time.textContent = r.flight.toFixed(1) + ' s';
    stats.launch.textContent = o.launch + '°';
    stats.hyzer.textContent = Math.abs(o.hyzer) + '° ' + (o.hyzer >= 0 ? 'hyzer' : 'anhyzer');
    stats.nose.textContent = (o.nose > 0 ? '+' : '') + o.nose.toFixed(1) + '°';
    stats.wobble.textContent = o.wobble.toFixed(1) + '°';
    stats.shot.textContent = (o.lefty ? 'Left-hand ' : 'Right-hand ') + (o.forehand ? 'forehand' : 'backhand');
  }
  function clearStats() {
    Object.keys(stats).forEach(function (k) { if (k !== 'shot') stats[k].textContent = '—'; });
  }

  // ---- 3D chart: orthographic, true scale, drag to turn
  var canvas = $('canvas'), ctx = canvas.getContext('2d');
  var YAW0 = -0.55, PITCH0 = 0.35, yaw = YAW0, pitch = PITCH0;
  var run = null, shown = 0, raf = 0;
  var dark = window.matchMedia('(prefers-color-scheme: dark)');
  var LIGHT = ['#86B6EF', '#3987E5', '#1C5CAB', '#0D366B'];
  var DARK = ['#184F95', '#2A78D6', '#6DA7EC', '#CDE2FB'];
  function ramp(f) {
    var c = dark.matches ? DARK : LIGHT, x = Math.max(0, Math.min(0.999, f)) * (c.length - 1);
    var i = Math.floor(x), w = x - i, a = hex(c[i]), b = hex(c[i + 1]);
    return 'rgb(' + [0, 1, 2].map(function (j) { return Math.round(a[j] + (b[j] - a[j]) * w); }) + ')';
  }
  function hex(h) { return [1, 3, 5].map(function (i) { return parseInt(h.substr(i, 2), 16); }); }

  function project(x, y, z) {
    // world: x downrange, y left, z up. Camera behind and above the tee, so +y must land on
    // the screen's left: drawn the other way round, every throw is its own mirror image.
    var cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    var X = x * sy - y * cy, D = x * cy + y * sy;
    return [X, -(z * cp + D * sp)];
  }

  function draw() {
    var dpr = window.devicePixelRatio || 1, W = canvas.clientWidth, H = canvas.clientHeight;
    if (canvas.width !== W * dpr || canvas.height !== H * dpr) { canvas.width = W * dpr; canvas.height = H * dpr; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    var css = getComputedStyle(root);
    var muted = css.getPropertyValue('--muted').trim(), rule = css.getPropertyValue('--rule').trim();
    var pts = run ? run.pts : [{ x: 0, y: 0, z: 0 }, { x: 80, y: 0, z: 0 }];
    // fit to the whole throw (and a grid) at this view
    var reach = Math.max(80, pts[pts.length - 1].x + 10), half = 25;
    pts.forEach(function (p) { half = Math.max(half, Math.abs(p.y) + 8); });
    var box = [], gx, gy;
    [[-5, -half], [-5, half], [reach, -half], [reach, half]].forEach(function (c) { box.push(project(c[0], c[1], 0)); });
    pts.forEach(function (p) { box.push(project(p.x, p.y, p.z)); });
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    box.forEach(function (b) { minX = Math.min(minX, b[0]); maxX = Math.max(maxX, b[0]); minY = Math.min(minY, b[1]); maxY = Math.max(maxY, b[1]); });
    var sc = Math.min((W - 32) / (maxX - minX), (H - 32) / (maxY - minY));
    var ox = W / 2 - (minX + maxX) / 2 * sc, oy = H / 2 - (minY + maxY) / 2 * sc;
    function P(x, y, z) { var q = project(x, y, z); return [ox + q[0] * sc, oy + q[1] * sc]; }

    // ground grid every 50 ft
    ctx.lineWidth = 1; ctx.strokeStyle = rule; ctx.fillStyle = muted;
    ctx.font = '11px system-ui, sans-serif';
    var step = 50 / FT;
    for (gx = 0; gx <= reach; gx += step) {
      var a = P(gx, -half, 0), b = P(gx, half, 0);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      if (gx > 0) ctx.fillText(Math.round(gx * FT) + ' ft', a[0] + 4, a[1] + 4);
    }
    for (gy = -Math.floor(half / step) * step; gy <= half; gy += step) {
      a = P(0, gy, 0); b = P(reach, gy, 0);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    }
    var tee = P(0, 0, 0);
    ctx.fillStyle = muted; ctx.beginPath(); ctx.arc(tee[0], tee[1], 3, 0, 7); ctx.fill();
    ctx.fillText('Tee', tee[0] - 9, tee[1] + 16);

    if (!run) return;
    var n = Math.max(2, Math.min(pts.length, shown)), top = 0;
    pts.forEach(function (p) { top = Math.max(top, p.v); });
    // shadow on the ground
    ctx.strokeStyle = rule; ctx.lineWidth = 2; ctx.setLineDash([]);
    ctx.beginPath();
    for (var i = 0; i < Math.min(n, run.land); i++) { var s = P(pts[i].x, pts[i].y, 0); i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]); }
    ctx.stroke();
    // the path, colored by speed; ground dashed
    ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (i = 1; i < n; i++) {
      var p0 = P(pts[i - 1].x, pts[i - 1].y, pts[i - 1].z), p1 = P(pts[i].x, pts[i].y, pts[i].z);
      ctx.setLineDash(pts[i].ground ? [4, 5] : []);
      ctx.strokeStyle = ramp(pts[i].v / top);
      ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke();
    }
    ctx.setLineDash([]);
    var d = pts[n - 1], dp = P(d.x, d.y, d.z);
    ctx.fillStyle = '#e31e24'; ctx.beginPath(); ctx.arc(dp[0], dp[1], 5, 0, 7); ctx.fill();
  }

  // ---- throw
  var throwBtn = $('#d-throw');
  function doThrow() {
    var o = {
      speed: +inputs.power.value * MPH,
      spin: +inputs.spin.value,
      hyzer: +inputs.hyzer.value,
      launch: +inputs.launch.value,
      lefty: pick.hand === 'left',
      forehand: pick.shot === 'fh',
      disc: pick.disc,
      stability: pick.stability,
      nose: Math.round((Math.random() * 3 - 2) * 10) / 10,
      wobble: 1.5 + Math.random() * 4
    };
    run = simulate(o);
    clearStats();
    cancelAnimationFrame(raf);
    var start = performance.now(), speedUp = 1.6;
    (function tick(now) {
      var tt = (now - start) / 1000 * speedUp;
      shown = 0;
      while (shown < run.pts.length && run.pts[shown].t <= tt) shown++;
      draw();
      if (shown < run.pts.length) raf = requestAnimationFrame(tick);
      else setStats(run, o);
    })(start);
  }
  throwBtn.addEventListener('click', doThrow);

  // drag to turn, double-click to reset
  var drag = null;
  canvas.addEventListener('pointerdown', function (e) { drag = [e.clientX, e.clientY, yaw, pitch]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', function (e) {
    if (!drag) return;
    yaw = drag[2] + (e.clientX - drag[0]) * 0.01;
    pitch = Math.max(0, Math.min(1.5, drag[3] + (e.clientY - drag[1]) * 0.01));
    draw();
  });
  canvas.addEventListener('pointerup', function () { drag = null; });
  $('#d-reset').addEventListener('click', function () { yaw = YAW0; pitch = PITCH0; draw(); });
  window.addEventListener('resize', draw);
  dark.addEventListener && dark.addEventListener('change', draw);

  syncLabels();
  // one throw as the demo scrolls into view, so it never sits empty
  var started = false;
  new IntersectionObserver(function (es, ob) {
    if (!started && es[0].isIntersecting) { started = true; ob.disconnect(); doThrow(); }
  }, { threshold: 0.3 }).observe(root);
  draw();
})();
