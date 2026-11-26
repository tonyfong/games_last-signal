/* rover.js scaffold */
/* ═══════════════════════════════════════════════
   rover.js — 「漫遊車越野」即時小遊戲
   俯視角：世界向下捲動，玩家操控漫遊車閃避障礙物前往目的地
   ═══════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var SP = global.Sprites;
  var W = 192, H = 108;              /* 邏輯畫布尺寸（顯示時約 5 倍放大） */
  var HUD_H = 8;                     /* 上方 HUD 覆蓋的邏輯高度 */

  var canvas, ctx, overlay, ui = {};
  var g = null, cfg = null, onDone = null;
  var running = false, rafId = 0, lastT = 0;
  var keys = {};
  var pointer = { on: false, x: W / 2, y: H - 30 };
  var tile = null;

  /* ── 音效（無外部素材，用方波合成）────────── */
  var actx = null, engineOsc = null, engineGain = null;

  function audio() {
    try {
      if (!actx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        actx = new AC();
      }
      if (actx.state === 'suspended') actx.resume();
      return actx;
    } catch (e) { return null; }
  }

  function beep(freq, dur, type, vol) {
    var a = audio();
    if (!a) return;
    try {
      var o = a.createOscillator(), gn = a.createGain();
      o.type = type || 'square';
      o.frequency.setValueAtTime(freq, a.currentTime);
      gn.gain.setValueAtTime(vol == null ? 0.05 : vol, a.currentTime);
      gn.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
      o.connect(gn); gn.connect(a.destination);
      o.start(); o.stop(a.currentTime + dur);
    } catch (e) {}
  }

  function engineStart() {
    var a = audio();
    if (!a || engineOsc) return;
    try {
      engineOsc = a.createOscillator();
      engineGain = a.createGain();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 58;
      engineGain.gain.value = 0.018;
      engineOsc.connect(engineGain); engineGain.connect(a.destination);
      engineOsc.start();
    } catch (e) { engineOsc = null; }
  }

  function engineStop() {
    try { if (engineOsc) { engineOsc.stop(); engineOsc.disconnect(); } } catch (e) {}
    engineOsc = null; engineGain = null;
  }

  /* ── 地形底圖（預先產生一張可重複貼上的圖）── */
  function buildTile(terrain) {
    var t = document.createElement('canvas');
    t.width = 256; t.height = 256;
    var c = t.getContext('2d');
    c.imageSmoothingEnabled = false;
    c.fillStyle = terrain.bg;
    c.fillRect(0, 0, 256, 256);
    var seed = terrain.seed || 7;
    function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
    for (var i = 0; i < 420; i++) {
      var x = Math.floor(rnd() * 256), y = Math.floor(rnd() * 256);
      var s = rnd() < 0.85 ? 1 : 2;
      var v = rnd();
      c.fillStyle = v < 0.5 ? terrain.rockDark : (v < 0.85 ? terrain.rock : terrain.rockLight);
      c.fillRect(x, y, s, s);
    }
    /* 幾個大坑洞 */
    for (var k = 0; k < 7; k++) {
      var cx = Math.floor(rnd() * 256), cy = Math.floor(rnd() * 256);
      var r = 4 + Math.floor(rnd() * 9);
      c.fillStyle = terrain.hole;
      for (var dy = -r; dy <= r; dy++) {
        for (var dx = -r; dx <= r; dx++) {
          if (dx * dx + dy * dy <= r * r) c.fillRect(cx + dx, cy + dy, 1, 1);
        }
      }
    }
    return t;
  }

  /* ── 建立畫面 ────────────────────────────── */
  function build(cfgIn) {
    cfg = cfgIn;
    overlay = document.createElement('div');
    overlay.className = 'rover';
    overlay.innerHTML =
      '<div class="rover__frame">' +
        '<canvas id="roverCanvas" width="' + W + '" height="' + H + '"></canvas>' +
        '<div class="rover__hud">' +
          '<div class="rover__prog"><i></i><span class="rover__mark"></span></div>' +
          '<div class="rover__row">' +
            '<span class="rover__stat">車體 <b class="rover__hull"></b></span>' +
            '<span class="rover__stat">零件 <b class="rover__parts">0</b></span>' +
            '<span class="rover__stat rover__dist">0%</span>' +
          '</div>' +
        '</div>' +
        '<div class="rover__banner"></div>' +
      '</div>' +
      '<p class="rover__tip">← → 或 A／D 轉向（也可以用手指拖曳）</p>' +
      '<button class="rover__quit">撤退（放棄本次探險）</button>';

    document.body.appendChild(overlay);
    canvas = overlay.querySelector('#roverCanvas');
    ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ui.prog = overlay.querySelector('.rover__prog i');
    ui.hull = overlay.querySelector('.rover__hull');
    ui.parts = overlay.querySelector('.rover__parts');
    ui.dist = overlay.querySelector('.rover__dist');
    ui.banner = overlay.querySelector('.rover__banner');
    ui.mark = overlay.querySelector('.rover__mark');

    overlay.querySelector('.rover__quit').addEventListener('click', function () {
      finish({ success: false, retreated: true });
    });

    /* 指標操作 */
    function toLogical(e) {
      var r = canvas.getBoundingClientRect();
      pointer.x = (e.clientX - r.left) / r.width * W;
      pointer.y = (e.clientY - r.top) / r.height * H;
    }
    canvas.addEventListener('pointerdown', function (e) {
      pointer.on = true; toLogical(e); canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    canvas.addEventListener('pointermove', function (e) { if (pointer.on) toLogical(e); });
    window.addEventListener('pointerup', function () { pointer.on = false; });

    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
  }

  function onKey(e) {
    if (!running) return;
    var k = e.key.toLowerCase();
    if (['arrowleft','arrowright','arrowup','arrowdown','a','d','w','s',' '].indexOf(k) >= 0) {
      keys[k] = true;
      if (k === ' ') e.preventDefault();
    }
    if (k === 'escape') finish({ success: false, retreated: true });
  }

  function clearKeys() {
    keys = {};
    pointer.on = false;
  }

  /* ── 開局 ────────────────────────────────── */
  function reset() {
    var terrain = cfg.terrain;
    g = {
      dist: 0,
      target: cfg.length,
      scroll: 0,
      speed: terrain.speed,
      rover: { x: W / 2, y: H - 26, vx: 0, vy: 0 },
      hull: 3,
      parts: 0,
      data: 0,
      obs: [],
      pickups: [],
      spawnT: 0.9,
      invuln: 0,
      shake: 0,
      flash: 0,
      dust: [],
      over: null,
      msg: ''
    };
    tile = buildTile(terrain);
  }

  /* ── 障礙物生成 ──────────────────────────── */
  function spawnObstacle() {
    var pool = cfg.terrain.obstacles;
    var type = pool[Math.floor(Math.random() * pool.length)];
    var size = { rock: [12, 10], crate: [16, 10], debris: [7, 7], panel: [16, 5] }[type] || [10, 10];
    var x = 12 + Math.random() * (W - 24 - size[0]);
    var o = {
      type: type, x: x, y: -size[1] - 4,
      w: size[0], h: size[1],
      drift: (type === 'debris' ? (Math.random() - 0.5) * 26 : 0),
      wob: Math.random() * 6.28
    };
    if (type === 'crate') o.wob = Math.random() * 6.28;
    g.obs.push(o);

    if (Math.random() < cfg.terrain.supplyChance) {
      g.pickups.push({
        x: 14 + Math.random() * (W - 28 - 10),
        y: -12,
        w: 10, h: 9,
        data: Math.random() < 0.25 ? 1 : 0
      });
    }
  }

  /* ── 主迴圈 ──────────────────────────────── */
  function loop(t) {
    if (!running) return;
    var dt = Math.min(0.05, (t - lastT) / 1000 || 0);
    lastT = t;
    update(dt);
    draw();
    rafId = requestAnimationFrame(loop);
  }

  function update(dt) {
    if (g.over) {
      g.flash = Math.max(0, g.flash - dt * 2);
      return;
    }

    /* 前進 */
    var ramp = Math.min(1, g.dist / g.target);
    g.speed = cfg.terrain.speed * (1 + ramp * 0.42);
    g.scroll += g.speed * dt;
    g.dist = Math.min(g.target, g.dist + g.speed * dt);

    /* 操作 */
    var r = g.rover;
    var ax = 0, ay = 0;
    if (keys['arrowleft'] || keys['a']) ax -= 1;
    if (keys['arrowright'] || keys['d']) ax += 1;
    if (keys['arrowup'] || keys['w']) ay -= 1;
    if (keys['arrowdown'] || keys['s']) ay += 1;

    if (ax === 0 && ay === 0 && pointer.on) {
      var dx = pointer.x - r.x, dy = pointer.y - r.y;
      var d = Math.hypot(dx, dy);
      if (d > 3) { ax = dx / d; ay = dy / d; }
    }

    var ACC = 330, MAX = 105;
    r.vx += ax * ACC * dt;
    r.vy += ay * ACC * dt;
    var damp = Math.pow(0.0009, dt);
    r.vx *= damp; r.vy *= damp;
    if (Math.abs(r.vx) > MAX) r.vx = Math.sign(r.vx) * MAX;
    if (Math.abs(r.vy) > MAX) r.vy = Math.sign(r.vy) * MAX;
    r.x += r.vx * dt;
    r.y += r.vy * dt;

    /* 邊界 */
    var pad = 9;
    if (r.x < pad) { r.x = pad; r.vx *= -0.25; }
    if (r.x > W - pad) { r.x = W - pad; r.vx *= -0.25; }
    if (r.y < HUD_H + 8) { r.y = HUD_H + 8; r.vy *= -0.25; }
    if (r.y > H - 12) { r.y = H - 12; r.vy *= -0.25; }

    /* 引擎塵埃 */
    g.dust.push({ x: r.x, y: r.y + 5, life: 0.5, vx: (Math.random() - 0.5) * 8 });
    for (var d2 = g.dust.length - 1; d2 >= 0; d2--) {
      var p = g.dust[d2];
      p.life -= dt; p.y += g.speed * 0.25 * dt; p.x += p.vx * dt;
      if (p.life <= 0) g.dust.splice(d2, 1);
    }

    /* 生成障礙 */
    g.spawnT -= dt;
    if (g.spawnT <= 0) {
      spawnObstacle();
      g.spawnT = cfg.terrain.gap * (0.72 + Math.random() * 0.6);
    }

    /* 障礙物移動 */
    for (var i = g.obs.length - 1; i >= 0; i--) {
      var o = g.obs[i];
      o.y += g.speed * dt;
      if (o.drift) { o.wob += dt * 2; o.x += Math.sin(o.wob) * o.drift * dt; }
      if (o.type === 'crate') o.wob += dt * 3;
      if (o.y > H + 30) { g.obs.splice(i, 1); continue; }

      /* 碰撞 */
      if (g.invuln <= 0 && hit(r, o)) {
        g.hull -= 1;
        g.invuln = 1.1;
        g.shake = 1;
        g.flash = 1;
        if (o.type === 'crate') {
          g.parts += 1;
          beep(300, 0.12, 'square', 0.06);
        } else {
          beep(90, 0.18, 'sawtooth', 0.07);
        }
        g.obs.splice(i, 1);
        if (g.hull <= 0) {
          g.over = 'lose';
          g.msg = '漫遊車報廢了';
          beep(70, 0.5, 'sawtooth', 0.08);
          setTimeout(function () { finish({ success: false, parts: g.parts, data: g.data }); }, 900);
        }
      }
    }

    /* 資源箱 */
    for (var j = g.pickups.length - 1; j >= 0; j--) {
      var pk = g.pickups[j];
      pk.y += g.speed * dt;
      if (pk.y > H + 20) { g.pickups.splice(j, 1); continue; }
      if (hit(r, pk)) {
        g.parts += 1;
        g.data += pk.data;
        g.pickups.splice(j, 1);
        beep(760, 0.07, 'square', 0.05);
      }
    }

    if (g.invuln > 0) g.invuln -= dt;
    if (g.shake > 0) g.shake = Math.max(0, g.shake - dt * 3.2);
    if (g.flash > 0) g.flash = Math.max(0, g.flash - dt * 3.6);

    /* 引擎音高 */
    if (engineOsc && engineGain) {
      try {
        engineOsc.frequency.setTargetAtTime(52 + ramp * 46 + Math.abs(r.vx) * 0.3, actx.currentTime, 0.1);
        engineGain.gain.setTargetAtTime(0.014 + Math.abs(r.vx) * 0.00008, actx.currentTime, 0.1);
      } catch (e) {}
    }

    /* 到達 */
    if (g.dist >= g.target && !g.over) {
      g.over = 'win';
      g.msg = '抵達目的地';
      beep(880, 0.12, 'square', 0.06);
      setTimeout(function () { beep(1180, 0.18, 'square', 0.05); }, 120);
      setTimeout(function () { finish({ success: true, parts: g.parts, data: g.data }); }, 900);
    }

    updateHud();
  }

  function hit(r, o) {
    var rx = r.x - 8, ry = r.y - 5, rw = 16, rh = 11;
    return (rx < o.x + o.w && rx + rw > o.x && ry < o.y + o.h && ry + rh > o.y);
  }

  /* ── HUD ─────────────────────────────────── */
  function updateHud() {
    var pct = Math.round(g.dist / g.target * 100);
    ui.prog.style.width = pct + '%';
    ui.dist.textContent = pct + '%';
    ui.parts.textContent = g.parts;
    var h = '';
    for (var i = 0; i < 3; i++) h += (i < g.hull ? '◆' : '◇');
    ui.hull.textContent = h;
    ui.mark.style.left = pct + '%';
  }

  /* ── 繪製 ────────────────────────────────── */
  function draw() {
    var sx = 0, sy = 0;
    if (g.shake > 0) {
      sx = (Math.random() - 0.5) * 5 * g.shake;
      sy = (Math.random() - 0.5) * 5 * g.shake;
    }
    ctx.save();
    ctx.translate(Math.round(sx), Math.round(sy));

    /* 地形 */
    var off = g.scroll % 256;
    ctx.fillStyle = cfg.terrain.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(tile, 0, off - 256);
    ctx.drawImage(tile, 0, off);

    /* 目的地標記 */
    var prog = g.dist / g.target;
    if (prog > 0.86) {
      var y = HUD_H + (1 - (prog - 0.86) / 0.14) * (H - HUD_H) * 0.4 - 40;
      ctx.fillStyle = '#6ee7ff';
      ctx.fillRect(W / 2 - 9, Math.max(HUD_H, y), 18, 2);
      ctx.fillRect(W / 2 - 1, Math.max(HUD_H, y) - 4, 2, 10);
    }

    /* 塵埃 */
    ctx.fillStyle = 'rgba(190,205,225,0.30)';
    for (var d = 0; d < g.dust.length; d++) {
      var p = g.dust[d];
      ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
    }

    /* 障礙物 */
    for (var i = 0; i < g.obs.length; i++) {
      var o = g.obs[i];
      var name = o.type === 'rock' ? 'rock' : (o.type === 'crate' ? 'crate' : (o.type === 'debris' ? 'debris' : 'panel'));
      drawSprite(name, o.x, o.y, o.w, o.h, o.type === 'crate' ? o.wob : 0);
    }

    /* 資源箱 */
    for (var j = 0; j < g.pickups.length; j++) {
      var pk = g.pickups[j];
      drawSprite('supply', pk.x, pk.y, pk.w, pk.h, 0);
    }

    /* 漫遊車 */
    if (!(g.invuln > 0 && Math.floor(g.invuln * 12) % 2 === 0)) {
      drawSprite('rover', g.rover.x - 9, g.rover.y - 6, 18, 13, 0);
    }

    ctx.restore();

    /* 撞擊白閃 */
    if (g.flash > 0) {
      ctx.fillStyle = 'rgba(255,255,255,' + (g.flash * 0.35).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
    }
    /* 暗角 */
    var grd = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.95);
    grd.addColorStop(0, 'rgba(0,0,0,0)');
    grd.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, W, H);

    if (g.over && g.msg) {
      ctx.fillStyle = 'rgba(4,7,14,0.55)';
      ctx.fillRect(0, HUD_H, W, H - HUD_H);
      ctx.fillStyle = g.over === 'win' ? '#06d6a0' : '#ef476f';
      ctx.fillRect(W / 2 - 40, H / 2 - 2, 80, 3);
    }
  }

  var spriteCache = {};
  function drawSprite(name, x, y, w, h, wob) {
    if (!spriteCache[name]) {
      var cv = SP.spriteCanvas(name, 1);
      spriteCache[name] = cv;
    }
    var img = spriteCache[name];
    if (wob) {
      ctx.save();
      ctx.translate(Math.round(x + w / 2), Math.round(y + h / 2));
      ctx.rotate(wob);
      ctx.drawImage(img, -Math.round(w / 2), -Math.round(h / 2), w, h);
      ctx.restore();
    } else {
      ctx.drawImage(img, Math.round(x), Math.round(y), w, h);
    }
  }

    /* ── 啟動 / 結束 ─────────────────────────── */
  var finished = false;

  function start(cfgIn, done) {
    /* 保險：若上一場還在進行，先收掉，避免疊兩層畫面 */
    if (overlay) {
      running = false;
      cancelAnimationFrame(rafId);
      engineStop();
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      overlay = null; canvas = null; ctx = null;
    }
    onDone = done;
    finished = false;
    build(cfgIn);
    reset();
    running = true;
    lastT = (window.performance && performance.now()) ? performance.now() : Date.now();
    engineStart();
    rafId = requestAnimationFrame(loop);
  }

  function finish(result) {
    if (finished) return;
    finished = true;
    running = false;
    cancelAnimationFrame(rafId);
    engineStop();
    clearKeys();
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('keyup', onKey);

    if (ui.banner) {
      ui.banner.textContent = result.retreated ? '撤退' : (result.success ? '抵達目的地' : '漫遊車報廢');
      ui.banner.classList.add('is-on');
      ui.banner.classList.toggle('is-bad', !result.success && !result.retreated);
    }

    var payload = {
      success: !!result.success,
      retreated: !!result.retreated,
      parts: result.parts || 0,
      data: result.data || 0,
      terrainName: (cfg && cfg.terrainName) || ''
    };

    setTimeout(function () {
      if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
      overlay = null; canvas = null; ctx = null;
      if (onDone) onDone(payload);
    }, result.retreated ? 250 : 800);
  }

  global.Rover = {
    start: start,
    stop: function () { finish({ success: false, retreated: true }); }
  };
})(window);
