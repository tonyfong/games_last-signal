/* ═══════════════════════════════════════════════
   data.js — 地圖、動作、科技、資源平衡
   ═══════════════════════════════════════════════ */
(function (global) {
  'use strict';

  /* ── 資源定義 ──────────────────────────────── */
  var RES = [
    { key: 'oxygen', name: '氧氣', icon: 'icoOxygen', color: '#6ee7ff', vital: true },
    { key: 'water',  name: '飲水', icon: 'icoWater',  color: '#4d9fff', vital: true },
    { key: 'food',   name: '食物', icon: 'icoFood',   color: '#06d6a0', vital: true },
    { key: 'power',  name: '電力', icon: 'icoPower',  color: '#ffd166', vital: true },
    { key: 'parts',  name: '零件', icon: 'icoParts',  color: '#93a4bd', vital: false },
    { key: 'data',   name: '資料', icon: 'icoData',   color: '#a78bfa', vital: false }
  ];

  /* 每日基礎消耗（回合制：每做一個動作算一天） */
  var UPKEEP = { oxygen: 4, water: 4, food: 2, power: 4 };
  /* 移動時額外消耗（每移動一天） */
  var TRAVEL_BURDEN = { oxygen: 1, food: 1, power: 3 };

  /* ── 漫遊車地形（即時小遊戲用）─────────────── */
  var TERRAINS = {
    silence9: {
      name: '靜默-9 小行星表面',
      bg: '#2a2433', rock: '#5b4f66', rockLight: '#6f6280', rockDark: '#1e1a26', hole: '#171320',
      obstacles: ['rock', 'rock', 'debris', 'panel'],
      gap: 1.45, speed: 58, supplyChance: 0.45, length: 1500, seed: 11
    },
    drift: {
      name: '鐵冠廢料帶地表',
      bg: '#1d2130', rock: '#4a5266', rockLight: '#5d6579', rockDark: '#141824', hole: '#0f121b',
      obstacles: ['crate', 'rock', 'crate', 'debris'],
      gap: 1.3, speed: 64, supplyChance: 0.5, length: 1700, seed: 23
    },
    collector: {
      name: '空巢前哨站外圍',
      bg: '#242a33', rock: '#57616f', rockLight: '#6a7482', rockDark: '#181c23', hole: '#111419',
      obstacles: ['crate', 'panel', 'rock'],
      gap: 1.35, speed: 62, supplyChance: 0.5, length: 1580, seed: 37
    },
    farm: {
      name: '初芽農場站田區',
      bg: '#232a26', rock: '#4f6152', rockLight: '#5f7462', rockDark: '#161d18', hole: '#0f1511',
      obstacles: ['rock', 'panel', 'debris'],
      gap: 1.6, speed: 54, supplyChance: 0.6, length: 1420, seed: 53
    },
    hope: {
      name: '希望號外殼平台',
      bg: '#1c2730', rock: '#48596a', rockLight: '#5a6d80', rockDark: '#131b22', hole: '#0d141a',
      obstacles: ['panel', 'rock', 'crate'],
      gap: 1.25, speed: 68, supplyChance: 0.55, length: 1800, seed: 71
    }
  };

  /* ── 通用動作 ──────────────────────────────── */
  var ACTIONS = {
    rest: {
      name: '休息保養', desc: '關掉多餘系統，讓生命維持裝置喘口氣。小芽會講笑話。',
      days: 1, cost: {}, gain: { oxygen: 8, food: 3 }, trust: 3,
      gainText: '氧氣 +8、食物 +3'
    },
    repair: {
      name: '維修裝備', desc: '拆下來重裝。比換新省，但會花掉零件與一整天。',
      days: 1, cost: { parts: 2 }, gain: { power: 28, oxygen: 12 },
      gainText: '電力 +28、氧氣 +12'
    },
    salvage: {
      name: '打撈廢料', desc: '在附近的碎片堆裡翻找零件。會耗電，也會刮傷船殼。',
      days: 1, cost: { power: 3 }, gain: { parts: 4 }, data: 1,
      risk: { oxygen: 8 }, gainText: '零件 +4、資料 +1（可能受傷）'
    },
    research: {
      name: '研究資料', desc: '把手上所有紀錄整理成能用的東西。小芽最擅長這件事。',
      days: 1, cost: { power: 4 }, gain: { data: 3 },
      gainText: '資料 +3'
    },
    talk: {
      name: '跟小芽說話', desc: '它有很多話想說。你其實也是。',
      days: 1, cost: {}, gain: {}, trust: 5, data: 1,
      gainText: '信任 +5、資料 +1'
    }
  };

  /* ── 地點專屬動作 ──────────────────────────── */
  var PLACE_ACTIONS = {
    cultivate: {
      name: '照顧農場', desc: '澆水、留種、記錄生長曲線。食物會慢慢長回來。',
      days: 1, cost: { water: 6, power: 3 }, gain: { food: 24 },
      gainText: '食物 +24', require: 'hydro'
    },
    decode: {
      name: '解碼訊號', desc: '用解析儀把回聲七號收到的東西拆成可以讀懂的片段。',
      days: 1, cost: { power: 5 }, gain: {}, signal: 30, trust: 2,
      gainText: '訊號解碼 +30', require: 'decoder'
    },
    tendSeed: {
      name: '照料種子庫', desc: '希望號的循環系統壞了，但種子還活著。得有人一直照顧。',
      days: 1, cost: { water: 5 }, gain: { food: 8 }, trust: 3,
      gainText: '食物 +8、信任 +3'
    }
  };

  /* ── 可建造裝備 ────────────────────────────── */
  var TECH = {
    purifier: {
      name: '淨水器', desc: '把結冰的雜質分離出來，產出可飲用的水。每日自動 +6 水。',
      cost: { parts: 3, data: 2 }, where: 'any', produce: { water: 6 }
    },
    solar: {
      name: '太陽能板', desc: '展開來接住木星的弱光。每日自動 +7 電力。',
      cost: { parts: 3, data: 2 }, where: 'any', produce: { power: 7 }
    },
    scrubber: {
      name: '氧氣濾網', desc: '回收艙內呼出的二氧化碳。每日自動 +4 氧氣。',
      cost: { parts: 2, data: 4 }, where: 'any', produce: { oxygen: 4 }
    },
    cargo: {
      name: '儲存擴充', desc: '把貨艙隔成更細的格位。零件與資料上限 +50。',
      cost: { parts: 2, data: 3 }, where: 'any', cap: { parts: 50, data: 50 }
    },
    shield: {
      name: '微隕防護', desc: '外掛式擋板與氣囊。事故傷害減少六成。',
      cost: { parts: 2, data: 4 }, where: 'any', armor: 0.4
    },
    hydro: {
      name: '水耕箱', desc: '用回收水種出真正的食物。每日自動 +6 食物。需要初芽農場站的設備。',
      cost: { parts: 5, data: 4, water: 10 }, where: 'farm', produce: { food: 6 }
    },
    radiation: {
      name: '輻射屏蔽', desc: '在艙壁夾一層鉛板。太陽風暴不再傷人。需要空巢的建材。',
      cost: { parts: 3, data: 6 }, where: 'collector', armor: 0.6, storm: true
    },
    decoder: {
      name: '訊號解析儀', desc: '把雜訊裡的規律挑出來。可以真正讀懂那道訊號了。',
      cost: { parts: 4, data: 8 }, where: 'beacon', decoder: true
    },
    radio: {
      name: '深空電台', desc: '把中繼站那台老到掉漆的發射器修好。從此你說的話真的會被聽見。',
      cost: { parts: 3, data: 5 }, where: 'beacon', radio: true
    },
    recycler: {
      name: '循環再生器', desc: '希望號最後留下的工藝。每日自動 +4 氧氣、+2 水。',
      cost: { parts: 6, data: 8 }, where: 'hope', produce: { oxygen: 4, water: 2 }
    }
  };

  /* ── 地點 ──────────────────────────────────── */
  var LOCATIONS = {
    pod: {
      id: 'pod', name: '豆莢-7 逃生艙', sprite: 'pod', x: 10, y: 66,
      desc: '單人救生艙。一個座椅、兩罐氧氣、一個還在跟你吵架的 AI。',
      known: true, actions: [], explore: 'pod'
    },
    silence9: {
      id: 'silence9', name: '靜默-9 小行星', sprite: 'asteroid', x: 26, y: 50,
      desc: '鈦含量極高的小行星。「彗星號」就是在這裡被扯散的。',
      known: true, actions: [], explore: 'silence9', terrain: 'silence9'
    },
    drift: {
      id: 'drift', name: '鐵冠廢料帶', sprite: 'asteroid', x: 43, y: 74,
      desc: '幾百年來被丟掉的東西在這裡堆成山。危險，但零件最多。',
      known: true, actions: [], explore: 'drift', terrain: 'drift'
    },
    farm: {
      id: 'farm', name: '初芽農場站', sprite: 'farm', x: 23, y: 24,
      desc: '廢棄的農業實驗站。大部分植物都死了，但還有一株撐著。',
      known: false, actions: ['cultivate'], explore: 'farm', terrain: 'farm'
    },
    collector: {
      id: 'collector', name: '空巢前哨站', sprite: 'outpost', x: 55, y: 38,
      desc: '採掘署的外圍據點。有一台還在運作的老監聽程式。',
      known: false, actions: [], explore: 'collector', terrain: 'collector'
    },
    beacon: {
      id: 'beacon', name: '回聲七號中繼站', sprite: 'relay', x: 68, y: 66,
      desc: '古老的通訊中繼站。它還在廣播，只是沒有人再回應了。',
      known: false, actions: ['decode'], explore: 'beacon'
    },
    hope: {
      id: 'hope', name: '希望號殘骸', sprite: 'ship', x: 86, y: 28,
      desc: '失蹤一百年的探索船。它帶著地球最後一批種子庫。',
      known: false, actions: ['tendSeed'], explore: 'hope', terrain: 'hope'
    }
  };

  /* 連線：距離＝移動所需天數 */
  var EDGES = [
    { a: 'pod', b: 'silence9', days: 1 },
    { a: 'silence9', b: 'drift', days: 1 },
    { a: 'silence9', b: 'farm', days: 2 },
    { a: 'drift', b: 'collector', days: 2 },
    { a: 'drift', b: 'beacon', days: 2 },
    { a: 'collector', b: 'beacon', days: 1 },
    { a: 'collector', b: 'hope', days: 3 },
    { a: 'farm', b: 'hope', days: 3 },
    { a: 'beacon', b: 'hope', days: 2 }
  ];

  global.GameData = {
    RES: RES,
    UPKEEP: UPKEEP,
    TRAVEL_BURDEN: TRAVEL_BURDEN,
    ACTIONS: ACTIONS,
    PLACE_ACTIONS: PLACE_ACTIONS,
    TECH: TECH,
    LOCATIONS: LOCATIONS,
    EDGES: EDGES,
    TERRAINS: TERRAINS
  };
})(window);
