/* game.js scaffold */
/* ═══════════════════════════════════════════════
   game.js — 回合制引擎、資源、事件判定、存檔
   ═══════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var D = global.GameData;
  var S = global.GameStory;
  var SAVE_KEY = 'lastsignal.save.v1';
  var EVENT_CHANCE = 0.34;

  /* ── 狀態 ──────────────────────────────────── */

  function newState() {
    return {
      v: 1,
      day: 1,
      loc: 'pod',
      res: { oxygen: 78, water: 72, food: 68, power: 58, parts: 6, data: 0 },
      caps: { oxygen: 100, water: 100, food: 100, power: 100, parts: 30, data: 20 },
      trust: 52,
      signal: 0,
      tech: [],
      flags: {},
      visited: { pod: true },
      log: [],
      seenEvents: [],
      deletedLogs: 0,
      ending: null,
      lastEventId: null
    };
  }

  /* ── 工具 ──────────────────────────────────── */

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  function neighbors(id) {
    var out = [];
    D.EDGES.forEach(function (e) {
      if (e.a === id) out.push(e.b);
      else if (e.b === id) out.push(e.a);
    });
    return out;
  }

  function edgeBetween(a, b) {
    for (var i = 0; i < D.EDGES.length; i++) {
      var e = D.EDGES[i];
      if ((e.a === a && e.b === b) || (e.a === b && e.b === a)) return e;
    }
    return null;
  }

  function isKnown(state, id) {
    if (state.visited[id]) return true;
    var ns = neighbors(id);
    for (var i = 0; i < ns.length; i++) if (state.visited[ns[i]]) return true;
    return false;
  }

  function hasTech(state, id) { return state.tech.indexOf(id) >= 0; }

  function produceOf(state) {
    var p = { oxygen: 0, water: 0, food: 0, power: 0 };
    state.tech.forEach(function (t) {
      var spec = D.TECH[t];
      if (!spec || !spec.produce) return;
      Object.keys(spec.produce).forEach(function (k) { p[k] += spec.produce[k]; });
    });
    return p;
  }

  function armorOf(state) {
    var a = 0;
    state.tech.forEach(function (t) {
      var spec = D.TECH[t];
      if (spec && spec.armor && spec.armor > a) a = spec.armor;
    });
    return a;
  }

  function log(state, text, kind) {
    state.log.push({ d: state.day, t: text, k: kind || 'info' });
    if (state.log.length > 300) state.log.shift();
  }

  function gainRes(state, map, kind) {
    Object.keys(map || {}).forEach(function (k) {
      var cap = state.caps[k];
      state.res[k] = clamp(state.res[k] + map[k], 0, cap);
    });
  }

  function lackOf(state, cost) {
    if (!cost) return null;
    var miss = [];
    Object.keys(cost).forEach(function (k) {
      if (state.res[k] < cost[k]) {
        miss.push(D.RES.filter(function (r) { return r.key === k; })[0].name + ' 缺 ' + (cost[k] - state.res[k]));
      }
    });
    return miss.length ? miss.join('、') : null;
  }

  /* ── 每日維持 ──────────────────────────────── */

  function advanceDays(state, days, burden) {
    var notes = [];
    for (var i = 0; i < days; i++) {
      state.day += 1;

      Object.keys(D.UPKEEP).forEach(function (k) {
        state.res[k] = clamp(state.res[k] - D.UPKEEP[k], 0, state.caps[k]);
      });
      if (burden) {
        Object.keys(burden).forEach(function (k) {
          state.res[k] = clamp(state.res[k] - burden[k], 0, state.caps[k]);
        });
      }

      var prod = produceOf(state);
      var gained = [];
      Object.keys(prod).forEach(function (k) {
        if (prod[k] > 0) {
          var before = state.res[k];
          state.res[k] = clamp(state.res[k] + prod[k], 0, state.caps[k]);
          if (state.res[k] > before) gained.push(D.RES.filter(function (r) { return r.key === k; })[0].name + ' +' + (state.res[k] - before));
        }
      });
      if (gained.length) notes.push({ text: '自動產出：' + gained.join('、'), kind: 'good' });
    }
    return notes;
  }

  function checkFailure(state) {
    if (state.ending) return state.ending;
    var order = [
      { key: 'oxygen', end: 'blackout' },
      { key: 'water', end: 'thirst' },
      { key: 'food', end: 'starve' },
      { key: 'power', end: 'deadpower' }
    ];
    for (var i = 0; i < order.length; i++) {
      if (state.res[order[i].key] <= 0) return order[i].end;
    }
    if (state.deletedLogs >= 3 && state.trust <= 25) return 'manual';
    return null;
  }

  /* ── 條件檢查 ──────────────────────────────── */

  function checkRequire(req, state) {
    if (!req) return { ok: true };
    if (req.tech && !hasTech(state, req.tech)) return { ok: false, reason: '尚未擁有：' + (D.TECH[req.tech] ? D.TECH[req.tech].name : req.tech) };
    if (req.radio && !hasTech(state, 'radio')) return { ok: false, reason: '需要：深空電台' };
    if (req.decoder && !hasTech(state, 'decoder')) return { ok: false, reason: '需要：訊號解析儀' };
    if (req.cargo && !hasTech(state, 'cargo')) return { ok: false, reason: '需要：儲存擴充' };
    if (req.seeds && !state.flags.haveSeeds) return { ok: false, reason: '需要：希望號的種子庫' };
    if (req.signal && state.signal < req.signal) return { ok: false, reason: '需要：訊號解碼 ≥ ' + req.signal + '（目前 ' + state.signal + '）' };
    if (req.trust && state.trust < req.trust) return { ok: false, reason: '需要：信任 ≥ ' + req.trust + '（目前 ' + state.trust + '）' };
    return { ok: true };
  }

  function normalizeChoices(raw, state) {
    return raw.map(function (c) {
      var disabled = false, reason = '';
      var r = checkRequire(c.require, state);
      if (!r.ok) { disabled = true; reason = r.reason; }
      if (!disabled) {
        var miss = lackOf(state, c.cost);
        if (miss) { disabled = true; reason = '資源不足：' + miss; }
      }
      return { label: c.label, hint: c.hint || '', disabled: disabled, reason: reason, raw: c };
    });
  }

    /* ── 可用動作清單 ──────────────────────────── */

  function availableActions(state) {
    var list = [];
    var loc = D.LOCATIONS[state.loc];

    Object.keys(D.ACTIONS).forEach(function (k) {
      var spec = D.ACTIONS[k];
      var miss = lackOf(state, spec.cost);
      list.push({
        kind: 'act', id: 'act:' + k, name: spec.name, desc: spec.desc,
        cost: spec.cost || {}, gainText: spec.gainText || '', days: spec.days || 1,
        disabled: !!miss, reason: miss ? '資源不足：' + miss : ''
      });
    });

    if (loc.terrain && D.TERRAINS[loc.terrain]) {
      list.push({
        kind: 'act', id: 'act:rover',
        name: '駕駛漫遊車越野',
        desc: '把逃生艙裡那台舊漫遊車開出去，穿越' + D.TERRAINS[loc.terrain].name + '。路上會撞上東西，也會撞見別人留下的東西。',
        cost: { power: 5 }, gainText: '抵達可得零件與資料', days: 1,
        disabled: state.res.power < 5, reason: state.res.power < 5 ? '電力不足（需要 5）' : ''
      });
    }

    (loc.actions || []).forEach(function (k) {
      var spec = D.PLACE_ACTIONS[k];
      if (!spec) return;
      var miss = lackOf(state, spec.cost);
      var r = checkRequire({ tech: spec.require }, state);
      list.push({
        kind: 'place', id: 'place:' + k, name: spec.name, desc: spec.desc,
        cost: spec.cost || {}, gainText: spec.gainText || '', days: spec.days || 1,
        disabled: !!miss || !r.ok,
        reason: !r.ok ? r.reason : (miss ? '資源不足：' + miss : '')
      });
    });

    list.push({
      kind: 'explore', id: 'explore', name: '深度探索',
      desc: '翻遍這個地方的每一個角落。可能找到東西，也可能找到麻煩。',
      cost: { power: 2 }, gainText: '依地點而異', days: 1,
      disabled: state.res.power < 2, reason: state.res.power < 2 ? '電力不足' : ''
    });

    Object.keys(D.TECH).forEach(function (tid) {
      var spec = D.TECH[tid];
      if (hasTech(state, tid)) return;
      if (spec.where !== 'any' && spec.where !== state.loc) return;
      var miss = lackOf(state, spec.cost);
      list.push({
        kind: 'build', id: 'build:' + tid, name: '建造：' + spec.name,
        desc: spec.desc, cost: spec.cost || {}, gainText: '建造需 1 天', days: 1,
        disabled: !!miss, reason: miss ? '資源不足：' + miss : ''
      });
    });

    var canFinal = (state.loc === 'beacon' && hasTech(state, 'radio') && state.signal >= 40) ||
                   (state.loc === 'hope' && state.flags.haveSeeds &&
                    (hasTech(state, 'cargo') || state.trust >= 70));
    if (canFinal) {
      list.push({
        kind: 'final', id: 'final', name: '做出最終抉擇',
        desc: '沒有第二次機會。要走，就現在走。',
        cost: {}, gainText: '', days: 0, disabled: false, reason: ''
      });
    }

    return list;
  }

  /* ── 事件挑選 ──────────────────────────────── */

  function pickEvent(state) {
    var ids = Object.keys(S.EVENTS);
    var pool = [];
    ids.forEach(function (id) {
      if (id === state.lastEventId) return;
      var w = state.seenEvents.indexOf(id) >= 0 ? 1 : 3;
      for (var i = 0; i < w; i++) pool.push(id);
    });
    if (!pool.length) return null;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  /* ── 執行：一般動作 ────────────────────────── */

  function act(state, id) {
    var out = { logs: [], modal: null, ended: null };
    if (state.ending) return out;
    var parts = id.split(':');
    var kind = parts[0], key = parts[1];

    if (kind === 'build') return doBuild(state, key, out);
    if (kind === 'final') return doFinal(state, out);
    if (kind === 'explore') return doExplore(state, out);
    if (kind === 'act' && key === 'rover') return doRover(state, out);

    var spec = kind === 'place' ? D.PLACE_ACTIONS[key] : D.ACTIONS[key];
    if (!spec) return out;

    if (spec.require) {
      var r = checkRequire({ tech: spec.require }, state);
      if (!r.ok) { out.logs.push({ text: r.reason, kind: 'bad' }); return out; }
    }
    var miss = lackOf(state, spec.cost);
    if (miss) { out.logs.push({ text: '資源不足：' + miss, kind: 'bad' }); return out; }

    gainRes(state, spec.cost);
    gainRes(state, spec.gain);
    if (spec.data) state.res.data = clamp(state.res.data + spec.data, 0, state.caps.data);
    if (spec.trust) state.trust = clamp(state.trust + spec.trust, 0, 100);
    if (spec.signal) state.signal = clamp(state.signal + spec.signal, 0, 100);

    log(state, '你進行了「' + spec.name + '」。', 'info');
    advanceDays(state, spec.days || 1, null).forEach(function (n) { out.logs.push(n); });

    if (spec.risk && Math.random() < 0.45) {
      var mult = 1 - armorOf(state);
      Object.keys(spec.risk).forEach(function (k) {
        var dmg = Math.max(1, Math.round(spec.risk[k] * mult));
        state.res[k] = clamp(state.res[k] - dmg, 0, state.caps[k]);
        out.logs.push({ text: '在過程中受了傷：' + D.RES.filter(function (r2) { return r2.key === k; })[0].name + ' -' + dmg, kind: 'bad' });
      });
    }

    if (spec.signal) log(state, '訊號解碼進度 +' + spec.signal + '（目前 ' + state.signal + '）', 'story');

    return finishTurn(state, out);
  }

  function doExplore(state, out) {
    if (state.res.power < 2) { out.logs.push({ text: '電力不足，無法啟動掃描。', kind: 'bad' }); return out; }
    gainRes(state, { power: 2 });
    var pool = S.EXPLORE[state.loc] || S.EXPLORE.pod;
    var res = pool[Math.floor(Math.random() * pool.length)];
    gainRes(state, res.effects || {});
    if (res.parts) state.res.parts = clamp(state.res.parts + res.parts, 0, state.caps.parts);
    if (res.data) state.res.data = clamp(state.res.data + res.data, 0, state.caps.data);
    if (res.trust) state.trust = clamp(state.trust + res.trust, 0, 100);
    if (res.signal) state.signal = clamp(state.signal + res.signal, 0, 100);
    log(state, res.text, 'story');
    out.logs.push({ text: res.text, kind: 'story' });
    advanceDays(state, 1, null);
    return finishTurn(state, out);
  }

  function doBuild(state, tid, out) {
    var spec = D.TECH[tid];
    if (!spec || hasTech(state, tid)) return out;
    if (spec.where !== 'any' && spec.where !== state.loc) {
      out.logs.push({ text: '這個裝備必須在特定地點才能組裝。', kind: 'bad' });
      return out;
    }
    var miss = lackOf(state, spec.cost);
    if (miss) { out.logs.push({ text: '資源不足：' + miss, kind: 'bad' }); return out; }

    gainRes(state, spec.cost);
    state.tech.push(tid);
    if (spec.cap) {
      Object.keys(spec.cap).forEach(function (k) {
        state.caps[k] = (state.caps[k] || 0) + spec.cap[k];
      });
    }
    log(state, '你建造了「' + spec.name + '」。', 'good');
    out.logs.push({ text: '「' + spec.name + '」組裝完成。', kind: 'good' });
    advanceDays(state, 1, null);
    return finishTurn(state, out);
  }

  /* ── 漫遊車（即時小遊戲）───────────────────── */

  function doRover(state, out) {
    var loc = D.LOCATIONS[state.loc];
    var terrain = loc.terrain && D.TERRAINS[loc.terrain];
    if (!terrain) {
      out.logs.push({ text: '這裡沒有能開漫遊車的地形。', kind: 'bad' });
      return out;
    }
    if (state.res.power < 5) {
      out.logs.push({ text: '電力不足，無法啟動漫遊車。', kind: 'bad' });
      return out;
    }
    gainRes(state, { power: -5 });   /* 啟動漫遊車的耗電 */
    out.mini = {
      terrain: terrain,
      terrainName: terrain.name,
      length: terrain.length
    };
    return out;
  }

  function resolveRover(state, result) {
    var out = { logs: [], modal: null, ended: null };
    advanceDays(state, 1, null);

    if (result.success) {
      var p = result.parts || 0, d = result.data || 0;
      gainRes(state, { parts: p, data: d });
      state.trust = clamp(state.trust + 2, 0, 100);
      log(state, '你駕著漫遊車穿越了' + result.terrainName + '，帶回 ' + p + ' 個零件、' + d + ' 份資料。', 'good');
      out.logs.push({ text: '漫遊車抵達：零件 +' + p + '、資料 +' + d + '、信任 +2', kind: 'good' });
    } else if (result.retreated) {
      state.trust = clamp(state.trust - 1, 0, 100);
      log(state, '你開著漫遊車回來了，雖然什麼都沒帶到。', 'info');
      out.logs.push({ text: '你撤退了。沒有戰利品，但人還在。', kind: 'info' });
    } else {
      state.res.oxygen = clamp(state.res.oxygen - 6, 0, state.caps.oxygen);
      state.res.power = clamp(state.res.power - 6, 0, state.caps.power);
      log(state, '漫遊車壞在半路，你只能走回來。', 'bad');
      out.logs.push({ text: '漫遊車報廢：氧氣 -6、電力 -6', kind: 'bad' });
    }
    return finishTurn(state, out);
  }

  function doFinal(state, out) {
    var fc = S.FINAL_CHOICE;
    out.modal = {
      kind: 'final', id: 'final',
      kicker: '在鐵冠帶的第 ' + state.day + ' 天',
      title: fc.title,
      text: fc.text,
      choices: normalizeChoices(fc.choices, state)
    };
    return out;
  }

    /* ── 移動 ──────────────────────────────────── */

  function travel(state, toId) {
    var out = { logs: [], modal: null, ended: null };
    if (state.ending) return out;
    var e = edgeBetween(state.loc, toId);
    if (!e) { out.logs.push({ text: '那個方向不在目前的可航線上。', kind: 'bad' }); return out; }
    if (!isKnown(state, toId)) { out.logs.push({ text: '你還不知道那個方向有什麼。', kind: 'bad' }); return out; }

    var fromName = D.LOCATIONS[state.loc].name;
    var toName = D.LOCATIONS[toId].name;
    advanceDays(state, e.days, D.TRAVEL_BURDEN).forEach(function (n) { out.logs.push(n); });
    state.loc = toId;
    log(state, '從「' + fromName + '」航行到「' + toName + '」（' + e.days + ' 天）。', 'info');
    out.logs.push({ text: '抵達 ' + toName + '。', kind: 'good' });

    if (!state.visited[toId]) {
      state.visited[toId] = true;
      var scene = S.ARRIVE[toId];
      if (scene) {
        out.modal = {
          kind: 'arrive', id: toId, kicker: scene.kicker, title: scene.title,
          text: scene.text, choices: normalizeChoices(scene.choices, state)
        };
        return finishTurn(state, out, true);
      }
    }
    return finishTurn(state, out);
  }

  /* ── 回合收尾：失敗判定 / 隨機事件 ──────────── */

  function finishTurn(state, out, skipEvent) {
    var fail = checkFailure(state);
    if (fail) {
      state.ending = fail;
      out.ended = { id: fail };
      return out;
    }
    if (!skipEvent && state.day > 2 && Math.random() < EVENT_CHANCE) {
      var evId = pickEvent(state);
      if (evId) {
        var ev = S.EVENTS[evId];
        state.lastEventId = evId;
        if (state.seenEvents.indexOf(evId) < 0) state.seenEvents.push(evId);
        out.modal = {
          kind: 'event', id: evId, kicker: ev.kicker, title: ev.title,
          text: ev.text, choices: normalizeChoices(ev.choices, state)
        };
      }
    }
    return out;
  }

  /* ── 選擇分支 ──────────────────────────────── */

  function resolve(state, modal, index) {
    var out = { logs: [], modal: null, ended: null };
    var choice = modal.choices[index];
    if (!choice || choice.disabled) return out;
    var c = choice.raw;

    gainRes(state, c.cost);
    gainRes(state, c.effects);
    if (c.parts) state.res.parts = clamp(state.res.parts + c.parts, 0, state.caps.parts);
    if (c.data) state.res.data = clamp(state.res.data + c.data, 0, state.caps.data);
    if (c.trust) state.trust = clamp(state.trust + c.trust, 0, 100);
    if (c.signal) state.signal = clamp(state.signal + c.signal, 0, 100);
    if (c.flags) Object.keys(c.flags).forEach(function (k) { state.flags[k] = c.flags[k]; });
    if (c.unlockTech) {
      c.unlockTech.split(',').forEach(function (t) {
        t = t.trim();
        if (t && !hasTech(state, t)) state.tech.push(t);
      });
    }
    if (c.days) advanceDays(state, c.days, null).forEach(function (n) { out.logs.push(n); });

    if (c.result) {
      log(state, c.result, modal.kind === 'arrive' ? 'story' : 'info');
      out.logs.push({ text: c.result, kind: modal.kind === 'arrive' ? 'story' : 'info' });
    }
    if (c.risk && Math.random() < 0.4) {
      var mult = 1 - armorOf(state);
      Object.keys(c.risk).forEach(function (k) {
        var dmg = Math.max(1, Math.round(c.risk[k] * mult));
        state.res[k] = clamp(state.res[k] - dmg, 0, state.caps[k]);
        out.logs.push({ text: '搜索過程中受了傷：' + D.RES.filter(function (r2) { return r2.key === k; })[0].name + ' -' + dmg, kind: 'bad' });
      });
    }
    if (c.signal) log(state, '訊號解碼 +' + c.signal + '（目前 ' + state.signal + '）', 'story');
    if (c.trust) log(state, '小芽的信任 ' + (c.trust > 0 ? '+' : '') + c.trust + '（目前 ' + state.trust + '）', 'buddy');

    if (c.ending) {
      state.ending = c.ending;
      out.ended = { id: c.ending };
      return out;
    }
    return finishTurn(state, out, modal.kind === 'final');
  }

  /* ── 章節與目標 ────────────────────────────── */

  function chapter(state) {
    for (var i = 0; i < S.CHAPTERS.length; i++) {
      var c = S.CHAPTERS[i];
      if (state.day >= c.from && state.day <= c.to) return c;
    }
    return S.CHAPTERS[S.CHAPTERS.length - 1];
  }

  function objectives(state) {
    var ch = chapter(state);
    var g = [];
    if (ch.id === 1) {
      g.push({ text: '取得 3 個零件', done: state.res.parts >= 3, note: '目前 ' + state.res.parts + '/3' });
      g.push({ text: '活到第 6 天', done: state.day >= 6, note: '第 ' + state.day + ' 天' });
    } else if (ch.id === 2) {
      g.push({ text: '建造 淨水器', done: hasTech(state, 'purifier') });
      g.push({ text: '建造 太陽能板', done: hasTech(state, 'solar') });
      g.push({ text: '氧氣與飲水維持在 40 以上', done: state.res.oxygen >= 40 && state.res.water >= 40 });
    } else if (ch.id === 3) {
      g.push({ text: '造出 訊號解析儀', done: hasTech(state, 'decoder') });
      g.push({ text: '造出 深空電台', done: hasTech(state, 'radio') });
      g.push({ text: '抵達 希望號', done: !!state.visited.hope });
    } else {
      g.push({ text: '訊號解碼達到 40（解讀的最低門檻）', done: state.signal >= 40, note: '目前 ' + state.signal + '/40' });
      g.push({ text: '在搜索隊抵達前做出最終抉擇', done: !!state.ending, note: '搜索隊預估第 60 天抵達（現在第 ' + state.day + ' 天）' });
    }
    return { chapter: ch, goals: g };
  }

  /* ── 小芽台詞 ──────────────────────────────── */

  function sproutLine(state) {
    var pool;
    if (state.trust >= 70) pool = S.SPROUT.high;
    else if (state.trust >= 40) pool = S.SPROUT.mid;
    else pool = S.SPROUT.low;
    if (Math.random() < 0.3) pool = S.SPROUT.idle;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  /* ── 存檔 ──────────────────────────────────── */

  function save(state) {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); return true; }
    catch (e) { return false; }
  }
  function load() {
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (!s || s.v !== 1) return null;
      return s;
    } catch (e) { return null; }
  }
  function hasSave() {
    try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; }
  }
  function clearSave() {
    try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
  }

  function deleteJournal(state) {
    state.deletedLogs += 1;
    state.trust = clamp(state.trust - 10, 0, 100);
    state.log = [];
    return { text: '日誌已清空。小芽安靜了很久。', kind: 'bad' };
  }

  function endingInfo(state) {
    var e = S.ENDINGS[state.ending];
    if (!e) return null;
    return {
      id: state.ending,
      label: e.label,
      title: e.title,
      tone: e.tone,
      body: e.body.replace(/第 N 天/g, '第 ' + state.day + ' 天')
    };
  }

  global.Game = {
    newState: newState,
    availableActions: availableActions,
    act: act,
    travel: travel,
    resolve: resolve,
    resolveRover: resolveRover,
    objectives: objectives,
    chapter: chapter,
    sproutLine: sproutLine,
    save: save,
    load: load,
    hasSave: hasSave,
    clearSave: clearSave,
    deleteJournal: deleteJournal,
    endingInfo: endingInfo,
    isKnown: isKnown,
    neighbors: neighbors,
    edgeBetween: edgeBetween,
    hasTech: hasTech,
    armorOf: armorOf
  };
})(window);
