/* ui.js scaffold */
/* ═══════════════════════════════════════════════
   ui.js — 畫面繪製與互動
   ═══════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var D = global.GameData, S = global.GameStory, G = global.Game, SP = global.Sprites;
  var $ = function (id) { return document.getElementById(id); };

  var state = null;
  var currentModal = null;
  var busy = false;
  var lastWarnDay = 0;

  /* 搜索隊倒數提示 */
  function searchPartyWarning() {
    if (!state || state.day < 42) return;
    var left = 60 - state.day;
    if (left > 0 && state.day % 4 === 0 && state.day !== lastWarnDay) {
      lastWarnDay = state.day;
      flash('採掘署搜索隊預估還有 ' + left + ' 天抵達鐵冠帶外緣。', 'bad');
    } else if (left <= 0 && state.day % 6 === 0 && state.day !== lastWarnDay) {
      lastWarnDay = state.day;
      flash('搜索隊的外圈探照燈已經掃到帶上了。他們會找到一艘空船，或是一個人。', 'bad');
    }
  }

  /* ── 小工具 ────────────────────────────────── */

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function clear(n) { while (n && n.firstChild) n.removeChild(n.firstChild); }

  function spriteEl(name, scale) {
    var cv = SP.spriteCanvas(name, scale || 3);
    cv.style.imageRendering = 'pixelated';
    return cv;
  }

  function resName(key) {
    var r = D.RES.filter(function (x) { return x.key === key; })[0];
    return r ? r.name : key;
  }

  /* ── 浮動提示 ──────────────────────────────── */

  function flash(text, kind) {
    var wrap = $('flash');
    if (!wrap) return;
    var n = el('div', 'toast toast--' + (kind || 'info'), text);
    wrap.appendChild(n);
    setTimeout(function () { n.classList.add('is-out'); }, 3200);
    setTimeout(function () { if (n.parentNode) n.parentNode.removeChild(n); }, 3800);
  }

  /* ── HUD ───────────────────────────────────── */

  function renderHud() {
    $('hudDay').textContent = state.day;
    var obj = G.objectives(state);
    $('hudChapter').textContent = obj.chapter.title;

    var box = $('hudRes');
    clear(box);
    D.RES.forEach(function (r) {
      var v = state.res[r.key], cap = state.caps[r.key] || 100;
      var pct = cap > 0 ? Math.max(0, Math.min(100, (v / cap) * 100)) : 0;
      var low = r.vital && v <= 25;

      var box2 = el('div', 'res' + (low ? ' is-low' : ''));
      box2.title = r.name + ' ' + v + ' / ' + cap;

      var ic = spriteEl(r.icon, 2);
      ic.className = 'res__icon';
      box2.appendChild(ic);

      var body = el('div', 'res__body');
      var bar = el('div', 'res__bar');
      var fill = el('div', 'res__fill');
      fill.style.width = pct + '%';
      fill.style.background = r.color;
      bar.appendChild(fill);
      body.appendChild(bar);
      body.appendChild(el('div', 'res__txt', r.name + ' ' + Math.round(v)));
      box2.appendChild(body);
      box.appendChild(box2);
    });

    /* 信任與訊號 */
    var trust = el('div', 'res');
    var ti = spriteEl('icoTrust', 2); ti.className = 'res__icon';
    trust.appendChild(ti);
    var tb = el('div', 'res__body');
    var tbar = el('div', 'res__bar');
    var tfill = el('div', 'res__fill');
    tfill.style.width = state.trust + '%';
    tfill.style.background = state.trust >= 60 ? '#06d6a0' : (state.trust >= 35 ? '#ffd166' : '#ef476f');
    tbar.appendChild(tfill);
    tb.appendChild(tbar);
    tb.appendChild(el('div', 'res__txt', '信任 ' + state.trust));
    trust.appendChild(tb);
    box.appendChild(trust);

    var sig = el('div', 'res');
    var si = spriteEl('icoData', 2); si.className = 'res__icon';
    sig.appendChild(si);
    var sb = el('div', 'res__body');
    var sbar = el('div', 'res__bar');
    var sfill = el('div', 'res__fill');
    sfill.style.width = state.signal + '%';
    sfill.style.background = '#a78bfa';
    sbar.appendChild(sfill);
    sb.appendChild(sbar);
    sb.appendChild(el('div', 'res__txt', '訊號 ' + state.signal));
    sig.appendChild(sb);
    box.appendChild(sig);
  }

  /* ── 左側面板 ──────────────────────────────── */

  function renderSide() {
    var loc = D.LOCATIONS[state.loc];

    var art = $('locArt'); clear(art);
    art.appendChild(spriteEl(loc.sprite, 3));

    $('locName').textContent = loc.name;
    $('locDesc').textContent = loc.desc;

    var buddy = $('buddyFace'); clear(buddy);
    buddy.appendChild(spriteEl('buddy', 3));
    var card = buddy.parentNode;
    card.classList.toggle('is-distant', state.trust < 35);
    $('buddyTrust').textContent = '信任 ' + state.trust;
    if (!card.dataset.line) $('buddyLine').textContent = G.sproutLine(state);

    var obj = G.objectives(state);
    var q = $('questList'); clear(q);
    obj.goals.forEach(function (g) {
      var li = el('li', g.done ? 'is-done' : '', g.text + (g.note ? '（' + g.note + '）' : ''));
      q.appendChild(li);
    });
  }

  /* ── 星圖 ──────────────────────────────────── */

  function renderMap() {
    var map = $('starMap');
    Array.prototype.slice.call(map.querySelectorAll('.node')).forEach(function (n) { map.removeChild(n); });

    var svg = $('mapLinks');
    clear(svg);
    D.EDGES.forEach(function (e) {
      var A = D.LOCATIONS[e.a], B = D.LOCATIONS[e.b];
      var ln = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      ln.setAttribute('x1', A.x); ln.setAttribute('y1', A.y);
      ln.setAttribute('x2', B.x); ln.setAttribute('y2', B.y);
      var fromCurrent = (e.a === state.loc || e.b === state.loc);
      var knownBoth = G.isKnown(state, e.a) && G.isKnown(state, e.b);
      ln.setAttribute('class', fromCurrent && knownBoth ? 'is-open' : 'is-locked');
      svg.appendChild(ln);
    });

    Object.keys(D.LOCATIONS).forEach(function (id) {
      var loc = D.LOCATIONS[id];
      var known = G.isKnown(state, id);
      var current = state.loc === id;

      var btn = el('button', 'node' + (current ? ' is-current' : '') + (known ? ' is-known' : ' is-unknown'));
      btn.style.left = loc.x + '%';
      btn.style.top = loc.y + '%';
      btn.title = known ? loc.name : '未探索區域';

      var cv = spriteEl(loc.sprite, 3);
      if (!known) cv.style.opacity = '0.28';
      btn.appendChild(cv);
      btn.appendChild(el('span', 'node__label', known ? loc.name : '？？？'));

      btn.addEventListener('click', function () { onNodeClick(id); });
      map.appendChild(btn);
    });
  }

  function onNodeClick(id) {
    if (busy || !state) return;
    if (id === state.loc) { $('mapHint').textContent = '你正在這裡。'; return; }
    var e = G.edgeBetween(state.loc, id);
    if (!e) {
      $('mapHint').textContent = '那個方向目前沒有可用的航線。';
      return;
    }
    if (!G.isKnown(state, id)) {
      $('mapHint').textContent = '那個方向還一片空白。先去別處看看。';
      return;
    }
    $('mapHint').textContent = '正在航行到 ' + D.LOCATIONS[id].name + '（' + e.days + ' 天）…';
    var out = G.travel(state, id);
    handleResult(out);
    $('mapHint').textContent = '點擊相連的星點即可移動';
  }

  /* ── 動作列表 ──────────────────────────────── */

  function renderPlace() {
    var box = $('placeActions');
    clear(box);
    G.availableActions(state).forEach(function (a) {
      var btn = el('button', 'action');
      btn.appendChild(el('div', 'action__name', a.name));
      btn.appendChild(el('div', 'action__desc', a.desc));
      var costTxt = costText(a.cost);
      var line = el('div', 'action__cost');
      if (costTxt) { line.innerHTML = costTxt + (a.gainText ? '　<span class="cost-none">' + a.gainText + '</span>' : ''); }
      else if (a.gainText) { line.innerHTML = '<span class="cost-none">' + a.gainText + '</span>'; }
      if (a.disabled) {
        line.innerHTML += '　<span class="cost-dn">' + a.reason + '</span>';
        btn.disabled = true;
      }
      btn.appendChild(line);
      btn.addEventListener('click', function () {
        if (busy) return;
        var out = G.act(state, a.id);
        handleResult(out);
      });
      box.appendChild(btn);
    });
  }

  function costText(cost) {
    if (!cost) return '';
    var parts = [];
    Object.keys(cost).forEach(function (k) {
      parts.push('<span class="cost-dn">' + resName(k) + ' -' + cost[k] + '</span>');
    });
    return parts.join('　');
  }

    /* ── 彈窗 ──────────────────────────────────── */

  function showModal(m) {
    currentModal = m;
    var box = $('modalBox');
    clear(box);
    if (m.kicker) box.appendChild(el('p', 'modal__kicker', m.kicker));
    box.appendChild(el('h2', 'modal__title', m.title));
    box.appendChild(el('p', 'modal__text', m.text));
    var ch = el('div', 'modal__choices');
    m.choices.forEach(function (c, i) {
      var b = el('button', 'choice');
      b.appendChild(el('div', 'choice__label', c.label));
      if (c.hint) b.appendChild(el('div', 'choice__hint', c.hint));
      if (c.disabled) {
        b.appendChild(el('div', 'choice__cost', '<span class="cost-dn">' + c.reason + '</span>'));
        b.disabled = true;
      } else {
        var ct = costText(c.raw && c.raw.cost);
        if (ct) b.appendChild(el('div', 'choice__cost', ct));
      }
      b.addEventListener('click', function () {
        if (m.onPick) m.onPick(i);
        else pickChoice(i);
      });
      ch.appendChild(b);
    });
    box.appendChild(ch);
    $('modal').hidden = false;
  }

  function pickChoice(i) {
    if (!currentModal || busy) return;
    var m = currentModal;
    currentModal = null;
    $('modal').hidden = true;
    var out = G.resolve(state, m, i);
    handleResult(out);
  }

  /* ── 開場動畫 ──────────────────────────────── */

  function showIntro(onDone) {
    var idx = 0;
    function step() {
      var line = S.INTRO[idx];
      var who = line.speaker === 'narr' ? '序章' : (line.speaker === 'sprout' ? '小芽' : '林小星');
      var last = idx >= S.INTRO.length - 1;
      var m = {
        kind: 'intro', kicker: who,
        title: line.speaker === 'narr' ? '最後的訊號' : (line.speaker === 'sprout' ? '小芽（農業 AI）' : '林小星（14 歲 · 見習礦工）'),
        text: line.text,
        choices: [{ label: last ? '開始漂流' : '繼續', hint: '', disabled: false, reason: '', raw: {} }],
        onPick: function () {
          idx++;
          if (idx >= S.INTRO.length) {
            currentModal = null;
            $('modal').hidden = true;
            onDone();
          } else {
            step();
          }
        }
      };
      showModal(m);
    }
    step();
  }

  /* ── 結局 ──────────────────────────────────── */

  function showEnding(id) {
    var info = G.endingInfo({ ending: id, day: state.day });
    if (!info) return;
    currentModal = null;
    var box = $('modalBox');
    clear(box);
    var wrap = el('div', 'ending');
    wrap.appendChild(el('p', 'ending__label', info.label));
    wrap.appendChild(el('h2', 'ending__title', info.title));
    wrap.appendChild(el('p', 'ending__body', info.body));

    var stats = el('div', 'ending__stats');
    function chip(label, value) {
      var c = el('span', 'tag', label + ' ' + value);
      stats.appendChild(c);
    }
    chip('存活', state.day + ' 天');
    chip('信任', state.trust);
    chip('訊號解碼', state.signal);
    chip('裝備', state.tech.length + ' 項');
    chip('造訪', Object.keys(state.visited).length + ' 處');
    wrap.appendChild(stats);

    var ch = el('div', 'modal__choices');
    var b1 = el('button', 'choice');
    b1.appendChild(el('div', 'choice__label', '回到標題'));
    b1.addEventListener('click', function () { $('modal').hidden = true; toTitle(); });
    ch.appendChild(b1);

    var b2 = el('button', 'choice');
    b2.appendChild(el('div', 'choice__label', '看完整日誌'));
    b2.addEventListener('click', function () { openDrawer('journal'); });
    ch.appendChild(b2);

    var b3 = el('button', 'choice');
    b3.appendChild(el('div', 'choice__label', '重新開始這一次航行'));
    b3.addEventListener('click', function () { $('modal').hidden = true; startNewGame(); });
    ch.appendChild(b3);

    wrap.appendChild(ch);
    box.appendChild(wrap);
    $('modal').hidden = false;
    G.save(state);
  }

  /* ── 抽屜 ──────────────────────────────────── */

  function openDrawer(kind) {
    var dr = $('drawer');
    var panel = $('drawerPanel');
    clear(panel);

    var head = el('div', 'drawer__head');
    var titles = { journal: '航行日誌', tech: '裝備與科技', menu: '選單' };
    head.appendChild(el('h3', 'drawer__title', titles[kind] || '選單'));
    var close = el('button', 'icon-btn', '✕');
    close.addEventListener('click', closeDrawer);
    head.appendChild(close);
    panel.appendChild(head);

    if (kind === 'journal') renderJournal(panel);
    else if (kind === 'tech') renderTech(panel);
    else renderMenu(panel);

    dr.hidden = false;
  }

  function closeDrawer() { $('drawer').hidden = true; }

  function renderJournal(panel) {
    var logs = el('div', 'logs');
    if (!state.log.length) {
      logs.appendChild(el('p', 'hint', '還沒有任何紀錄。'));
    }
    state.log.slice().reverse().forEach(function (l) {
      var n = el('div', 'log log--' + (l.k || 'info'));
      n.appendChild(el('span', 'log__day', '第 ' + l.d + ' 天'));
      n.appendChild(document.createTextNode(l.t));
      logs.appendChild(n);
    });
    panel.appendChild(logs);

    var b = el('button', 'btn btn--danger btn--sm', '刪除整份日誌');
    b.style.marginTop = '16px';
    b.addEventListener('click', function () {
      if (!confirm('確定要刪除整份日誌嗎？有些事情，記得比較重。')) return;
      var r = G.deleteJournal(state);
      G.save(state);
      flash(r.text, 'bad');
      renderSide();
      openDrawer('journal');
    });
    panel.appendChild(b);
  }

  function renderTech(panel) {
    var list = el('div', 'tech');
    Object.keys(D.TECH).forEach(function (tid) {
      var spec = D.TECH[tid];
      var owned = G.hasTech(state, tid);
      var whereOk = spec.where === 'any' || spec.where === state.loc;
      var item = el('div', 'tech__item' + (owned ? ' is-owned' : '') + (!owned && !whereOk ? ' is-locked' : ''));
      item.appendChild(el('div', 'tech__name', spec.name));
      item.appendChild(el('p', 'tech__desc', spec.desc));
      var meta = el('div', 'tech__meta');
      Object.keys(spec.cost || {}).forEach(function (k) {
        meta.appendChild(el('span', 'tag', resName(k) + ' ' + spec.cost[k]));
      });
      if (owned) meta.appendChild(el('span', 'tag tag--own', '已建造'));
      else if (spec.where !== 'any') {
        var wn = D.LOCATIONS[spec.where] ? D.LOCATIONS[spec.where].name : spec.where;
        meta.appendChild(el('span', 'tag tag--where', whereOk ? '可在此建造' : '需在 ' + wn + ' 建造'));
      }
      item.appendChild(meta);
      list.appendChild(item);
    });
    panel.appendChild(list);
  }

  function renderMenu(panel) {
    var box = el('div', 'menu-list');

    var b1 = el('button', 'btn btn--sm btn--wide', '繼續遊戲');
    b1.addEventListener('click', closeDrawer);
    box.appendChild(b1);

    var b2 = el('button', 'btn btn--sm btn--wide', '立即存檔');
    b2.addEventListener('click', function () {
      G.save(state);
      flash('已存檔。', 'good');
    });
    box.appendChild(b2);

    var b3 = el('button', 'btn btn--sm btn--wide', '回標題畫面（進度已保存）');
    b3.addEventListener('click', function () { closeDrawer(); toTitle(); });
    box.appendChild(b3);

    var b4 = el('button', 'btn btn--sm btn--wide btn--danger', '刪除存檔並重新開始');
    b4.addEventListener('click', function () {
      if (!confirm('確定要刪除存檔嗎？')) return;
      G.clearSave();
      closeDrawer();
      startNewGame();
    });
    box.appendChild(b4);

    panel.appendChild(box);

    var p = el('p', 'hint', '每次行動都會自動存檔，可以關掉遊戲再回來。');
    p.style.marginTop = '18px';
    panel.appendChild(p);
  }

    /* ── 流程控制 ──────────────────────────────── */

  function renderAll() {
    if (!state) return;
    renderHud();
    renderSide();
    renderMap();
    renderPlace();
  }

  function handleResult(out) {
    if (!out) return;
    (out.logs || []).forEach(function (l) { flash(l.text, l.kind); });
    renderAll();
    searchPartyWarning();
    if (out.ended) {
      showEnding(out.ended.id);
      G.save(state);
      return;
    }
    if (out.mini) {
      G.save(state);
      global.Rover.start(out.mini, function (result) {
        handleResult(G.resolveRover(state, result));
      });
      return;
    }
    if (out.modal) showModal(out.modal);
    G.save(state);
  }

  function setState(s) {
    state = s;
    renderAll();
  }

  function startNewGame() {
    var s = G.newState();
    setState(s);
    $('screenTitle').classList.remove('is-active');
    $('screenGame').classList.add('is-active');
    showIntro(function () {
      renderAll();
      G.save(state);
      flash('提示：每個動作都會消耗一天。先把氧氣與飲水顧好。', 'story');
    });
  }

  function continueGame() {
    var s = G.load();
    if (!s) { flash('沒有找到存檔。', 'bad'); return false; }
    setState(s);
    $('screenTitle').classList.remove('is-active');
    $('screenGame').classList.add('is-active');
    if (s.ending) { showEnding(s.ending); }
    else { flash('歡迎回來。已經是第 ' + s.day + ' 天了。', 'good'); }
    return true;
  }

  function toTitle() {
    G.save(state);
    $('screenGame').classList.remove('is-active');
    $('screenTitle').classList.add('is-active');
    $('btnContinue').disabled = !G.hasSave();
    $('modal').hidden = true;
    closeDrawer();
  }

  /* ── 標題背景 ──────────────────────────────── */

  function initTitleBg() {
    var cv = $('titleBg');
    if (!cv) return;
    var ctx = cv.getContext('2d');
    var stars = [];

    function resize() {
      var w = cv.clientWidth || window.innerWidth;
      var h = cv.clientHeight || window.innerHeight;
      cv.width = w; cv.height = h;
      stars = [];
      var n = Math.max(60, Math.floor((w * h) / 5200));
      for (var i = 0; i < n; i++) {
        stars.push({ x: Math.random() * w, y: Math.random() * h, z: Math.random(), tw: Math.random() * 6.28 });
      }
    }
    resize();
    window.addEventListener('resize', resize);

    function frame(t) {
      var w = cv.width, h = cv.height;
      ctx.fillStyle = '#070b16';
      ctx.fillRect(0, 0, w, h);

      /* 木星弧線 */
      var pr = Math.max(w, h) * 0.42;
      var g = ctx.createRadialGradient(w * 0.78, h * 1.28, pr * 0.55, w * 0.78, h * 1.28, pr);
      g.addColorStop(0, '#3a2f46');
      g.addColorStop(0.55, '#1b1c30');
      g.addColorStop(1, 'rgba(7,11,22,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(w * 0.78, h * 1.28, pr, 0, Math.PI * 2);
      ctx.fill();

      for (var i = 0; i < stars.length; i++) {
        var s = stars[i];
        var a = 0.25 + s.z * 0.75 * (0.6 + 0.4 * Math.sin(t / 700 + s.tw));
        var sz = s.z > 0.86 ? 2 : 1;
        ctx.fillStyle = 'rgba(214,232,255,' + a.toFixed(3) + ')';
        ctx.fillRect(Math.floor(s.x), Math.floor(s.y), sz, sz);
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  /* ── 對外 ──────────────────────────────────── */

  global.UI = {
    init: function () {
      initTitleBg();
      $('btnContinue').disabled = !G.hasSave();
      $('drawer').addEventListener('click', function (e) {
        if (e.target && e.target.getAttribute && e.target.getAttribute('data-close')) closeDrawer();
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
          if (!$('modal').hidden) { $('modal').hidden = true; currentModal = null; }
          else if (!$('drawer').hidden) closeDrawer();
        }
      });
    },
    setState: setState,
    startNewGame: startNewGame,
    continueGame: continueGame,
    toTitle: toTitle,
    flash: flash,
    openDrawer: openDrawer,
    closeDrawer: closeDrawer,
    renderAll: renderAll,
    handleResult: handleResult,
    showEnding: showEnding,
    getState: function () { return state; }
  };
})(window);
