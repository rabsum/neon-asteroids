(function () {
  'use strict';

  var canvas = document.getElementById('stage');
  if (!canvas) return;
  var ctx = canvas.getContext('2d', { alpha: false });
  var app = document.getElementById('app');
  var overlay = document.getElementById('overlay');
  var audio = window.NeonAudio ? window.NeonAudio.create() : null;

  var TAU = Math.PI * 2;
  var motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  var reduced = motionQuery.matches;

  var STORE_BEST = 'neon-asteroids:best';
  var STORE_MUTED = 'neon-asteroids:muted';

  var el = {
    score: document.getElementById('score-value'),
    best: document.getElementById('best-value'),
    wave: document.getElementById('wave-value'),
    lives: document.getElementById('lives-value'),
    combo: document.getElementById('combo-value'),
    comboWrap: document.getElementById('combo-chip'),
    start: document.getElementById('start-btn'),
    resume: document.getElementById('resume-btn'),
    restart: document.getElementById('restart-btn'),
    quit: document.getElementById('quit-btn'),
    pause: document.getElementById('pause-btn'),
    mute: document.getElementById('mute-btn'),
    menuBest: document.getElementById('menu-best'),
    finalScore: document.getElementById('final-score'),
    finalWave: document.getElementById('final-wave'),
    finalBest: document.getElementById('final-best'),
    newBest: document.getElementById('new-best'),
    toast: document.getElementById('toast'),
    status: document.getElementById('status-live'),
    touch: document.getElementById('touch-controls')
  };

  var AST_R = [14, 26, 46];
  var AST_SCORE = [100, 50, 20];
  var AST_COLORS = ['#ffd166', '#ff8a5c', '#ff4fa3'];
  var TAGS = ['Field thickening', 'Debris surge', 'Saucer watch', 'Cold vacuum', 'Hull pressure rising'];

  var SHIP_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 L20 21 L12 17 L4 21 Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';

  var W = 0;
  var H = 0;
  var dpr = 1;
  var bgLayer = document.createElement('canvas');
  var bgCtx = bgLayer.getContext('2d');
  var stars = [];
  var keys = Object.create(null);
  var touchState = { left: false, right: false, thrust: false, fire: false };
  var toastTimer = 0;
  var lastFrame = 0;
  var hudCache = { score: -1, best: -1, wave: -1, combo: -1, lives: -1 };

  var state = {
    mode: 'menu',
    score: 0,
    high: readNumber(STORE_BEST, 0),
    highAtStart: 0,
    lives: 3,
    wave: 1,
    combo: 1,
    comboHits: 0,
    comboTimer: 0,
    nextExtra: 10000,
    time: 0,
    shake: 0,
    waveDelay: 0,
    ufoDelay: -1,
    thrustAcc: 0,
    muted: readNumber(STORE_MUTED, 0) === 1,
    ship: null,
    asteroids: [],
    bullets: [],
    enemyBullets: [],
    particles: [],
    floaters: [],
    ufo: null
  };

  function readNumber(key, fallback) {
    try {
      var raw = window.localStorage.getItem(key);
      if (raw === null) return fallback;
      var n = parseInt(raw, 10);
      return isFinite(n) ? n : fallback;
    } catch (err) {
      return fallback;
    }
  }

  function writeNumber(key, value) {
    try {
      window.localStorage.setItem(key, String(value));
    } catch (err) {}
  }

  function rand(a, b) {
    return a + Math.random() * (b - a);
  }

  function clamp(v, a, b) {
    return v < a ? a : (v > b ? b : v);
  }

  function dist2(x1, y1, x2, y2) {
    var dx = x1 - x2;
    var dy = y1 - y2;
    return dx * dx + dy * dy;
  }

  function wrap(v, max, margin) {
    if (v < -margin) return max + margin;
    if (v > max + margin) return -margin;
    return v;
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function formatScore(n) {
    try {
      return n.toLocaleString('en-US');
    } catch (err) {
      return String(n);
    }
  }

  function waveTagline() {
    return TAGS[(state.wave - 1) % TAGS.length];
  }

  function announce(text) {
    if (el.status) el.status.textContent = text;
  }

  function pulse(node) {
    if (!node) return;
    node.classList.remove('bump');
    void node.offsetWidth;
    node.classList.add('bump');
  }

  function makeStars() {
    stars = [];
    var count = clamp(Math.round((W * H) / 12500), 60, 150);
    for (var i = 0; i < count; i++) {
      var depth = Math.random();
      stars.push({
        x: Math.random() * W,
        y: Math.random() * H,
        r: 0.5 + depth * 1.5,
        depth: 0.25 + depth * 0.75,
        phase: Math.random() * TAU,
        speed: 3 + depth * 14
      });
    }
  }

  function paintBackground() {
    bgLayer.width = Math.max(1, Math.round(W * dpr));
    bgLayer.height = Math.max(1, Math.round(H * dpr));
    bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var base = bgCtx.createLinearGradient(0, 0, W * 0.35, H);
    base.addColorStop(0, '#050814');
    base.addColorStop(0.55, '#060a18');
    base.addColorStop(1, '#03040b');
    bgCtx.fillStyle = base;
    bgCtx.fillRect(0, 0, W, H);

    var span = Math.max(W, H);
    var blobs = [
      { x: W * 0.16, y: H * 0.24, r: span * 0.48, color: 'rgba(43,120,255,0.11)' },
      { x: W * 0.84, y: H * 0.7, r: span * 0.52, color: 'rgba(255,62,165,0.075)' },
      { x: W * 0.56, y: H * 0.02, r: span * 0.3, color: 'rgba(87,242,255,0.05)' }
    ];
    for (var i = 0; i < blobs.length; i++) {
      var b = blobs[i];
      var g = bgCtx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
      g.addColorStop(0, b.color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      bgCtx.fillStyle = g;
      bgCtx.fillRect(0, 0, W, H);
    }

    bgCtx.strokeStyle = 'rgba(87,242,255,0.032)';
    bgCtx.lineWidth = 1;
    bgCtx.beginPath();
    var step = 76;
    for (var x = 0; x <= W; x += step) {
      bgCtx.moveTo(x + 0.5, 0);
      bgCtx.lineTo(x + 0.5, H);
    }
    for (var y = 0; y <= H; y += step) {
      bgCtx.moveTo(0, y + 0.5);
      bgCtx.lineTo(W, y + 0.5);
    }
    bgCtx.stroke();
  }

  function resize() {
    var rect = app.getBoundingClientRect();
    W = Math.max(320, Math.round(rect.width));
    H = Math.max(320, Math.round(rect.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paintBackground();
    makeStars();
    if (state.ship) {
      state.ship.x = clamp(state.ship.x, 16, W - 16);
      state.ship.y = clamp(state.ship.y, 16, H - 16);
    }
  }

  function makeShip() {
    return {
      x: W / 2,
      y: H / 2,
      vx: 0,
      vy: 0,
      a: -Math.PI / 2,
      cool: 0,
      invuln: 2.4,
      alive: true,
      respawn: 0,
      thrust: 0
    };
  }

  function makeAsteroid(tier, x, y, slow) {
    var px = typeof x === 'number' ? x : null;
    var py = typeof y === 'number' ? y : null;
    if (px === null || py === null) {
      var edge = Math.floor(Math.random() * 4);
      var m = AST_R[tier] + 50;
      if (edge === 0) { px = rand(0, W); py = -m; }
      else if (edge === 1) { px = W + m; py = rand(0, H); }
      else if (edge === 2) { px = rand(0, W); py = H + m; }
      else { px = -m; py = rand(0, H); }
    }
    var speed = slow ? rand(7, 19) : rand(30, 54) + Math.min(70, state.wave * 4);
    var ang = Math.random() * TAU;
    var verts = [];
    var n = 8 + Math.floor(Math.random() * 4);
    for (var i = 0; i < n; i++) verts.push(0.72 + Math.random() * 0.32);
    return {
      x: px,
      y: py,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      r: AST_R[tier],
      tier: tier,
      a: Math.random() * TAU,
      spin: rand(-0.8, 0.8),
      verts: verts
    };
  }

  function seedAttract() {
    state.asteroids = [];
    var count = clamp(Math.round(W / 280), 4, 8);
    for (var i = 0; i < count; i++) {
      var tier = i % 3 === 0 ? 1 : 2;
      state.asteroids.push(makeAsteroid(tier, rand(W * 0.06, W * 0.94), rand(H * 0.12, H * 0.9), true));
    }
  }

  function spawnWave() {
    var count = Math.min(12, 3 + state.wave);
    for (var i = 0; i < count; i++) {
      var a = makeAsteroid(2);
      if (state.ship && state.ship.alive) {
        var guard = 0;
        while (dist2(a.x, a.y, state.ship.x, state.ship.y) < 190 * 190 && guard < 24) {
          a = makeAsteroid(2);
          guard++;
        }
      }
      state.asteroids.push(a);
    }
    state.ufoDelay = state.wave % 3 === 0 ? 2.6 : -1;
    showToast('Wave ' + pad2(state.wave), waveTagline());
    announce('Wave ' + state.wave + ' incoming.');
  }

  function showToast(main, sub) {
    if (!el.toast) return;
    var mainEl = el.toast.querySelector('.toast-main');
    var subEl = el.toast.querySelector('.toast-sub');
    if (mainEl) mainEl.textContent = main;
    if (subEl) subEl.textContent = sub || '';
    el.toast.classList.remove('show');
    void el.toast.offsetWidth;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.toast.classList.remove('show');
    }, 1750);
  }

  function burst(x, y, count, color, speed, life, size) {
    var n = reduced ? Math.ceil(count * 0.4) : count;
    for (var i = 0; i < n; i++) {
      var ang = Math.random() * TAU;
      var sp = speed * (0.22 + Math.random() * 0.78);
      var l = life * (0.55 + Math.random() * 0.65);
      state.particles.push({
        x: x,
        y: y,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp,
        life: l,
        maxLife: l,
        size: size * (0.55 + Math.random() * 0.95),
        color: color,
        drag: 1.5 + Math.random() * 1.6
      });
    }
    trimParticles();
  }

  function trimParticles() {
    var cap = reduced ? 340 : 820;
    while (state.particles.length > cap) state.particles.shift();
  }

  function floater(x, y, text, color) {
    state.floaters.push({ x: x, y: y, text: text, color: color, life: 0.95, maxLife: 0.95 });
    if (state.floaters.length > 40) state.floaters.shift();
  }

  function addScore(base, x, y) {
    var gained = base * state.combo;
    state.score += gained;
    state.comboHits += 1;
    state.comboTimer = 2.6;
    state.combo = Math.min(8, 1 + Math.floor(state.comboHits / 2));
    if (x !== undefined) {
      floater(x, y, '+' + gained, state.combo > 1 ? '#ffd166' : '#9ef6ff');
    }
    while (state.score >= state.nextExtra) {
      state.nextExtra += 10000;
      state.lives = Math.min(5, state.lives + 1);
      showToast('Extra hull', 'Reinforcement docked');
      if (audio) audio.extra();
      announce('Extra ship awarded.');
    }
    if (state.score > state.high) state.high = state.score;
    syncHud(false);
  }

  function setThrustSound(on) {
    if (audio) audio.setThrust(!!on);
  }

  function ensureAudio() {
    if (audio) audio.ensure();
  }

  function applyMute() {
    if (audio) audio.setMuted(state.muted);
    if (el.mute) {
      el.mute.setAttribute('aria-pressed', state.muted ? 'true' : 'false');
      el.mute.setAttribute('aria-label', state.muted ? 'Unmute sound' : 'Mute sound');
    }
    writeNumber(STORE_MUTED, state.muted ? 1 : 0);
  }

  function toggleMute() {
    state.muted = !state.muted;
    applyMute();
    if (!state.muted) ensureAudio();
    announce(state.muted ? 'Sound muted.' : 'Sound on.');
  }

  function persistHigh() {
    if (state.score > state.high) state.high = state.score;
    writeNumber(STORE_BEST, state.high);
  }

  function renderLives() {
    if (!el.lives) return;
    var html = '';
    for (var i = 0; i < state.lives; i++) html += SHIP_ICON;
    el.lives.innerHTML = html;
    el.lives.setAttribute('aria-label', state.lives + (state.lives === 1 ? ' ship remaining' : ' ships remaining'));
  }

  function syncHud(force) {
    var best = Math.max(state.high, state.score);
    if (force || hudCache.score !== state.score) {
      if (el.score) {
        el.score.textContent = formatScore(state.score);
        if (!reduced && state.mode === 'playing' && hudCache.score >= 0) pulse(el.score);
      }
      hudCache.score = state.score;
    }
    if (force || hudCache.best !== best) {
      if (el.best) el.best.textContent = formatScore(best);
      if (el.menuBest) el.menuBest.textContent = formatScore(best);
      hudCache.best = best;
    }
    if (force || hudCache.wave !== state.wave) {
      if (el.wave) el.wave.textContent = pad2(state.wave);
      hudCache.wave = state.wave;
    }
    if (force || hudCache.combo !== state.combo) {
      if (el.combo) el.combo.textContent = 'x' + state.combo;
      if (el.comboWrap) el.comboWrap.dataset.active = state.combo > 1 ? 'true' : 'false';
      hudCache.combo = state.combo;
    }
    if (force || hudCache.lives !== state.lives) {
      renderLives();
      hudCache.lives = state.lives;
    }
  }

  function focusCanvas() {
    try {
      canvas.focus({ preventScroll: true });
    } catch (err) {
      canvas.focus();
    }
  }

  function clearTouchState() {
    touchState.left = false;
    touchState.right = false;
    touchState.thrust = false;
    touchState.fire = false;
    if (el.touch) {
      var held = el.touch.querySelectorAll('.pad.is-held');
      for (var i = 0; i < held.length; i++) held[i].classList.remove('is-held');
    }
  }

  function startGame() {
    ensureAudio();
    keys = Object.create(null);
    clearTouchState();
    state.mode = 'playing';
    state.score = 0;
    state.lives = 3;
    state.wave = 1;
    state.combo = 1;
    state.comboHits = 0;
    state.comboTimer = 0;
    state.nextExtra = 10000;
    state.shake = 0;
    state.waveDelay = 0;
    state.ufoDelay = -1;
    state.time = 0;
    state.thrustAcc = 0;
    state.highAtStart = state.high;
    state.asteroids = [];
    state.bullets = [];
    state.enemyBullets = [];
    state.particles = [];
    state.floaters = [];
    state.ufo = null;
    state.ship = makeShip();
    app.dataset.mode = 'playing';
    if (overlay) overlay.setAttribute('aria-hidden', 'true');
    if (el.pause) {
      el.pause.hidden = false;
      el.pause.setAttribute('aria-label', 'Pause game');
    }
    setThrustSound(false);
    spawnWave();
    syncHud(true);
    focusCanvas();
  }

  function pauseGame() {
    if (state.mode !== 'playing') return;
    state.mode = 'paused';
    app.dataset.mode = 'paused';
    if (overlay) {
      overlay.dataset.screen = 'pause';
      overlay.removeAttribute('aria-hidden');
    }
    if (el.pause) el.pause.hidden = true;
    setThrustSound(false);
    clearTouchState();
    if (el.resume) {
      try { el.resume.focus({ preventScroll: true }); } catch (err) { el.resume.focus(); }
    }
    announce('Game paused.');
  }

  function resumeGame() {
    if (state.mode !== 'paused') return;
    state.mode = 'playing';
    app.dataset.mode = 'playing';
    if (overlay) overlay.setAttribute('aria-hidden', 'true');
    if (el.pause) {
      el.pause.hidden = false;
      el.pause.setAttribute('aria-label', 'Pause game');
    }
    lastFrame = performance.now();
    focusCanvas();
    announce('Resumed.');
  }

  function quitToMenu() {
    persistHigh();
    state.mode = 'menu';
    state.score = 0;
    state.lives = 3;
    state.wave = 1;
    state.combo = 1;
    state.comboHits = 0;
    state.comboTimer = 0;
    state.shake = 0;
    state.ship = null;
    state.ufo = null;
    state.bullets = [];
    state.enemyBullets = [];
    state.particles = [];
    state.floaters = [];
    app.dataset.mode = 'menu';
    if (overlay) {
      overlay.dataset.screen = 'menu';
      overlay.removeAttribute('aria-hidden');
    }
    if (el.pause) el.pause.hidden = true;
    setThrustSound(false);
    clearTouchState();
    seedAttract();
    syncHud(true);
    announce('Run ended. Menu.');
    if (el.start) {
      try { el.start.focus({ preventScroll: true }); } catch (err) { el.start.focus(); }
    }
  }

  function endGame() {
    if (state.mode !== 'playing') return;
    state.mode = 'gameover';
    app.dataset.mode = 'gameover';
    if (overlay) {
      overlay.dataset.screen = 'over';
      overlay.removeAttribute('aria-hidden');
    }
    if (el.pause) el.pause.hidden = true;
    setThrustSound(false);
    clearTouchState();
    var isBest = state.score > 0 && state.score > state.highAtStart;
    persistHigh();
    if (el.finalScore) el.finalScore.textContent = formatScore(state.score);
    if (el.finalWave) el.finalWave.textContent = pad2(state.wave);
    if (el.finalBest) el.finalBest.textContent = formatScore(state.high);
    if (el.newBest) el.newBest.hidden = !isBest;
    syncHud(true);
    if (audio) audio.gameOver();
    announce('Game over. Score ' + state.score + ', wave ' + state.wave + '.');
    if (el.restart) {
      try { el.restart.focus({ preventScroll: true }); } catch (err) { el.restart.focus(); }
    }
  }

  function fireBullet(ship) {
    ship.cool = 0.16;
    var bx = ship.x + Math.cos(ship.a) * 16;
    var by = ship.y + Math.sin(ship.a) * 16;
    state.bullets.push({
      x: bx,
      y: by,
      vx: Math.cos(ship.a) * 660 + ship.vx * 0.35,
      vy: Math.sin(ship.a) * 660 + ship.vy * 0.35,
      life: 1.05
    });
    burst(bx, by, 4, '#bffcff', 65, 0.18, 2);
    state.shake = Math.max(state.shake, 0.8);
    if (audio) audio.shoot();
  }

  function destroyAsteroid(a) {
    addScore(AST_SCORE[a.tier], a.x, a.y);
    var color = AST_COLORS[a.tier];
    var density = 2 - a.tier;
    burst(a.x, a.y, 16 + density * 9, color, 120 + density * 70, 0.75, 3);
    burst(a.x, a.y, 5, '#ffffff', 90, 0.3, 1.6);
    state.shake = Math.max(state.shake, 4 + density * 4);
    if (audio) audio.explosion(0.55 + density * 0.25);
    if (a.tier > 0) {
      var baseAng = Math.atan2(a.vy, a.vx);
      var speed = Math.sqrt(a.vx * a.vx + a.vy * a.vy) * 1.16 + 24;
      for (var k = 0; k < 2; k++) {
        var dir = baseAng + (k === 0 ? 0.85 : -0.85) + rand(-0.25, 0.25);
        var child = makeAsteroid(a.tier - 1, a.x, a.y, false);
        child.vx = Math.cos(dir) * speed;
        child.vy = Math.sin(dir) * speed;
        child.x = a.x + Math.cos(dir) * a.r * 0.35;
        child.y = a.y + Math.sin(dir) * a.r * 0.35;
        state.asteroids.push(child);
      }
    }
  }

  function destroyUfo() {
    var u = state.ufo;
    if (!u) return;
    state.ufo = null;
    addScore(250, u.x, u.y);
    burst(u.x, u.y, 44, '#9dff6b', 220, 0.9, 3.4);
    burst(u.x, u.y, 20, '#ffd166', 140, 0.7, 2.6);
    state.shake = Math.max(state.shake, 18);
    if (audio) audio.explosion(1.2);
    announce('Saucer destroyed.');
  }

  function shipHit() {
    var ship = state.ship;
    if (!ship || !ship.alive || ship.invuln > 0 || state.mode !== 'playing') return;
    ship.alive = false;
    ship.respawn = 1.5;
    state.lives -= 1;
    state.combo = 1;
    state.comboHits = 0;
    state.comboTimer = 0;
    burst(ship.x, ship.y, 62, '#63f5ff', 270, 1.1, 4);
    burst(ship.x, ship.y, 28, '#ffd166', 180, 0.9, 3);
    state.shake = Math.max(state.shake, 22);
    setThrustSound(false);
    if (audio) audio.explosion(1.4);
    syncHud(false);
    announce('Hull lost. ' + Math.max(0, state.lives) + ' ships remaining.');
  }

  function respawnShip() {
    state.ship = makeShip();
    var ship = state.ship;
    burst(ship.x, ship.y, 26, '#63f5ff', 140, 0.7, 2.6);
    announce('New hull deployed.');
  }

  function updateShip(dt) {
    var ship = state.ship;
    if (!ship) return;

    if (!ship.alive) {
      ship.respawn -= dt;
      if (ship.respawn <= 0) {
        if (state.lives > 0) respawnShip();
        else endGame();
      }
      return;
    }

    var inp = readInput();
    var rot = 3.9;
    if (inp.left) ship.a -= rot * dt;
    if (inp.right) ship.a += rot * dt;

    if (inp.thrust) {
      ship.vx += Math.cos(ship.a) * 330 * dt;
      ship.vy += Math.sin(ship.a) * 330 * dt;
      ship.thrust = 1;
      spawnThrustParticles(dt, ship);
    } else {
      ship.thrust = Math.max(0, ship.thrust - dt * 5);
    }

    var damp = Math.exp(-0.65 * dt);
    ship.vx *= damp;
    ship.vy *= damp;

    var sp = Math.sqrt(ship.vx * ship.vx + ship.vy * ship.vy);
    var maxSpeed = 520;
    if (sp > maxSpeed) {
      ship.vx = ship.vx / sp * maxSpeed;
      ship.vy = ship.vy / sp * maxSpeed;
    }

    ship.x = wrap(ship.x + ship.vx * dt, W, 18);
    ship.y = wrap(ship.y + ship.vy * dt, H, 18);

    if (ship.cool > 0) ship.cool -= dt;
    if (ship.invuln > 0) ship.invuln -= dt;

    if (inp.fire && ship.cool <= 0 && state.bullets.length < 6) {
      fireBullet(ship);
    }

    setThrustSound(inp.thrust);
  }

  function spawnThrustParticles(dt, ship) {
    state.thrustAcc += dt * 80;
    var budget = 0;
    while (state.thrustAcc >= 1 && budget < 8) {
      state.thrustAcc -= 1;
      budget++;
      var back = ship.a + Math.PI;
      var ox = ship.x + Math.cos(back) * 13;
      var oy = ship.y + Math.sin(back) * 13;
      var spread = rand(-0.34, 0.34);
      var sp = rand(55, 145);
      var l = rand(0.22, 0.5);
      state.particles.push({
        x: ox,
        y: oy,
        vx: Math.cos(back + spread) * sp + ship.vx * 0.15,
        vy: Math.sin(back + spread) * sp + ship.vy * 0.15,
        life: l,
        maxLife: l,
        size: rand(1.2, 3.2),
        color: Math.random() > 0.45 ? '#ffb454' : '#ff5c8a',
        drag: 2.4
      });
    }
    trimParticles();
  }

  function updateBullets(dt) {
    for (var i = state.bullets.length - 1; i >= 0; i--) {
      var b = state.bullets[i];
      b.x = wrap(b.x + b.vx * dt, W, 6);
      b.y = wrap(b.y + b.vy * dt, H, 6);
      b.life -= dt;
      if (b.life <= 0) state.bullets.splice(i, 1);
    }
    for (var j = state.enemyBullets.length - 1; j >= 0; j--) {
      var e = state.enemyBullets[j];
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.life -= dt;
      if (e.life <= 0 || e.x < -40 || e.x > W + 40 || e.y < -40 || e.y > H + 40) {
        state.enemyBullets.splice(j, 1);
      }
    }
  }

  function updateAsteroids(dt) {
    for (var i = 0; i < state.asteroids.length; i++) {
      var a = state.asteroids[i];
      a.x = wrap(a.x + a.vx * dt, W, a.r);
      a.y = wrap(a.y + a.vy * dt, H, a.r);
      a.a += a.spin * dt;
    }
  }

  function spawnUfo() {
    var fromLeft = Math.random() > 0.5;
    var u = {
      x: fromLeft ? -70 : W + 70,
      y: rand(H * 0.18, H * 0.42),
      vx: (fromLeft ? 1 : -1) * (95 + Math.min(80, state.wave * 5)),
      phase: Math.random() * TAU,
      cool: 1.1
    };
    state.ufo = u;
    if (audio) audio.ufoPing();
    showToast('Saucer inbound', 'Keep moving');
    announce('Saucer inbound.');
  }

  function ufoShoot(u) {
    var ship = state.ship;
    if (!ship || !ship.alive) return;
    var ang = Math.atan2(ship.y - u.y, ship.x - u.x) + rand(-0.08, 0.08);
    var speed = 265 + Math.min(90, state.wave * 7);
    state.enemyBullets.push({
      x: u.x,
      y: u.y + 10,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      life: 2.4
    });
    if (audio) audio.ufoPing();
  }

  function updateUfo(dt) {
    if (!state.ufo) {
      if (state.ufoDelay > 0) {
        state.ufoDelay -= dt;
        if (state.ufoDelay <= 0) spawnUfo();
      }
      return;
    }
    var u = state.ufo;
    u.x += u.vx * dt;
    u.y += Math.sin(state.time * 1.7 + u.phase) * 30 * dt;
    u.y = clamp(u.y, 74, H - 90);
    u.cool -= dt;
    if (u.cool <= 0) {
      u.cool = Math.max(0.55, 1.55 - state.wave * 0.06);
      ufoShoot(u);
    }
    if (u.x < -130 || u.x > W + 130) {
      state.ufo = null;
      announce('Saucer escaped.');
    }
  }

  function updateParticles(dt) {
    for (var i = state.particles.length - 1; i >= 0; i--) {
      var p = state.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        state.particles.splice(i, 1);
        continue;
      }
      var drag = Math.exp(-p.drag * dt);
      p.vx *= drag;
      p.vy *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  function updateFloaters(dt) {
    for (var i = state.floaters.length - 1; i >= 0; i--) {
      var f = state.floaters[i];
      f.life -= dt;
      f.y -= 30 * dt;
      if (f.life <= 0) state.floaters.splice(i, 1);
    }
  }

  function updateStars(dt) {
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      s.y += s.speed * dt * 0.35;
      if (s.y > H + 4) {
        s.y = -4;
        s.x = Math.random() * W;
      }
    }
  }

  function updateCombo(dt) {
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) {
        state.comboTimer = 0;
        if (state.combo !== 1 || state.comboHits !== 0) {
          state.combo = 1;
          state.comboHits = 0;
          syncHud(false);
        }
      }
    }
  }

  function handleWave(dt) {
    if (state.waveDelay > 0) {
      state.waveDelay -= dt;
      if (state.waveDelay <= 0) {
        state.wave += 1;
        syncHud(false);
        spawnWave();
      }
      return;
    }
    if (state.asteroids.length === 0 && !state.ufo) {
      state.waveDelay = 2;
      showToast('Field clear', 'Next wave inbound');
      announce('Field clear.');
    }
  }

  function collide() {
    var i;
    var j;
    var b;
    var a;
    var u;

    for (i = state.bullets.length - 1; i >= 0; i--) {
      b = state.bullets[i];
      var spent = false;
      for (j = state.asteroids.length - 1; j >= 0; j--) {
        a = state.asteroids[j];
        var hitR = a.r * 0.86 + 3;
        if (dist2(b.x, b.y, a.x, a.y) <= hitR * hitR) {
          state.bullets.splice(i, 1);
          state.asteroids.splice(j, 1);
          destroyAsteroid(a);
          spent = true;
          break;
        }
      }
      if (spent) continue;
      u = state.ufo;
      if (u && dist2(b.x, b.y, u.x, u.y) <= 26 * 26) {
        state.bullets.splice(i, 1);
        destroyUfo();
      }
    }

    var ship = state.ship;
    if (!ship || !ship.alive) return;

    for (i = state.enemyBullets.length - 1; i >= 0; i--) {
      b = state.enemyBullets[i];
      if (dist2(b.x, b.y, ship.x, ship.y) <= 12 * 12) {
        state.enemyBullets.splice(i, 1);
        shipHit();
        return;
      }
    }

    for (j = 0; j < state.asteroids.length; j++) {
      a = state.asteroids[j];
      var rr = a.r * 0.8 + 9;
      if (dist2(a.x, a.y, ship.x, ship.y) <= rr * rr) {
        if (ship.invuln <= 0) {
          shipHit();
          return;
        }
      }
    }

    u = state.ufo;
    if (u && dist2(u.x, u.y, ship.x, ship.y) <= 30 * 30) {
      if (ship.invuln <= 0) {
        destroyUfo();
        shipHit();
      }
    }
  }

  function update(dt) {
    updateStars(dt);
    updateShip(dt);
    updateBullets(dt);
    updateAsteroids(dt);
    updateUfo(dt);
    updateParticles(dt);
    updateFloaters(dt);
    updateCombo(dt);
    collide();
    handleWave(dt);
    state.shake *= Math.exp(-6 * dt);
    if (state.shake < 0.15) state.shake = 0;
  }

  function updateAttract(dt) {
    updateStars(dt);
    updateAsteroids(dt);
    updateParticles(dt);
    updateFloaters(dt);
    state.shake = 0;
  }

  function readInput() {
    return {
      left: !!keys['ArrowLeft'] || !!keys['KeyA'] || touchState.left,
      right: !!keys['ArrowRight'] || !!keys['KeyD'] || touchState.right,
      thrust: !!keys['ArrowUp'] || !!keys['KeyW'] || touchState.thrust,
      fire: !!keys['Space'] || touchState.fire
    };
  }

  function drawStars() {
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      var tw = 0.55 + 0.45 * Math.sin(state.time * 1.6 + s.phase);
      ctx.globalAlpha = (0.2 + s.depth * 0.6) * tw;
      ctx.fillStyle = s.depth > 0.78 ? '#bffcff' : '#dfe9ff';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawAsteroids() {
    for (var i = 0; i < state.asteroids.length; i++) {
      var a = state.asteroids[i];
      var col = AST_COLORS[a.tier];
      var n = a.verts.length;
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(a.a);
      ctx.beginPath();
      for (var k = 0; k < n; k++) {
        var ang = (k / n) * TAU;
        var rr = a.r * a.verts[k];
        var px = Math.cos(ang) * rr;
        var py = Math.sin(ang) * rr;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(9,13,28,0.78)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = col;
      ctx.shadowColor = col;
      ctx.shadowBlur = 15;
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.globalAlpha = 0.24;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(Math.cos(0.5) * a.r * 0.66, Math.sin(0.5) * a.r * 0.66);
      ctx.lineTo(Math.cos(2.3) * a.r * 0.6, Math.sin(2.3) * a.r * 0.6);
      ctx.lineTo(Math.cos(4.3) * a.r * 0.52, Math.sin(4.3) * a.r * 0.52);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawShip() {
    var ship = state.ship;
    if (!ship || !ship.alive) return;
    var blink = ship.invuln > 0 && Math.sin(state.time * 24) > 0 ? 0.34 : 1;

    ctx.save();
    ctx.translate(ship.x, ship.y);
    ctx.rotate(ship.a);
    ctx.globalAlpha = blink;

    if (ship.thrust > 0.04) {
      var flick = 0.55 + Math.random() * 0.45;
      var len = 8 + 18 * ship.thrust * flick;
      ctx.beginPath();
      ctx.moveTo(-9, -6.5);
      ctx.lineTo(-9 - len, 0);
      ctx.lineTo(-9, 6.5);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,180,84,0.92)';
      ctx.shadowColor = '#ff8a5c';
      ctx.shadowBlur = 18;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(-9, -3);
      ctx.lineTo(-9 - len * 0.55, 0);
      ctx.lineTo(-9, 3);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fill();
    }

    ctx.beginPath();
    ctx.moveTo(17, 0);
    ctx.lineTo(-11, -10);
    ctx.lineTo(-6, 0);
    ctx.lineTo(-11, 10);
    ctx.closePath();
    ctx.fillStyle = 'rgba(8,20,34,0.9)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#63f5ff';
    ctx.shadowColor = '#2bd7ff';
    ctx.shadowBlur = 20;
    ctx.stroke();

    ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.moveTo(3, 0);
    ctx.lineTo(-4, 0);
    ctx.strokeStyle = '#ff3ea5';
    ctx.shadowColor = '#ff3ea5';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    if (ship.invuln > 0) {
      ctx.save();
      ctx.globalAlpha = 0.32 + 0.26 * Math.sin(state.time * 8);
      ctx.strokeStyle = '#63f5ff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(ship.x, ship.y, 27, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawBullets() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (var i = 0; i < state.bullets.length; i++) {
      var b = state.bullets[i];
      ctx.strokeStyle = '#d8ffff';
      ctx.shadowColor = '#57f2ff';
      ctx.shadowBlur = 12;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - b.vx * 0.012, b.y - b.vy * 0.012);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawEnemyBullets() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < state.enemyBullets.length; i++) {
      var b = state.enemyBullets[i];
      ctx.beginPath();
      ctx.arc(b.x, b.y, 3.4, 0, TAU);
      ctx.fillStyle = '#ff7ac4';
      ctx.shadowColor = '#ff3ea5';
      ctx.shadowBlur = 16;
      ctx.fill();
    }
    ctx.restore();
  }

  function drawUfo() {
    var u = state.ufo;
    if (!u) return;
    var blink = Math.sin(state.time * 9 + u.phase) > 0;

    ctx.save();
    ctx.translate(u.x, u.y);

    ctx.beginPath();
    ctx.ellipse(0, 0, 31, 11, 0, 0, TAU);
    ctx.fillStyle = 'rgba(10,24,14,0.9)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#a6ff4d';
    ctx.shadowColor = '#9dff6b';
    ctx.shadowBlur = 18;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, -5, 11, Math.PI, 0);
    ctx.strokeStyle = '#d6ff9e';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.shadowBlur = 10;
    for (var i = -2; i <= 2; i++) {
      var on = (i + 2) % 2 === 0 ? blink : !blink;
      ctx.beginPath();
      ctx.arc(i * 10, 4, 2, 0, TAU);
      ctx.fillStyle = on ? '#ff3ea5' : '#ffd166';
      ctx.fill();
    }

    ctx.globalAlpha = 0.18;
    ctx.beginPath();
    ctx.ellipse(0, 16, 16, 26, 0, 0, TAU);
    ctx.fillStyle = '#9dff6b';
    ctx.fill();
    ctx.restore();
  }

  function drawParticles() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < state.particles.length; i++) {
      var p = state.particles[i];
      var t = p.life / p.maxLife;
      if (t <= 0) continue;
      ctx.globalAlpha = Math.min(1, t * 1.1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.35 + t * 0.75), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawFloaters() {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '600 13px "SF Mono", Menlo, Consolas, monospace';
    for (var i = 0; i < state.floaters.length; i++) {
      var f = state.floaters[i];
      var t = f.life / f.maxLife;
      ctx.globalAlpha = Math.max(0, t);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function render() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.drawImage(bgLayer, 0, 0, W, H);
    drawStars();

    var sh = reduced ? 0 : state.shake;
    var ox = 0;
    var oy = 0;
    if (sh > 0.2) {
      ox = rand(-sh, sh);
      oy = rand(-sh, sh);
    }

    ctx.save();
    ctx.translate(ox, oy);
    drawAsteroids();
    drawUfo();
    drawBullets();
    drawEnemyBullets();
    drawShip();
    drawParticles();
    drawFloaters();
    ctx.restore();
  }

  function frame(now) {
    var dt = (now - lastFrame) / 1000;
    lastFrame = now;
    if (!isFinite(dt) || dt < 0) dt = 0;
    dt = Math.min(dt, 0.05);

    if (state.mode === 'playing') {
      state.time += dt;
      update(dt);
    } else if (state.mode === 'menu') {
      state.time += dt;
      updateAttract(dt);
    } else if (state.mode === 'gameover') {
      state.time += dt;
      updateStars(dt);
      updateAsteroids(dt);
      updateParticles(dt);
      updateFloaters(dt);
      state.shake *= Math.exp(-6 * dt);
      if (state.shake < 0.15) state.shake = 0;
    }

    render();
    requestAnimationFrame(frame);
  }

  function keyIsGameControl(code) {
    return code === 'ArrowLeft' || code === 'ArrowRight' || code === 'ArrowUp' ||
      code === 'ArrowDown' || code === 'Space' || code === 'KeyA' || code === 'KeyD' ||
      code === 'KeyW' || code === 'KeyP' || code === 'Escape' || code === 'KeyM';
  }

  window.addEventListener('keydown', function (e) {
    var code = e.code;
    var active = document.activeElement;
    var onButton = active && (active.tagName === 'BUTTON' || active.tagName === 'A');

    if (onButton && (code === 'Space' || code === 'Enter')) return;

    if (keyIsGameControl(code)) e.preventDefault();
    if (e.repeat) return;

    ensureAudio();
    keys[code] = true;

    if (code === 'KeyM') {
      toggleMute();
      return;
    }

    if (code === 'KeyP' || code === 'Escape') {
      if (state.mode === 'playing') pauseGame();
      else if (state.mode === 'paused') resumeGame();
      return;
    }

    if (state.mode === 'menu' && (code === 'Enter' || code === 'Space')) {
      e.preventDefault();
      startGame();
      return;
    }

    if (state.mode === 'gameover' && (code === 'Enter' || code === 'Space')) {
      e.preventDefault();
      startGame();
    }
  });

  window.addEventListener('keyup', function (e) {
    delete keys[e.code];
  });

  window.addEventListener('blur', function () {
    keys = Object.create(null);
    setThrustSound(false);
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      keys = Object.create(null);
      setThrustSound(false);
      if (state.mode === 'playing') pauseGame();
      persistHigh();
    } else {
      lastFrame = performance.now();
    }
  });

  window.addEventListener('pagehide', persistHigh);

  window.addEventListener('pointerdown', function () {
    ensureAudio();
  }, { once: true, passive: true });

  window.addEventListener('keydown', function () {
    ensureAudio();
  }, { once: true });

  if (el.touch) {
    var pads = el.touch.querySelectorAll('[data-action]');
    for (var pi = 0; pi < pads.length; pi++) {
      (function (btn) {
        var action = btn.getAttribute('data-action');
        function press(e) {
          e.preventDefault();
          ensureAudio();
          touchState[action] = true;
          btn.classList.add('is-held');
          try { btn.setPointerCapture(e.pointerId); } catch (err) {}
        }
        function release(e) {
          if (e) e.preventDefault();
          touchState[action] = false;
          btn.classList.remove('is-held');
        }
        btn.addEventListener('pointerdown', press);
        btn.addEventListener('pointerup', release);
        btn.addEventListener('pointercancel', release);
        btn.addEventListener('lostpointercapture', release);
        btn.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      })(pads[pi]);
    }
  }

  if (el.start) el.start.addEventListener('click', startGame);
  if (el.restart) el.restart.addEventListener('click', startGame);
  if (el.resume) el.resume.addEventListener('click', resumeGame);
  if (el.quit) el.quit.addEventListener('click', quitToMenu);
  if (el.mute) el.mute.addEventListener('click', toggleMute);
  if (el.pause) {
    el.pause.addEventListener('click', function () {
      if (state.mode === 'playing') pauseGame();
      else if (state.mode === 'paused') resumeGame();
    });
  }

  if (motionQuery.addEventListener) {
    motionQuery.addEventListener('change', function (e) { reduced = e.matches; });
  } else if (motionQuery.addListener) {
    motionQuery.addListener(function (e) { reduced = e.matches; });
  }

  if (window.ResizeObserver) {
    var ro = new ResizeObserver(function () { resize(); });
    ro.observe(app);
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', function () {
    setTimeout(resize, 120);
  });

  resize();
  seedAttract();
  applyMute();
  syncHud(true);
  lastFrame = performance.now();
  requestAnimationFrame(frame);
})();
