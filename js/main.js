/* ═══════════════════════════════════════════════
   main.js — 啟動與事件綁定
   ═══════════════════════════════════════════════ */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };

  var HOWTO = {
    kicker: '操作說明',
    title: '怎麼玩',
    text: '你是林小星，一個被困在木星與土星之間的 14 歲見習礦工。\n\n' +
      '【回合制】每做一個動作＝過一天。氧氣、飲水、食物、電力每天都會下降，沒有例外。\n\n' +
      '【星圖】點擊有連線的星點就能移動。距離＝花費的天數＝額外的燃料。\n' +
      '　　新的地點會在與已到訪地點相鄰時出現在雷達上。\n\n' +
      '【生存】採集零件 → 研究資料 → 建造裝備。淨水器、太陽能板、氧氣濾網會每天自動生產。\n\n' +
      '【漫遊車】在小行星表面、廢料帶、前哨站外圍與希望號平台上，你可以把舊漫遊車開出去越野。\n' +
      '　　那是一段即時操作的小遊戲：用方向鍵或手指轉向，閃避岩石與貨櫃，撿起路上的資源箱。\n' +
      '　　抵達目的地就能帶回零件與資料；撞壞了就得走回來。\n\n' +
      '【小芽】它是你唯一的夥伴，也是唯一還會跟你說話的東西。信任值越高，它會給你更多。\n\n' +
      '【訊號】那道訊號到底是求救，還是別的東西？這遊戲真正的結局取決於你怎麼查、怎麼選。\n\n' +
      '【目標】在資源歸零之前做出你的選擇。遊戲會自動存檔，可以關掉再回來。',
    choices: [{ label: '知道了', hint: '', disabled: false, reason: '', raw: {} }]
  };

  function init() {
    window.UI.init();

    $('btnNew').addEventListener('click', function () { window.UI.startNewGame(); });
    $('btnContinue').addEventListener('click', function () { window.UI.continueGame(); });
    $('btnHowto').addEventListener('click', function () {
      var box = $('modalBox');
      while (box.firstChild) box.removeChild(box.firstChild);
      var p = document.createElement('p'); p.className = 'modal__kicker'; p.textContent = HOWTO.kicker;
      var h = document.createElement('h2'); h.className = 'modal__title'; h.textContent = HOWTO.title;
      var t = document.createElement('p'); t.className = 'modal__text'; t.textContent = HOWTO.text;
      var ch = document.createElement('div'); ch.className = 'modal__choices';
      var b = document.createElement('button'); b.className = 'choice';
      var l = document.createElement('div'); l.className = 'choice__label'; l.textContent = HOWTO.choices[0].label;
      b.appendChild(l);
      b.addEventListener('click', function () { $('modal').hidden = true; });
      ch.appendChild(b);
      box.appendChild(p); box.appendChild(h); box.appendChild(t); box.appendChild(ch);
      $('modal').hidden = false;
    });

    $('btnMenu').addEventListener('click', function () { window.UI.openDrawer('menu'); });
    $('btnJournal').addEventListener('click', function () { window.UI.openDrawer('journal'); });
    $('btnTech').addEventListener('click', function () { window.UI.openDrawer('tech'); });

    Array.prototype.slice.call(document.querySelectorAll('.viewtab')).forEach(function (tab) {
      tab.addEventListener('click', function () {
        Array.prototype.slice.call(document.querySelectorAll('.viewtab')).forEach(function (t) {
          t.classList.remove('is-active');
        });
        tab.classList.add('is-active');
        Array.prototype.slice.call(document.querySelectorAll('.view')).forEach(function (v) {
          v.classList.remove('is-active');
        });
        $('view' + (tab.dataset.view === 'map' ? 'Map' : 'Place')).classList.add('is-active');
      });
    });

    /* 視窗關閉前自動存檔 */
    window.addEventListener('beforeunload', function () {
      var s = window.UI.getState();
      if (s) window.Game.save(s);
    });

    /* 離線支援 */
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () {});
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

