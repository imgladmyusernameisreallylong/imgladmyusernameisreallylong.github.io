// Throw demo: a simplified flight model (lift, drag, turn and fade) drawn the way the
// app's Throw Stats and 3D flight path show a real throw. Simulated, not disc data.
(function () {
  'use strict';
  var root = document.getElementById('demo');
  if (!root) return;

  var FT = 3.28084, MPH = 0.44704, D2R = Math.PI / 180;

  // ---- model
  // A spinning plate: lift and drag from the angle of attack, and a pitching moment that the
  // spin turns into roll (precession). The moment is nose-down while the disc is fast and its
  // angle of attack small (the turn) and nose-up as it slows and the angle grows (the fade);
  // more spin, less of both. Coefficients are tuned to land near typical distances for each
  // type, not measured on any disc.
  var DISCS = {
    driver:   { d: 0.211, CL0: 0.12, CLa: 0.95, CD0: 0.034, CDa: 1.2, CM0: -0.0065, CMa: 0.45 },
    midrange: { d: 0.215, CL0: 0.15, CLa: 1.05, CD0: 0.050, CDa: 1.3, CM0: -0.005, CMa: 0.38 },
    putter:   { d: 0.212, CL0: 0.18, CLa: 1.15, CD0: 0.066, CDa: 1.4, CM0: -0.0025, CMa: 0.32 }
  };
  // Overstable turns less and fades harder, understable the reverse.
  var STABILITY = { over: 0.005, neutral: 0, under: -0.005 };

  function simulate(o) {
    var disc = DISCS[o.disc], m = 0.172, rho = 1.225, g = 9.81, dt = 0.01;
    var r = disc.d / 2, A = Math.PI * r * r, I = 0.75 * m * r * r; // rim-heavy, so nearer a ring than a plate
    var cm0 = disc.CM0 + STABILITY[o.stability], w = o.spin * Math.PI / 30, bmax = 80 * D2R;
    // b is hyzer in the thrower's own sense; s is the side it pulls to: left for a right-hand
    // backhand, mirrored by a forehand or a left hand. The same nose-up moment fades every
    // throw toward its own side, since their spins are mirrored too.
    var s = (o.forehand ? -1 : 1) * (o.lefty ? -1 : 1);
    var th = o.launch * D2R, pitch = th + o.nose * D2R, b = o.hyzer * D2R, t = 0;
    var p = [0, 0, 1.5], v = [o.speed * Math.cos(th), 0, o.speed * Math.sin(th)];
    var pts = [];
    while (t < 12) {
      var sp = Math.hypot(v[0], v[1], v[2]);
      pts.push({ x: p[0], y: p[1], z: p[2], v: sp, t: t });
      var u = [v[0] / sp, v[1] / sp, v[2] / sp];
      var a = pitch - Math.asin(u[2]); // the disc holds its pitch, so the angle grows as it falls
      var CL = disc.CL0 + disc.CLa * a, CD = disc.CD0 + disc.CDa * a * a;
      var CM = cm0 + disc.CMa * a * Math.abs(a);
      var up = [-u[2] * u[0], -u[2] * u[1], 1 - u[2] * u[2]], n = Math.hypot(up[0], up[1], up[2]);
      var side = [-u[1], u[0], 0], k = Math.hypot(side[0], side[1]) || 1;
      var q = 0.5 * rho * A * sp * sp;
      for (var i = 0; i < 3; i++) {
        var L = up[i] / n * Math.cos(b) + side[i] / k * Math.sin(b) * s;
        v[i] += ((q * CL * L - q * CD * u[i]) / m - (i === 2 ? g : 0)) * dt;
      }
      for (i = 0; i < 3; i++) p[i] += v[i] * dt;
      t += dt;
      b = Math.max(-bmax, Math.min(bmax, b + q * disc.d * CM / (I * w) * dt));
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
      nose: Math.round((Math.random() * 4 - 3) * 10) / 10,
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
