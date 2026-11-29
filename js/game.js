(function (global) {
  'use strict';

  var DO = (global.DO = global.DO || {});

  var LOCK_SVG =
    '<svg viewBox="0 0 24 24" aria-hidden="true">' +
    '<rect x="5" y="10.5" width="14" height="10" rx="2.5" fill="currentColor"/>' +
    '<path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>' +
    '</svg>';

  var COIN_INLINE =
    '<svg class="coin-inline" viewBox="0 0 24 24" aria-hidden="true">' +
    '<circle cx="12" cy="12" r="9.5" fill="currentColor" opacity="0.24"/>' +
    '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.9"/>' +
    '<path d="M12 7.5v9M9.5 10.2c0-1 1.1-1.7 2.5-1.7s2.5.7 2.5 1.7-1.1 1.6-2.5 1.8-2.5.8-2.5 1.8 1.1 1.7 2.5 1.7 2.5-.7 2.5-1.7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>' +
    '</svg>';

  var state = {
    theme: 'emerald',
    ante: 1,
    roundIdx: 0,
    roundScore: 0,
    runTotalScore: 0,
    bestHandScore: 0,
    gold: 4,
    handsLeft: 3,
    rerollsLeft: 3,
    isRolling: false,
    isAnimating: false,
    dice: [],
    relics: [],
    handLevels: {},
    bossOrder: [],
    silencedSlot: -1,
    currentEval: null,
    shop: {
      rerollCost: 4,
      relics: [],
      scrolls: [],
      forge: null,
      forgePicking: false,
      payout: null
    }
  };

  var dom = {};
  var rollTimers = [];
  var swapTimers = [];
  var hintTimer = null;
  var shakeTimer = null;
  var overdriveTimer = null;
  var tooltipState = {
    open: false,
    mode: null,
    slotIndex: -1
  };
  var activeRefTab = 'hands';

  var fx = {
    ctx: null,
    width: 0,
    height: 0,
    dpr: 1,
    motes: [],
    sparks: [],
    rafId: null,
    lastTime: 0
  };

  function wait(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  function formatMultDisplay(val) {
    var r = Math.round(Number(val || 0) * 10) / 10;
    if (r % 1 === 0) return DO.config.formatNum(r);
    return r >= 100000 ? DO.config.formatNum(r) : r.toFixed(1);
  }

  function shuffleArray(list) {
    var arr = list.slice();
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function safeStorageGet(key) {
    try {
      return global.localStorage ? global.localStorage.getItem(key) : null;
    } catch (e) {
      return null;
    }
  }

  function safeStorageSet(key, value) {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(key, String(value));
      }
    } catch (e) {
      // Игнорируем ограничения приватного режима или песочницы
    }
  }

  function safeStorageRemove(key) {
    try {
      if (global.localStorage) {
        global.localStorage.removeItem(key);
      }
    } catch (e) {
      // Игнорируем ограничения песочницы
    }
  }

  function getSavedRecords() {
    var keys = DO.config.STORAGE_KEYS;
    return {
      bestScore: parseInt(safeStorageGet(keys.bestScore) || '0', 10) || 0,
      bestAnte: parseInt(safeStorageGet(keys.bestAnte) || '0', 10) || 0,
      bestHand: parseInt(safeStorageGet(keys.bestHand) || '0', 10) || 0
    };
  }

  function persistRecords() {
    var keys = DO.config.STORAGE_KEYS;
    var prev = getSavedRecords();
    var nextScore = Math.max(prev.bestScore, state.runTotalScore);
    var nextAnte = Math.max(prev.bestAnte, state.ante);
    var nextHand = Math.max(prev.bestHand, state.bestHandScore);

    safeStorageSet(keys.bestScore, nextScore);
    safeStorageSet(keys.bestAnte, nextAnte);
    safeStorageSet(keys.bestHand, nextHand);

    return {
      bestScore: nextScore,
      bestAnte: nextAnte,
      bestHand: nextHand
    };
  }

  /* ========================================================================
     Автосохранение активного забега (do_active_run)
     ======================================================================== */

  function serializeRelics() {
    var out = [];
    for (var i = 0; i < state.relics.length; i++) {
      var r = state.relics[i];
      out.push({
        id: r.id,
        stacks: r.stacks || 0,
        mult: r.mult || 1
      });
    }
    return out;
  }

  function saveActiveRun(phase) {
    var key = DO.config.STORAGE_KEYS.activeRun;
    var payload = {
      version: 1,
      phase: phase || 'round',
      ante: state.ante,
      roundIdx: state.roundIdx,
      roundScore: state.roundScore,
      runTotalScore: state.runTotalScore,
      bestHandScore: state.bestHandScore,
      gold: state.gold,
      handsLeft: state.handsLeft,
      rerollsLeft: state.rerollsLeft,
      handLevels: state.handLevels,
      bossOrder: state.bossOrder,
      silencedSlot: state.silencedSlot,
      relics: serializeRelics(),
      dice: state.dice,
      shop: phase === 'shop' ? state.shop : null
    };

    try {
      safeStorageSet(key, JSON.stringify(payload));
    } catch (e) {
      // Безопасно игнорируем ошибки сериализации
    }
  }

  function loadActiveRun() {
    var raw = safeStorageGet(DO.config.STORAGE_KEYS.activeRun);
    if (!raw) return null;
    try {
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || !parsed.ante || !Array.isArray(parsed.dice)) {
        return null;
      }
      return parsed;
    } catch (e) {
      return null;
    }
  }

  function clearActiveRun() {
    safeStorageRemove(DO.config.STORAGE_KEYS.activeRun);
  }

  /* ========================================================================
     Telegram WebApp SDK и темы оформления
     ======================================================================== */

  function getThemeMeta(themeId) {
    var themes = DO.config.THEMES;
    for (var i = 0; i < themes.length; i++) {
      if (themes[i].id === themeId) {
        return themes[i];
      }
    }
    return themes[0];
  }

  function initTelegram() {
    var tw = global.Telegram && global.Telegram.WebApp;
    if (!tw) return;

    try {
      if (typeof tw.ready === 'function') tw.ready();
      if (typeof tw.expand === 'function') tw.expand();
    } catch (e) {
      // Безопасно пропускаем вне среды Telegram
    }
  }

  function syncTelegramTheme(themeMeta) {
    var tw = global.Telegram && global.Telegram.WebApp;
    if (!tw || !themeMeta) return;

    try {
      if (typeof tw.setHeaderColor === 'function') {
        tw.setHeaderColor(themeMeta.tgHeaderColor);
      }
      if (typeof tw.setBackgroundColor === 'function') {
        tw.setBackgroundColor(themeMeta.tgBgColor);
      }
    } catch (e) {
      // Игнорируем неподдерживаемые версии клиента Telegram
    }
  }

  function setClosingConfirmation(enabled) {
    var tw = global.Telegram && global.Telegram.WebApp;
    if (!tw) return;

    try {
      if (enabled && typeof tw.enableClosingConfirmation === 'function') {
        tw.enableClosingConfirmation();
      } else if (!enabled && typeof tw.disableClosingConfirmation === 'function') {
        tw.disableClosingConfirmation();
      }
    } catch (e) {
      // Игнорируем вне среды Telegram
    }
  }

  function haptic(type) {
    var tw = global.Telegram && global.Telegram.WebApp;
    if (!tw || !tw.HapticFeedback) return;

    try {
      if (type === 'selection' && typeof tw.HapticFeedback.selectionChanged === 'function') {
        tw.HapticFeedback.selectionChanged();
      } else if (
        (type === 'success' || type === 'error' || type === 'warning') &&
        typeof tw.HapticFeedback.notificationOccurred === 'function'
      ) {
        tw.HapticFeedback.notificationOccurred(type);
      } else if (typeof tw.HapticFeedback.impactOccurred === 'function') {
        tw.HapticFeedback.impactOccurred(type || 'light');
      }
    } catch (e) {
      // Безопасно игнорируем
    }
  }

  function applyTheme(themeId, persist) {
    var meta = getThemeMeta(themeId);
    state.theme = meta.id;

    document.body.setAttribute('data-theme', meta.id);

    var metaTag = document.querySelector('meta[name="theme-color"]');
    if (metaTag) {
      metaTag.setAttribute('content', meta.tgHeaderColor);
    }

    syncTelegramTheme(meta);
    updateThemeChipsUI();

    if (persist !== false) {
      safeStorageSet(DO.config.STORAGE_KEYS.theme, meta.id);
    }
  }

  function cycleTheme() {
    DO.audio.resume();
    DO.audio.uiClick();
    var themes = DO.config.THEMES;
    var currentIdx = 0;
    for (var i = 0; i < themes.length; i++) {
      if (themes[i].id === state.theme) {
        currentIdx = i;
        break;
      }
    }
    var nextTheme = themes[(currentIdx + 1) % themes.length];
    applyTheme(nextTheme.id, true);
    haptic('selection');
  }

  /* ========================================================================
     Кэш DOM и состояние забега / Боссов
     ======================================================================== */

  function cacheDOM() {
    dom.app = document.getElementById('app');
    dom.fxCanvas = document.getElementById('fx-canvas');
    dom.overdriveBanner = document.getElementById('overdrive-banner');
    dom.hudStage = document.getElementById('hud-stage');
    dom.targetPlate = document.querySelector('.target-plate');
    dom.hudScore = document.getElementById('hud-score');
    dom.hudTarget = document.getElementById('hud-target');
    dom.targetFill = document.getElementById('target-fill');
    dom.targetTrack = document.querySelector('.target-track');
    dom.hudGoldVal = document.getElementById('hud-gold-val');
    dom.btnHands = document.getElementById('btn-hands');
    dom.btnTheme = document.getElementById('btn-theme');
    dom.btnMute = document.getElementById('btn-mute');
    dom.bossBanner = document.getElementById('boss-banner');
    dom.bossTitle = document.getElementById('boss-title');
    dom.bossDesc = document.getElementById('boss-desc');
    dom.relicShelf = document.getElementById('relic-shelf');
    dom.relicCount = document.getElementById('relic-count');
    dom.handName = document.getElementById('hand-name');
    dom.handLvl = document.getElementById('hand-lvl');
    dom.scoreFormula = document.querySelector('.score-formula');
    dom.calcChips = document.getElementById('calc-chips');
    dom.calcMult = document.getElementById('calc-mult');
    dom.calcPreview = document.getElementById('calc-preview');
    dom.diceTray = document.getElementById('dice-tray');
    dom.trayHint = document.getElementById('tray-hint');
    dom.hudHandsLeft = document.getElementById('hud-hands-left');
    dom.hudRerollsLeft = document.getElementById('hud-rerolls-left');
    dom.btnReroll = document.getElementById('btn-reroll');
    dom.btnPlay = document.getElementById('btn-play');

    dom.tooltip = document.getElementById('tooltip-popover');
    dom.tooltipTitle = document.getElementById('tooltip-title');
    dom.tooltipTag = document.getElementById('tooltip-tag');
    dom.tooltipBody = document.getElementById('tooltip-body');
    dom.tooltipClose = document.getElementById('tooltip-close');
    dom.tooltipActions = document.getElementById('tooltip-actions');
    dom.btnRelicLeft = document.getElementById('btn-relic-left');
    dom.btnRelicRight = document.getElementById('btn-relic-right');
    dom.btnRelicSell = document.getElementById('btn-relic-sell');

    dom.modalStart = document.getElementById('modal-start');
    dom.startThemes = document.getElementById('start-themes');
    dom.startRecords = document.getElementById('start-records');
    dom.recAnte = document.getElementById('rec-ante');
    dom.recHand = document.getElementById('rec-hand');
    dom.btnContinue = document.getElementById('btn-continue');
    dom.btnStart = document.getElementById('btn-start');

    dom.modalHands = document.getElementById('modal-hands');
    dom.btnCloseHands = document.getElementById('btn-close-hands');
    dom.handsModalSub = document.getElementById('hands-modal-sub');
    dom.tabHands = document.getElementById('tab-hands');
    dom.tabMaterials = document.getElementById('tab-materials');
    dom.handsList = document.getElementById('hands-list');
    dom.materialsList = document.getElementById('materials-list');

    dom.modalShop = document.getElementById('modal-shop');
    dom.shopGold = document.getElementById('shop-gold');
    dom.shopPayoutLine = document.getElementById('shop-payout-line');
    dom.shopBossWarn = document.getElementById('shop-boss-warn');
    dom.shopRelicCount = document.getElementById('shop-relic-count');
    dom.shopMyRelics = document.getElementById('shop-my-relics');
    dom.shopRelics = document.getElementById('shop-relics');
    dom.shopScrolls = document.getElementById('shop-scrolls');
    dom.shopForge = document.getElementById('shop-forge');
    dom.btnShopReroll = document.getElementById('btn-shop-reroll');
    dom.btnShopNext = document.getElementById('btn-shop-next');

    dom.modalEnd = document.getElementById('modal-end');
    dom.endBadge = document.getElementById('end-badge');
    dom.endTitle = document.getElementById('end-title');
    dom.endSubtitle = document.getElementById('end-subtitle');
    dom.endAnte = document.getElementById('end-ante');
    dom.endBestHand = document.getElementById('end-best-hand');
    dom.endScore = document.getElementById('end-score');
    dom.endRecord = document.getElementById('end-record');
    dom.btnEndless = document.getElementById('btn-endless');
    dom.btnRestart = document.getElementById('btn-restart');
  }

  function buildInitialBossOrder() {
    var bosses = DO.config.BOSSES;
    var firstSeven = [];
    for (var i = 0; i < 7 && i < bosses.length; i++) {
      firstSeven.push(bosses[i].id);
    }
    var order = shuffleArray(firstSeven);
    order.push('overdrive_titan');
    return order;
  }

  function ensureBossOrderForAnte(ante) {
    while (state.bossOrder.length < ante) {
      var allIds = [];
      for (var i = 0; i < DO.config.BOSSES.length; i++) {
        allIds.push(DO.config.BOSSES[i].id);
      }
      var batch = shuffleArray(allIds);
      for (var j = 0; j < batch.length; j++) {
        state.bossOrder.push(batch[j]);
      }
    }
  }

  function getBossForAnte(ante) {
    var safeAnte = Math.max(1, Math.floor(ante || 1));
    ensureBossOrderForAnte(safeAnte);
    var bossId = state.bossOrder[safeAnte - 1];
    return DO.config.BOSSES_BY_ID[bossId] || DO.config.BOSSES[0];
  }

  function getActiveBoss() {
    if (state.roundIdx !== 2) return null;
    return getBossForAnte(state.ante);
  }

  function initState() {
    var eco = DO.config.ECONOMY;
    state.ante = 1;
    state.roundIdx = 0;
    state.roundScore = 0;
    state.runTotalScore = 0;
    state.bestHandScore = 0;
    state.gold = eco.startGold;
    state.handsLeft = eco.baseHands;
    state.rerollsLeft = eco.baseRerolls;
    state.isRolling = false;
    state.isAnimating = false;
    state.relics = [];
    state.handLevels = {};
    state.bossOrder = buildInitialBossOrder();
    state.silencedSlot = -1;
    state.currentEval = null;
    state.shop = {
      rerollCost: eco.shopRerollBase,
      relics: [],
      scrolls: [],
      forge: null,
      forgePicking: false,
      payout: null
    };

    state.dice = [];
    for (var i = 0; i < eco.diceCount; i++) {
      state.dice.push({
        index: i,
        value: ((i + 2) % 6) + 1,
        held: false,
        clamped: false,
        material: 'normal'
      });
    }
  }

  function getDiceValues() {
    var vals = [];
    for (var i = 0; i < state.dice.length; i++) {
      vals.push(state.dice[i].value);
    }
    return vals;
  }

  /* ========================================================================
     Canvas FX (#fx-canvas), Овердрайв и всплывающие бейджи
     ======================================================================== */

  function seedMotes() {
    fx.motes = [];
    var w = fx.width || 390;
    var h = fx.height || 844;
    for (var i = 0; i < 18; i++) {
      fx.motes.push({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 8,
        vy: -5 - Math.random() * 10,
        r: 0.9 + Math.random() * 1.4,
        alpha: 0.08 + Math.random() * 0.16,
        phase: Math.random() * Math.PI * 2
      });
    }
  }

  function resizeFxCanvas() {
    if (!dom.fxCanvas || !dom.app) return;
    var rect = dom.app.getBoundingClientRect();
    var dpr = Math.min(global.devicePixelRatio || 1, 2);

    fx.width = Math.max(1, rect.width);
    fx.height = Math.max(1, rect.height);
    fx.dpr = dpr;

    dom.fxCanvas.width = Math.max(1, Math.floor(fx.width * dpr));
    dom.fxCanvas.height = Math.max(1, Math.floor(fx.height * dpr));

    if (!fx.ctx) {
      fx.ctx = dom.fxCanvas.getContext('2d');
    }

    if (fx.motes.length === 0) {
      seedMotes();
    }
  }

  function spawnSparksAtElement(el, color, count) {
    if (!el || !dom.app) return;
    var appRect = dom.app.getBoundingClientRect();
    var elRect = el.getBoundingClientRect();
    if (elRect.width === 0 && elRect.height === 0) return;

    var cx = elRect.left - appRect.left + elRect.width / 2;
    var cy = elRect.top - appRect.top + elRect.height / 2;
    var total = count || 14;

    for (var i = 0; i < total; i++) {
      var angle = (Math.PI * 2 * i) / total + (Math.random() - 0.5) * 0.45;
      var speed = 70 + Math.random() * 165;
      fx.sparks.push({
        x: cx + (Math.random() - 0.5) * 10,
        y: cy + (Math.random() - 0.5) * 10,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 45,
        gravity: 290,
        size: 2 + Math.random() * 2.6,
        life: 0,
        maxLife: 0.42 + Math.random() * 0.34,
        color: color || '#FBBF24'
      });
    }
  }

  function spawnFireStreamAtElement(el, count) {
    if (!el || !dom.app) return;
    var appRect = dom.app.getBoundingClientRect();
    var elRect = el.getBoundingClientRect();
    if (elRect.width === 0 && elRect.height === 0) return;

    var cx = elRect.left - appRect.left + elRect.width / 2;
    var cy = elRect.top - appRect.top + elRect.height * 0.65;
    var fireColors = ['#FBBF24', '#F97316', '#F43F5E', '#FEF08A'];
    var total = count || 34;

    for (var i = 0; i < total; i++) {
      fx.sparks.push({
        x: cx + (Math.random() - 0.5) * (elRect.width * 0.9),
        y: cy + (Math.random() - 0.5) * 16,
        vx: (Math.random() - 0.5) * 95,
        vy: -130 - Math.random() * 190,
        gravity: -40,
        size: 2.2 + Math.random() * 3,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.45,
        color: fireColors[i % fireColors.length]
      });
    }
  }

  function showOverdriveBanner(text) {
    if (!dom.overdriveBanner) return;
    dom.overdriveBanner.textContent = text;
    dom.overdriveBanner.classList.remove('hidden');
    dom.overdriveBanner.style.animation = 'none';
    void dom.overdriveBanner.offsetWidth;
    dom.overdriveBanner.style.animation = '';

    if (overdriveTimer) clearTimeout(overdriveTimer);
    overdriveTimer = setTimeout(function () {
      if (dom.overdriveBanner) {
        dom.overdriveBanner.classList.add('hidden');
      }
    }, 980);
  }

  function spawnFloatingText(el, text, color) {
    if (!el || !dom.app) return;
    var appRect = dom.app.getBoundingClientRect();
    var elRect = el.getBoundingClientRect();
    if (elRect.width === 0 && elRect.height === 0) return;

    var cx = elRect.left - appRect.left + elRect.width / 2;
    var cy = elRect.top - appRect.top + 4;

    var badge = document.createElement('span');
    badge.className = 'floating-badge';
    badge.textContent = text;
    badge.style.left = cx + 'px';
    badge.style.top = cy + 'px';
    if (color) {
      badge.style.color = color;
    }

    dom.app.appendChild(badge);

    var removed = false;
    function cleanup() {
      if (removed) return;
      removed = true;
      if (badge.parentNode) {
        badge.parentNode.removeChild(badge);
      }
    }

    badge.addEventListener('animationend', cleanup);
    setTimeout(cleanup, 760);
  }

  function renderFxFrame(now) {
    fx.rafId = global.requestAnimationFrame(renderFxFrame);

    if (!fx.ctx || fx.width <= 0 || fx.height <= 0) return;

    var dt = fx.lastTime ? Math.min(0.05, (now - fx.lastTime) / 1000) : 0.016;
    fx.lastTime = now;

    var ctx2d = fx.ctx;
    ctx2d.setTransform(fx.dpr, 0, 0, fx.dpr, 0, 0);
    ctx2d.clearRect(0, 0, fx.width, fx.height);

    var isPaper = state.theme === 'paper';
    var moteRGB = isPaper ? '186, 122, 34' : '255, 244, 214';

    for (var m = 0; m < fx.motes.length; m++) {
      var mote = fx.motes[m];
      mote.phase += dt * 1.4;
      mote.x += (mote.vx + Math.sin(mote.phase) * 4) * dt;
      mote.y += mote.vy * dt;

      if (mote.y < -8) {
        mote.y = fx.height + 8;
        mote.x = Math.random() * fx.width;
      }
      if (mote.x < -8) mote.x = fx.width + 8;
      if (mote.x > fx.width + 8) mote.x = -8;

      var pulseAlpha = mote.alpha * (0.7 + 0.3 * Math.sin(mote.phase * 1.5));
      ctx2d.beginPath();
      ctx2d.arc(mote.x, mote.y, mote.r, 0, Math.PI * 2);
      ctx2d.fillStyle = 'rgba(' + moteRGB + ', ' + pulseAlpha.toFixed(3) + ')';
      ctx2d.fill();
    }

    for (var s = fx.sparks.length - 1; s >= 0; s--) {
      var sp = fx.sparks[s];
      sp.life += dt;
      if (sp.life >= sp.maxLife) {
        fx.sparks.splice(s, 1);
        continue;
      }

      var g = typeof sp.gravity === 'number' ? sp.gravity : 290;
      sp.vy += g * dt;
      sp.vx *= 0.97;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;

      var progress = sp.life / sp.maxLife;
      var alpha = 1 - progress;
      var radius = sp.size * (1 - progress * 0.55);

      ctx2d.save();
      ctx2d.globalAlpha = Math.max(0, alpha);
      ctx2d.fillStyle = sp.color;
      ctx2d.beginPath();
      ctx2d.arc(sp.x, sp.y, Math.max(0.6, radius), 0, Math.PI * 2);
      ctx2d.fill();
      ctx2d.restore();
    }
  }

  function startFxLoop() {
    if (fx.rafId !== null) return;
    fx.lastTime = 0;
    fx.rafId = global.requestAnimationFrame(renderFxFrame);
  }

  /* ========================================================================
     Рендер стола, Справочника, Реликвий, Кубиков и Подсказок
     ======================================================================== */

  function renderThemePicker() {
    if (!dom.startThemes) return;
    var themes = DO.config.THEMES;
    var html = '';

    for (var i = 0; i < themes.length; i++) {
      var t = themes[i];
      html +=
        '<button class="theme-chip" type="button" role="radio" aria-checked="false" data-theme-pick="' +
        t.id +
        '">' +
        '<span class="theme-swatch" style="background:' +
        t.swatch +
        ';"></span>' +
        '<span>' +
        t.name +
        '</span>' +
        '</button>';
    }

    dom.startThemes.innerHTML = html;
    updateThemeChipsUI();
  }

  function updateThemeChipsUI() {
    if (!dom.startThemes) return;
    var chips = dom.startThemes.querySelectorAll('.theme-chip');
    for (var i = 0; i < chips.length; i++) {
      var chip = chips[i];
      var isActive = chip.getAttribute('data-theme-pick') === state.theme;
      chip.classList.toggle('active', isActive);
      chip.setAttribute('aria-checked', isActive ? 'true' : 'false');
    }
  }

  function renderHandsModal() {
    if (dom.handsList) {
      var hands = DO.config.HANDS;
      var html = '';

      for (var i = 0; i < hands.length; i++) {
        var h = hands[i];
        var lvl = Math.max(1, Math.floor(state.handLevels[h.id] || 1));
        var chips = h.baseChips + (lvl - 1) * h.upgradeChips;
        var mult = h.baseMult + (lvl - 1) * h.upgradeMult;

        var exHtml = '';
        for (var d = 0; d < h.example.length; d++) {
          exHtml += '<span class="mini-die">' + h.example[d] + '</span>';
        }

        html +=
          '<div class="hand-row">' +
          '  <div class="hand-row-info">' +
          '    <div class="hand-row-name">' +
          '      <span>' +
          h.name +
          '</span>' +
          '      <span class="hand-row-lvl">Ур. ' +
          lvl +
          '</span>' +
          '    </div>' +
          '    <div class="hand-row-desc">' +
          h.shortDesc +
          '</div>' +
          '    <div class="hand-row-example" aria-label="Пример комбинации">' +
          exHtml +
          '</div>' +
          '  </div>' +
          '  <div class="hand-row-formula">' +
          '    <span class="mini-pill mini-pill-chips">' +
          DO.config.formatNum(chips) +
          '</span>' +
          '    <span class="mini-op">×</span>' +
          '    <span class="mini-pill mini-pill-mult">' +
          DO.config.formatNum(mult) +
          '</span>' +
          '  </div>' +
          '</div>';
      }

      dom.handsList.innerHTML = html;
    }

    if (dom.materialsList) {
      var matKeys = ['gold', 'glass', 'steel', 'heavy'];
      var sampleGlyphs = { gold: '✦', glass: '◆', steel: '⛨', heavy: '▲' };
      var mHtml = '';

      for (var m = 0; m < matKeys.length; m++) {
        var key = matKeys[m];
        var mat = DO.config.MATERIALS[key];
        if (!mat) continue;

        mHtml +=
          '<div class="material-row">' +
          '  <div class="die-mini-preview ' +
          mat.cssClass +
          '" aria-hidden="true">' +
          (sampleGlyphs[key] || mat.badge || '★') +
          '</div>' +
          '  <div class="material-info">' +
          '    <div class="material-name">' +
          mat.name +
          '</div>' +
          '    <div class="material-desc">' +
          mat.desc +
          '</div>' +
          '  </div>' +
          '</div>';
      }

      dom.materialsList.innerHTML = mHtml;
    }
  }

  function switchRefTab(tabName) {
    activeRefTab = tabName === 'materials' ? 'materials' : 'hands';
    var isHands = activeRefTab === 'hands';

    if (dom.tabHands) {
      dom.tabHands.classList.toggle('active', isHands);
      dom.tabHands.setAttribute('aria-selected', isHands ? 'true' : 'false');
    }
    if (dom.tabMaterials) {
      dom.tabMaterials.classList.toggle('active', !isHands);
      dom.tabMaterials.setAttribute('aria-selected', !isHands ? 'true' : 'false');
    }
    if (dom.handsList) dom.handsList.classList.toggle('hidden', !isHands);
    if (dom.materialsList) dom.materialsList.classList.toggle('hidden', isHands);
    if (dom.handsModalSub) {
      dom.handsModalSub.textContent = isHands
        ? 'Базовые значения Фишки × Мульт'
        : 'Эффекты закалки костей в Кузнице';
    }
  }

  function buildDiceDOM() {
    if (!dom.diceTray) return;
    var html = '';

    for (var i = 0; i < state.dice.length; i++) {
      var pipsHtml = '';
      for (var p = 0; p < 9; p++) {
        pipsHtml += '<span class="pip"></span>';
      }

      html +=
        '<button class="die" type="button" data-index="' +
        i +
        '" data-value="' +
        state.dice[i].value +
        '" aria-pressed="false" aria-label="Кубик ' +
        (i + 1) +
        ': грань ' +
        state.dice[i].value +
        '">' +
        '<span class="die-lock" aria-hidden="true">' +
        LOCK_SVG +
        '</span>' +
        '<span class="die-mat-badge" aria-hidden="true"></span>' +
        '<span class="die-curse-mark" aria-hidden="true">✕</span>' +
        '<span class="die-face">' +
        pipsHtml +
        '</span>' +
        '</button>';
    }

    dom.diceTray.innerHTML = html;

    var dieEls = dom.diceTray.querySelectorAll('.die');
    for (var j = 0; j < dieEls.length; j++) {
      dieEls[j].style.setProperty('--i', String(j));
    }
  }

  function isIndexScoring(index) {
    if (!state.currentEval || !state.currentEval.scoringIndices) return false;
    return state.currentEval.scoringIndices.indexOf(index) !== -1;
  }

  function renderDice() {
    if (!dom.diceTray) return;
    var dieEls = dom.diceTray.querySelectorAll('.die');
    var boss = getActiveBoss();
    var isCurseSix = Boolean(boss && boss.id === 'curse_six');

    for (var i = 0; i < state.dice.length; i++) {
      var die = state.dice[i];
      var el = dieEls[i];
      if (!el) continue;

      var scoring = !state.isRolling && isIndexScoring(i);
      var mat = DO.config.MATERIALS[die.material];
      var cursed = isCurseSix && die.value === 6 && !state.isRolling;

      el.setAttribute('data-value', String(die.value));
      el.classList.toggle('held', die.held);
      el.classList.toggle('clamped', Boolean(die.clamped));
      el.classList.toggle('scoring', scoring);
      el.classList.toggle('cursed-six', cursed);
      el.setAttribute('aria-pressed', die.held ? 'true' : 'false');
      el.setAttribute(
        'aria-label',
        'Кубик ' +
          (i + 1) +
          ': грань ' +
          die.value +
          (mat && die.material !== 'normal' ? ', ' + mat.name : '') +
          (die.clamped ? ', зажат капканом' : die.held ? ', заморожен' : '') +
          (cursed ? ', проклятая шестёрка' : '') +
          (scoring ? ', играет в комбинации' : '')
      );

      el.classList.remove('mat-gold', 'mat-glass', 'mat-steel', 'mat-heavy');
      if (mat && mat.cssClass) {
        el.classList.add(mat.cssClass);
      }

      var matBadge = el.querySelector('.die-mat-badge');
      if (matBadge) {
        matBadge.textContent = mat && mat.badge ? mat.badge : '';
      }
    }
  }

  function buildShelfSlotsHTML(slotClass) {
    var maxSlots = DO.config.ECONOMY.maxRelicSlots;
    var boss = getActiveBoss();
    var isSilencerRound = Boolean(boss && boss.id === 'silencer');
    var html = '';

    for (var i = 0; i < maxSlots; i++) {
      var relic = state.relics[i];
      if (relic) {
        var isSilenced = isSilencerRound && i === state.silencedSlot;
        var badgeText = DO.relics.getBadgeText(relic, state);
        html +=
          '<button class="' +
          slotClass +
          ' filled rarity-' +
          relic.rarity +
          (isSilenced ? ' silenced' : '') +
          '" type="button" data-slot="' +
          i +
          '" aria-label="' +
          relic.name +
          (isSilenced ? ' (отключена Боссом)' : '') +
          '">' +
          '<span class="relic-ico" aria-hidden="true">' +
          relic.icon +
          '</span>' +
          '<span class="relic-badge">' +
          badgeText +
          '</span>' +
          (isSilenced ? '<span class="relic-silence-mark" aria-hidden="true">🚫</span>' : '') +
          '</button>';
      } else {
        html +=
          '<button class="' +
          slotClass +
          ' empty" type="button" data-slot="' +
          i +
          '" aria-label="Пустой слот реликвии ' +
          (i + 1) +
          '">' +
          '<span class="slot-diamond" aria-hidden="true"></span>' +
          '</button>';
      }
    }

    return html;
  }

  function renderRelicShelf() {
    var maxSlots = DO.config.ECONOMY.maxRelicSlots;

    if (dom.relicShelf) {
      dom.relicShelf.innerHTML = buildShelfSlotsHTML('relic-slot');
    }
    if (dom.relicCount) {
      dom.relicCount.textContent = state.relics.length + ' / ' + maxSlots;
    }
    if (dom.shopMyRelics) {
      dom.shopMyRelics.innerHTML = buildShelfSlotsHTML('shop-mini-slot');
    }
    if (dom.shopRelicCount) {
      dom.shopRelicCount.textContent = state.relics.length + ' / ' + maxSlots + ' · тап — порядок / продажа';
    }
  }

  function openRelicTooltip(slotIndex) {
    var inst = state.relics[slotIndex];
    if (!inst || !dom.tooltip) {
      closeTooltip();
      return;
    }

    var boss = getActiveBoss();
    var isSilenced = Boolean(boss && boss.id === 'silencer' && slotIndex === state.silencedSlot);

    tooltipState.open = true;
    tooltipState.mode = 'owned';
    tooltipState.slotIndex = slotIndex;

    if (dom.tooltipTitle) dom.tooltipTitle.textContent = inst.icon + ' ' + inst.name;
    if (dom.tooltipTag) {
      dom.tooltipTag.textContent =
        (DO.relics.RARITY_LABELS[inst.rarity] || 'Реликвия') + (isSilenced ? ' · ОТКЛЮЧЕНА' : '');
    }
    if (dom.tooltipBody) {
      dom.tooltipBody.textContent = DO.relics.getDescription(inst, state);
    }

    if (dom.tooltipActions) {
      dom.tooltipActions.classList.remove('hidden');
    }
    if (dom.btnRelicLeft) {
      dom.btnRelicLeft.disabled = slotIndex <= 0 || state.isAnimating;
    }
    if (dom.btnRelicRight) {
      dom.btnRelicRight.disabled = slotIndex >= state.relics.length - 1 || state.isAnimating;
    }
    if (dom.btnRelicSell) {
      dom.btnRelicSell.disabled = state.isAnimating;
      dom.btnRelicSell.innerHTML = 'Продать (+' + DO.relics.getSellValue(inst) + COIN_INLINE + ')';
    }

    dom.tooltip.classList.remove('hidden');
  }

  function openShopRelicTooltip(inst) {
    if (!inst || !dom.tooltip) return;

    tooltipState.open = true;
    tooltipState.mode = 'shop_relic';
    tooltipState.slotIndex = -1;

    if (dom.tooltipTitle) dom.tooltipTitle.textContent = inst.icon + ' ' + inst.name;
    if (dom.tooltipTag) {
      dom.tooltipTag.innerHTML =
        (DO.relics.RARITY_LABELS[inst.rarity] || 'Реликвия') + ' · ' + inst.cost + COIN_INLINE;
    }
    if (dom.tooltipBody) {
      dom.tooltipBody.textContent = DO.relics.getDescription(inst, state);
    }
    if (dom.tooltipActions) {
      dom.tooltipActions.classList.add('hidden');
    }

    dom.tooltip.classList.remove('hidden');
  }

  function closeTooltip() {
    tooltipState.open = false;
    tooltipState.mode = null;
    tooltipState.slotIndex = -1;
    if (dom.tooltip) {
      dom.tooltip.classList.add('hidden');
    }
  }

  function moveSelectedRelic(delta) {
    if (state.isAnimating || tooltipState.mode !== 'owned') return;
    var idx = tooltipState.slotIndex;
    var targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= state.relics.length) return;

    DO.audio.resume();
    DO.audio.uiClick();

    var temp = state.relics[idx];
    state.relics[idx] = state.relics[targetIdx];
    state.relics[targetIdx] = temp;

    if (state.silencedSlot === idx) {
      state.silencedSlot = targetIdx;
    } else if (state.silencedSlot === targetIdx) {
      state.silencedSlot = idx;
    }

    renderRelicShelf();
    openRelicTooltip(targetIdx);
    haptic('selection');

    if (dom.modalShop && !dom.modalShop.classList.contains('hidden')) {
      saveActiveRun('shop');
    }
  }

  function sellSelectedRelic() {
    if (state.isAnimating || tooltipState.mode !== 'owned') return;
    var idx = tooltipState.slotIndex;
    var inst = state.relics[idx];
    if (!inst) return;

    DO.audio.resume();
    DO.audio.shopBuy();

    var sellValue = DO.relics.getSellValue(inst);
    state.gold += sellValue;
    state.relics.splice(idx, 1);

    if (state.silencedSlot === idx) {
      state.silencedSlot = -1;
    } else if (idx < state.silencedSlot) {
      state.silencedSlot -= 1;
    }

    closeTooltip();
    renderRelicShelf();
    renderHUD();
    if (dom.modalShop && !dom.modalShop.classList.contains('hidden')) {
      renderShop();
      saveActiveRun('shop');
      spawnSparksAtElement(dom.shopGold, '#FBBF24', 16);
    } else {
      spawnSparksAtElement(dom.hudGoldVal, '#FBBF24', 16);
    }
    haptic('medium');
  }

  function updateControlsState() {
    var busy = state.isAnimating || state.isRolling;
    if (dom.btnReroll) {
      dom.btnReroll.disabled = busy || state.rerollsLeft <= 0;
    }
    if (dom.btnPlay) {
      dom.btnPlay.disabled = busy || state.handsLeft <= 0;
    }
  }

  function renderGoldHUD() {
    if (dom.hudGoldVal) {
      dom.hudGoldVal.textContent = DO.config.formatNum(state.gold);
    }
    if (dom.shopGold) {
      dom.shopGold.textContent = DO.config.formatNum(state.gold);
    }
  }

  function renderHUD() {
    var target = DO.config.getTargetScore(state.ante, state.roundIdx);
    var roundName = DO.config.ROUND_NAMES[state.roundIdx] || 'МАЛЫЙ';
    var pct = target > 0 ? Math.min(100, Math.round((state.roundScore / target) * 100)) : 0;

    if (dom.hudStage) {
      var suffix = state.ante > DO.config.ECONOMY.maxAntes ? ' · ∞' : '';
      dom.hudStage.textContent = 'ЭТАП ' + state.ante + ' · ' + roundName + suffix;
    }
    if (dom.hudScore) {
      dom.hudScore.textContent = DO.config.formatNum(state.roundScore);
    }
    if (dom.hudTarget) {
      dom.hudTarget.textContent = DO.config.formatNum(target);
    }
    if (dom.targetFill) {
      dom.targetFill.style.width = pct + '%';
    }
    if (dom.targetTrack) {
      dom.targetTrack.setAttribute('aria-valuemax', String(target));
      dom.targetTrack.setAttribute('aria-valuenow', String(state.roundScore));
    }
    renderGoldHUD();
    if (dom.hudHandsLeft) {
      dom.hudHandsLeft.textContent = String(state.handsLeft);
    }
    if (dom.hudRerollsLeft) {
      dom.hudRerollsLeft.textContent = String(state.rerollsLeft);
    }

    var boss = getActiveBoss();
    if (dom.bossBanner) {
      dom.bossBanner.classList.toggle('hidden', !boss);
      if (boss) {
        if (dom.bossTitle) dom.bossTitle.textContent = 'БОСС · ' + boss.name.toUpperCase();
        if (dom.bossDesc) dom.bossDesc.textContent = boss.desc;
      }
    }

    updateControlsState();
  }

  function triggerBump(el) {
    if (!el) return;
    el.classList.remove('bump');
    void el.offsetWidth;
    el.classList.add('bump');
    setTimeout(function () {
      el.classList.remove('bump');
    }, 260);
  }

  function triggerAppShake(level) {
    if (!dom.app) return;
    dom.app.classList.remove('shake-sm', 'shake-lg');
    void dom.app.offsetWidth;
    var cls = level === 'lg' ? 'shake-lg' : 'shake-sm';
    dom.app.classList.add(cls);
    if (shakeTimer) clearTimeout(shakeTimer);
    shakeTimer = setTimeout(function () {
      if (dom.app) {
        dom.app.classList.remove('shake-sm', 'shake-lg');
      }
    }, level === 'lg' ? 360 : 240);
  }

  function computeAdjustedEval() {
    var raw = DO.rules.evaluateHand(getDiceValues(), state.handLevels);
    var boss = getActiveBoss();
    var blocked = Boolean(boss && boss.id === 'high_bar' && (raw.id === 'HIGH' || raw.id === 'PAIR'));
    var baseChips = blocked ? 0 : raw.baseChips;
    var baseMult = blocked
      ? 0
      : boss && boss.id === 'dampener'
      ? Math.max(1, raw.baseMult - 1)
      : raw.baseMult;

    return {
      id: raw.id,
      name: raw.name,
      level: raw.level,
      baseChips: baseChips,
      baseMult: baseMult,
      blocked: blocked,
      scoringIndices: blocked ? [] : raw.scoringIndices
    };
  }

  function updateLiveEvaluation(bump) {
    var res = computeAdjustedEval();
    state.currentEval = res;

    var baseTotal = res.baseChips * res.baseMult;
    if (dom.handName) {
      dom.handName.textContent = res.blocked ? res.name + ' · БЛОК' : res.name;
    }
    if (dom.handLvl) dom.handLvl.textContent = 'Ур. ' + res.level;
    if (dom.calcChips) dom.calcChips.textContent = DO.config.formatNum(res.baseChips);
    if (dom.calcMult) {
      dom.calcMult.classList.remove('on-fire');
      dom.calcMult.textContent = formatMultDisplay(res.baseMult);
    }
    if (dom.calcPreview) {
      dom.calcPreview.classList.remove('slam');
      dom.calcPreview.textContent = res.blocked
        ? 'ЗАБЛОКИРОВАНО (0)'
        : '= ' + DO.config.formatNum(baseTotal);
    }

    if (bump) {
      triggerBump(dom.calcChips);
      triggerBump(dom.calcMult);
    }

    renderDice();
  }

  function renderRecords() {
    if (!dom.startRecords) return;
    var recs = getSavedRecords();

    if (recs.bestAnte > 0) {
      if (dom.recAnte) dom.recAnte.textContent = String(recs.bestAnte);
      if (dom.recHand) dom.recHand.textContent = DO.config.formatNum(recs.bestHand);
      dom.startRecords.classList.remove('hidden');
    } else {
      dom.startRecords.classList.add('hidden');
    }
  }

  function updateStartScreenButtons() {
    var saved = loadActiveRun();
    if (saved && dom.btnContinue && dom.btnStart) {
      dom.btnContinue.textContent = '▶ ПРОДОЛЖИТЬ (Этап ' + saved.ante + ')';
      dom.btnContinue.classList.remove('hidden');
      dom.btnStart.classList.remove('btn-primary-hero');
      dom.btnStart.classList.add('btn-secondary-hero');
      dom.btnStart.textContent = 'НОВЫЙ ЗАБЕГ';
    } else if (dom.btnContinue && dom.btnStart) {
      dom.btnContinue.classList.add('hidden');
      dom.btnStart.classList.remove('btn-secondary-hero');
      dom.btnStart.classList.add('btn-primary-hero');
      dom.btnStart.textContent = 'НАЧАТЬ ЗАБЕГ';
    }
  }

  function clearRollTimers() {
    while (rollTimers.length) {
      clearTimeout(rollTimers.pop());
    }
    while (swapTimers.length) {
      clearTimeout(swapTimers.pop());
    }
  }

  function rollDieValueForMaterial(material) {
    if (material === 'heavy') {
      var r = Math.random();
      if (r < 0.1) return 1;
      if (r < 0.2) return 2;
      if (r < 0.3) return 3;
      if (r < 0.4) return 4;
      if (r < 0.7) return 5;
      return 6;
    }
    return Math.floor(Math.random() * 6) + 1;
  }

  function flashTrayHint(message) {
    if (!dom.trayHint) return;
    dom.trayHint.textContent = message;
    if (hintTimer) clearTimeout(hintTimer);
    hintTimer = setTimeout(function () {
      if (dom.trayHint) {
        dom.trayHint.textContent = 'Нажми на кубик, чтобы заморозить';
      }
    }, 1700);
  }

  /* ========================================================================
     Броски, заморозка, Босс-эффекты и Каскадный Подсчёт
     ======================================================================== */

  function rollDice(forceAll) {
    if (!dom.diceTray) return Promise.resolve();

    var dieEls = dom.diceTray.querySelectorAll('.die');
    var rolledIndices = [];

    for (var i = 0; i < state.dice.length; i++) {
      if (forceAll) {
        state.dice[i].held = false;
        state.dice[i].clamped = false;
      }
      if (!state.dice[i].held) {
        rolledIndices.push(i);
      }
    }

    if (rolledIndices.length === 0) {
      flashTrayHint('Все 5 кубиков заморожены — нажми на грань, чтобы снять замок');
      haptic('light');
      return Promise.resolve();
    }

    clearRollTimers();
    closeTooltip();
    state.isRolling = true;
    state.currentEval = null;
    renderDice();
    updateControlsState();

    DO.audio.diceRoll(rolledIndices.length);
    haptic('medium');

    return new Promise(function (resolve) {
      for (var r = 0; r < rolledIndices.length; r++) {
        (function (idx, order) {
          var el = dieEls[idx];
          var nextVal = rollDieValueForMaterial(state.dice[idx].material);
          state.dice[idx].value = nextVal;

          if (!el) return;
          el.classList.remove('rolling', 'scoring', 'pop', 'cursed-six');
          void el.offsetWidth;
          el.classList.add('rolling');

          var swapDelay = 135 + order * 32;
          var endDelay = 415 + order * 32;

          swapTimers.push(
            setTimeout(function () {
              el.setAttribute('data-value', String(nextVal));
              el.setAttribute('aria-label', 'Кубик ' + (idx + 1) + ': грань ' + nextVal);
            }, swapDelay)
          );

          rollTimers.push(
            setTimeout(function () {
              el.classList.remove('rolling');
              if (order === rolledIndices.length - 1) {
                state.isRolling = false;
                updateLiveEvaluation(false);
                updateControlsState();
                resolve();
              }
            }, endDelay)
          );
        })(rolledIndices[r], r);
      }
    });
  }

  function toggleHold(index) {
    if (state.isAnimating || state.isRolling) return;
    var die = state.dice[index];
    if (!die) return;

    DO.audio.resume();

    if (die.clamped) {
      triggerAppShake('sm');
      flashTrayHint('Кубик зажат Железным капканом до конца Сдачи');
      haptic('warning');
      return;
    }

    var boss = getActiveBoss();
    if (boss && boss.id === 'overdrive_titan' && !die.held) {
      var heldCount = 0;
      for (var i = 0; i < state.dice.length; i++) {
        if (state.dice[i].held) heldCount += 1;
      }
      if (heldCount >= 2) {
        triggerAppShake('sm');
        flashTrayHint('Макс. 2 замка!');
        haptic('warning');
        return;
      }
    }

    die.held = !die.held;
    renderDice();
    DO.audio.dieLock(die.held);
    haptic('selection');
  }

  async function handleRerollClick() {
    if (state.isAnimating || state.isRolling || state.rerollsLeft <= 0) return;

    DO.audio.resume();

    var anyUnheld = false;
    for (var i = 0; i < state.dice.length; i++) {
      if (!state.dice[i].held) {
        anyUnheld = true;
        break;
      }
    }

    if (!anyUnheld) {
      DO.audio.uiClick();
      flashTrayHint('Все 5 кубиков заморожены — сними замок с нужных граней');
      haptic('light');
      return;
    }

    state.rerollsLeft -= 1;

    for (var r = 0; r < state.relics.length; r++) {
      if (r === state.silencedSlot) continue;
      var inst = state.relics[r];
      var def = DO.relics.getById(inst.id);
      if (def && typeof def.onReroll === 'function') {
        def.onReroll(state, inst);
      }
    }

    renderRelicShelf();
    renderHUD();
    await rollDice(false);

    // Босс «Железный капкан»: после переброса 1 случайный незамороженный кубик фиксируется
    var boss = getActiveBoss();
    if (boss && boss.id === 'iron_clamp') {
      var unheldIndices = [];
      for (var u = 0; u < state.dice.length; u++) {
        if (!state.dice[u].held) {
          unheldIndices.push(u);
        }
      }
      if (unheldIndices.length > 0) {
        var clampIdx = unheldIndices[Math.floor(Math.random() * unheldIndices.length)];
        state.dice[clampIdx].held = true;
        state.dice[clampIdx].clamped = true;
        renderDice();
        DO.audio.dieLock(true);
        haptic('warning');

        var dieEls = dom.diceTray ? dom.diceTray.querySelectorAll('.die') : [];
        if (dieEls[clampIdx]) {
          spawnFloatingText(dieEls[clampIdx], 'КАПКАН!', '#CBD5E1');
          spawnSparksAtElement(dieEls[clampIdx], '#94A3B8', 12);
        }
      }
    }
  }

  function animateScoreTick(fromScore, toScore, target, durationMs) {
    return new Promise(function (resolve) {
      var startTs = 0;
      var diff = toScore - fromScore;

      function step(ts) {
        if (!startTs) startTs = ts;
        var elapsed = ts - startTs;
        var t = Math.min(1, elapsed / durationMs);
        var eased = 1 - Math.pow(1 - t, 3);
        var current = Math.round(fromScore + diff * eased);
        var pct = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;

        if (dom.hudScore) {
          dom.hudScore.textContent = DO.config.formatNum(current);
        }
        if (dom.targetFill) {
          dom.targetFill.style.width = pct + '%';
        }
        if (dom.targetTrack) {
          dom.targetTrack.setAttribute('aria-valuenow', String(current));
        }

        if (t < 1) {
          global.requestAnimationFrame(step);
        } else {
          resolve();
        }
      }

      global.requestAnimationFrame(step);
    });
  }

  function updateFormulaDisplay(ctx) {
    if (dom.calcChips) {
      dom.calcChips.textContent = DO.config.formatNum(ctx.chips);
    }
    if (dom.calcMult) {
      dom.calcMult.textContent = formatMultDisplay(ctx.mult);
    }
    if (dom.calcPreview) {
      dom.calcPreview.textContent = '= ' + DO.config.formatNum(Math.round(ctx.chips * ctx.mult));
    }
  }

  function getFxPalette(fxType) {
    var isPaper = state.theme === 'paper';
    if (fxType === 'chips') {
      return { text: isPaper ? '#2563EB' : '#60A5FA', spark: '#3B82F6' };
    }
    if (fxType === 'mult') {
      return { text: isPaper ? '#BE123C' : '#FB7185', spark: '#E11D48' };
    }
    return { text: isPaper ? '#B45309' : '#FBBF24', spark: '#FBBF24' };
  }

  function getBaseRerollsForCurrentRound() {
    var boss = getActiveBoss();
    return boss && boss.id === 'short_fuse' ? 2 : DO.config.ECONOMY.baseRerolls;
  }

  function setupRoundBossState() {
    var eco = DO.config.ECONOMY;
    var boss = getActiveBoss();

    for (var d = 0; d < state.dice.length; d++) {
      state.dice[d].clamped = false;
    }

    state.handsLeft = eco.baseHands;
    state.rerollsLeft = getBaseRerollsForCurrentRound();
    state.silencedSlot = -1;

    if (boss && boss.id === 'silencer' && state.relics.length > 0) {
      state.silencedSlot = Math.floor(Math.random() * state.relics.length);
    }

    // Хуки начала раунда для не-отключённых реликвий
    for (var i = 0; i < state.relics.length; i++) {
      if (i === state.silencedSlot) continue;
      var inst = state.relics[i];
      var def = DO.relics.getById(inst.id);
      if (def && typeof def.onRoundStart === 'function') {
        def.onRoundStart(state, inst);
      }
    }
  }

  function buildPayoutObject(baseReward, handsLeft, handsBonus, interest, relicGoldBonus) {
    return {
      baseReward: baseReward,
      handsLeft: handsLeft,
      handsBonus: handsBonus,
      interest: interest,
      relicGoldBonus: relicGoldBonus,
      total: baseReward + handsBonus + interest + relicGoldBonus
    };
  }

  function formatPayoutHTML(p) {
    if (!p) return '';
    return (
      'Раунд +' +
      p.baseReward +
      ' · Сдачи +' +
      p.handsBonus +
      ' · Банк +' +
      p.interest +
      (p.relicGoldBonus > 0 ? ' · Рел. +' + p.relicGoldBonus : '') +
      ' (+' +
      p.total +
      COIN_INLINE +
      ')'
    );
  }

  async function handlePlayClick() {
    if (state.isAnimating || state.isRolling || state.handsLeft <= 0) return;

    DO.audio.resume();
    closeTooltip();
    state.isAnimating = true;
    state.handsLeft -= 1;
    var wasLastHand = state.handsLeft === 0;
    var boss = getActiveBoss();

    // Босс «Налог крупье»: списывает 1 монету при сыгранной сдаче
    var isPaper = state.theme === 'paper';
    if (boss && boss.id === 'house_tax' && state.gold > 0) {
      state.gold = Math.max(0, state.gold - 1);
      if (dom.hudGoldVal) {
        spawnFloatingText(dom.hudGoldVal, '-1', isPaper ? '#BE123C' : '#FB7185');
        spawnSparksAtElement(dom.hudGoldVal, '#E11D48', 10);
      }
    }

    renderHUD();

    var evalRes = computeAdjustedEval();
    state.currentEval = evalRes;
    renderDice();

    var ctx = {
      chips: evalRes.baseChips,
      mult: evalRes.baseMult,
      evalRes: evalRes,
      dice: state.dice,
      state: state,
      wasLastHand: wasLastHand
    };

    var chipTextColor = isPaper ? '#2563EB' : '#60A5FA';
    var multTextColor = isPaper ? '#BE123C' : '#FB7185';
    var goldTextColor = isPaper ? '#B45309' : '#FBBF24';

    var dieEls = dom.diceTray ? dom.diceTray.querySelectorAll('.die') : [];
    var shelfEls = dom.relicShelf ? dom.relicShelf.querySelectorAll('.relic-slot') : [];
    var target = DO.config.getTargetScore(state.ante, state.roundIdx);
    var handTotal = 0;

    if (evalRes.blocked) {
      // Босс «Высокая планка»: Старшая грань и Пара дают 0 × 0
      if (dom.handName) dom.handName.textContent = evalRes.name + ' · БЛОК';
      if (dom.handLvl) dom.handLvl.textContent = 'Ур. ' + evalRes.level;
      if (dom.calcChips) dom.calcChips.textContent = '0';
      if (dom.calcMult) {
        dom.calcMult.classList.remove('on-fire');
        dom.calcMult.textContent = '0';
      }
      if (dom.calcPreview) {
        dom.calcPreview.classList.remove('slam');
        dom.calcPreview.textContent = 'ЗАБЛОКИРОВАНО БОССОМ!';
        triggerBump(dom.calcPreview);
        spawnFloatingText(dom.calcPreview, 'ЗАБЛОКИРОВАНО БОССОМ!', multTextColor);
      }
      triggerAppShake('sm');
      DO.audio.roundFail();
      haptic('warning');
      await wait(520);
    } else {
      // 1. База комбинации
      if (dom.handName) dom.handName.textContent = evalRes.name;
      if (dom.handLvl) dom.handLvl.textContent = 'Ур. ' + evalRes.level;
      if (dom.calcMult) dom.calcMult.classList.remove('on-fire');
      if (dom.calcPreview) dom.calcPreview.classList.remove('slam');
      updateFormulaDisplay(ctx);
      triggerBump(dom.calcChips);
      triggerBump(dom.calcMult);
      DO.audio.tallyStep(0);
      await wait(220);

      // 2. Цикл по играющим кубикам scoringIndices слева направо
      var step = 1;
      var stepDelay = evalRes.scoringIndices.length >= 4 ? 160 : 195;

      for (var i = 0; i < evalRes.scoringIndices.length; i++) {
        var dieIdx = evalRes.scoringIndices[i];
        var die = state.dice[dieIdx];
        var dieEl = dieEls[dieIdx];

        // Босс «Проклятие шестёрок»: 6 не дают фишек и не запускают эффекты
        if (boss && boss.id === 'curse_six' && die.value === 6) {
          if (dieEl) {
            dieEl.classList.add('pop');
            spawnFloatingText(dieEl, 'ПРОКЛЯТА', '#94A3B8');
          }
          await wait(165);
          if (dieEl) dieEl.classList.remove('pop');
          continue;
        }

        var extraTriggers = 0;
        var repeatSlots = [];
        for (var rr = 0; rr < state.relics.length; rr++) {
          if (rr === state.silencedSlot) continue;
          var rInst = state.relics[rr];
          var rDef = DO.relics.getById(rInst.id);
          if (rDef && typeof rDef.getExtraTriggers === 'function') {
            var extra = rDef.getExtraTriggers(die, dieIdx, i, ctx, rInst) || 0;
            if (extra > 0) {
              extraTriggers += extra;
              repeatSlots.push(rr);
            }
          }
        }

        var totalTriggers = 1 + extraTriggers;

        for (var t = 0; t < totalTriggers; t++) {
          if (t > 0) {
            for (var rs = 0; rs < repeatSlots.length; rs++) {
              var repSlotEl = shelfEls[repeatSlots[rs]];
              if (repSlotEl) {
                repSlotEl.classList.add('pop');
                spawnFloatingText(repSlotEl, '↻ ПОВТОР', goldTextColor);
                spawnSparksAtElement(repSlotEl, '#FBBF24', 10);
              }
            }
          }

          var prevMult = ctx.mult;
          ctx.chips += die.value;

          if (dieEl) {
            dieEl.classList.add('pop');
            spawnFloatingText(dieEl, '+' + die.value, chipTextColor);
            spawnSparksAtElement(dieEl, '#3B82F6', 12);
          }

          if (die.material === 'heavy') {
            ctx.chips += 15;
            if (dieEl) {
              spawnFloatingText(dieEl, '+15 ⚒', chipTextColor);
              spawnSparksAtElement(dieEl, '#60A5FA', 8);
            }
          } else if (die.material === 'gold') {
            state.gold += 2;
            renderGoldHUD();
            if (dieEl) {
              spawnFloatingText(dieEl, '+2', goldTextColor);
              spawnSparksAtElement(dieEl, '#FBBF24', 14);
            }
            if (dom.hudGoldVal) {
              spawnSparksAtElement(dom.hudGoldVal, '#FBBF24', 8);
            }
          } else if (die.material === 'glass') {
            ctx.mult = Math.round(ctx.mult * 2 * 100) / 100;
            if (dieEl) {
              spawnFloatingText(dieEl, '×2', multTextColor);
              spawnSparksAtElement(dieEl, '#38BDF8', 16);
            }
          }

          updateFormulaDisplay(ctx);
          triggerBump(dom.calcChips);
          if (ctx.mult !== prevMult) {
            triggerBump(dom.calcMult);
          }

          DO.audio.tallyStep(step++);
          haptic('light');
          await wait(stepDelay);

          if (dieEl) dieEl.classList.remove('pop');
          if (t > 0) {
            for (var rs2 = 0; rs2 < repeatSlots.length; rs2++) {
              var repSlotEl2 = shelfEls[repeatSlots[rs2]];
              if (repSlotEl2) repSlotEl2.classList.remove('pop');
            }
          }

          // Хуки onDieScored у надетых (не отключённых) реликвий слева направо
          for (var s = 0; s < state.relics.length; s++) {
            if (s === state.silencedSlot) continue;
            var inst = state.relics[s];
            var def = DO.relics.getById(inst.id);
            if (def && typeof def.onDieScored === 'function') {
              var chipsBefore = ctx.chips;
              var multBefore = ctx.mult;
              var fxRes = def.onDieScored(die, dieIdx, ctx, inst);
              if (fxRes) {
                var slotEl = shelfEls[s];
                var palette = getFxPalette(fxRes.fxType);
                if (slotEl) {
                  slotEl.classList.add('pop');
                  spawnFloatingText(slotEl, fxRes.label, palette.text);
                  spawnSparksAtElement(slotEl, palette.spark, 12);
                }
                updateFormulaDisplay(ctx);
                if (ctx.chips !== chipsBefore) triggerBump(dom.calcChips);
                if (ctx.mult !== multBefore) triggerBump(dom.calcMult);
                DO.audio.tallyStep(step++);
                haptic('light');
                await wait(135);
                if (slotEl) slotEl.classList.remove('pop');
              }
            }
          }
        }
      }

      // 3. Стальные кубики, НЕ вошедшие в сыгранную комбинацию
      for (var stIdx = 0; stIdx < state.dice.length; stIdx++) {
        if (evalRes.scoringIndices.indexOf(stIdx) === -1 && state.dice[stIdx].material === 'steel') {
          var steelEl = dieEls[stIdx];
          ctx.mult = Math.round(ctx.mult * 1.5 * 100) / 100;

          if (steelEl) {
            steelEl.classList.add('pop');
            spawnFloatingText(steelEl, '×1.5', multTextColor);
            spawnSparksAtElement(steelEl, '#94A3B8', 14);
          }

          updateFormulaDisplay(ctx);
          triggerBump(dom.calcMult);
          DO.audio.tallyStep(step++);
          haptic('light');
          await wait(180);

          if (steelEl) steelEl.classList.remove('pop');
        }
      }

      // 4. Полка Реликвий (onAfterDice, строго слева направо)
      for (var rIdx = 0; rIdx < state.relics.length; rIdx++) {
        if (rIdx === state.silencedSlot) continue;
        var rInst2 = state.relics[rIdx];
        var rDef2 = DO.relics.getById(rInst2.id);
        if (rDef2 && typeof rDef2.onAfterDice === 'function') {
          var cBefore = ctx.chips;
          var mBefore = ctx.mult;
          var afterFx = rDef2.onAfterDice(ctx, rInst2);
          if (afterFx) {
            var rSlotEl = shelfEls[rIdx];
            var rPalette = getFxPalette(afterFx.fxType);
            if (rSlotEl) {
              var badgeEl = rSlotEl.querySelector('.relic-badge');
              if (badgeEl) badgeEl.textContent = DO.relics.getBadgeText(rInst2, state);
              rSlotEl.classList.add('pop');
              spawnFloatingText(rSlotEl, afterFx.label, rPalette.text);
              spawnSparksAtElement(rSlotEl, rPalette.spark, 14);
            }

            updateFormulaDisplay(ctx);
            if (ctx.chips !== cBefore) triggerBump(dom.calcChips);
            if (ctx.mult !== mBefore) triggerBump(dom.calcMult);
            DO.audio.tallyStep(step++);
            haptic('light');
            await wait(185);

            if (rSlotEl) rSlotEl.classList.remove('pop');
          }
        }
      }

      renderRelicShelf();

      // 5. Финальный удар Math.round(chips * mult) + Овердрайв-эффекты
      await wait(180);

      handTotal = Math.round(ctx.chips * ctx.mult);
      var isBig = handTotal >= target * 0.5;
      var isOverdrive = ctx.mult >= 15 || handTotal >= target;
      var isFire = isOverdrive || ctx.mult >= 8;

      state.runTotalScore += handTotal;
      if (handTotal > state.bestHandScore) {
        state.bestHandScore = handTotal;
      }

      if (dom.calcPreview) {
        dom.calcPreview.textContent = '= ' + DO.config.formatNum(handTotal);
        dom.calcPreview.classList.add('slam');
        triggerBump(dom.calcPreview);
      }

      DO.audio.scoreSlam(isBig || isOverdrive);

      if (isOverdrive) {
        if (dom.calcMult) dom.calcMult.classList.add('on-fire');
        triggerAppShake('lg');
        showOverdriveBanner(ctx.mult >= 15 ? '🔥 ОВЕРДРАЙВ!' : '⚡ ВАНШОТ!');
        spawnFireStreamAtElement(dom.scoreFormula || dom.calcPreview, 36);
        spawnSparksAtElement(dom.calcPreview, '#FBBF24', 32);
        setTimeout(function () {
          spawnFireStreamAtElement(dom.scoreFormula || dom.calcPreview, 24);
        }, 160);
        haptic('heavy');
      } else if (isFire) {
        if (dom.calcMult) dom.calcMult.classList.add('on-fire');
        triggerAppShake('lg');
        spawnSparksAtElement(dom.calcPreview, '#FBBF24', 28);
        spawnFloatingText(dom.calcPreview, '+' + DO.config.formatNum(handTotal) + '!', goldTextColor);
        haptic('heavy');
      } else {
        triggerAppShake('sm');
        spawnSparksAtElement(dom.calcPreview, '#F5D07A', 16);
        spawnFloatingText(
          dom.calcPreview,
          '+' + DO.config.formatNum(handTotal),
          isPaper ? '#9A5B06' : '#F5D07A'
        );
        haptic('medium');
      }

      var prevRoundScore = state.roundScore;
      state.roundScore += handTotal;
      await animateScoreTick(prevRoundScore, state.roundScore, target, 350);

      // Проверка хрупкости сыгравших Стеклянных кубиков (25% шанс разбиться)
      for (var g = 0; g < evalRes.scoringIndices.length; g++) {
        var gIdx = evalRes.scoringIndices[g];
        if (boss && boss.id === 'curse_six' && state.dice[gIdx].value === 6) continue;
        if (state.dice[gIdx].material === 'glass' && Math.random() < 0.25) {
          state.dice[gIdx].material = 'normal';
          var gEl = dieEls[gIdx];
          DO.audio.glassBreak();
          haptic('heavy');
          if (gEl) {
            spawnFloatingText(gEl, 'РАЗБИЛСЯ!', multTextColor);
            spawnSparksAtElement(gEl, '#BAE6FD', 22);
          }
          renderDice();

          for (var gb = 0; gb < state.relics.length; gb++) {
            if (gb === state.silencedSlot) continue;
            var gbInst = state.relics[gb];
            var gbDef = DO.relics.getById(gbInst.id);
            if (gbDef && typeof gbDef.onGlassBreak === 'function') {
              gbDef.onGlassBreak(gbInst);
              renderRelicShelf();
              shelfEls = dom.relicShelf ? dom.relicShelf.querySelectorAll('.relic-slot') : [];
              if (shelfEls[gb]) {
                shelfEls[gb].classList.add('pop');
                spawnFloatingText(shelfEls[gb], '+×0.4', goldTextColor);
                spawnSparksAtElement(shelfEls[gb], '#38BDF8', 14);
                setTimeout(
                  (function (node) {
                    return function () {
                      node.classList.remove('pop');
                    };
                  })(shelfEls[gb]),
                  240
                );
              }
            }
          }
          await wait(240);
        }
      }
    }

    // 6. Проверка завершения раунда
    if (state.roundScore >= target) {
      await wait(350);
      DO.audio.roundWin();
      spawnSparksAtElement(dom.targetPlate || dom.hudScore, '#FBBF24', 34);
      spawnSparksAtElement(dom.hudGoldVal, '#F5D07A', 16);
      haptic('success');

      var eco = DO.config.ECONOMY;
      var baseReward = eco.roundRewards[state.roundIdx] || 4;
      var handsBonus = state.handsLeft * eco.handBonusPerLeft;
      var interest = Math.min(eco.interestMax, Math.floor(state.gold / eco.interestStep));

      var relicGoldBonus = 0;
      for (var re = 0; re < state.relics.length; re++) {
        if (re === state.silencedSlot) continue;
        var reInst = state.relics[re];
        var reDef = DO.relics.getById(reInst.id);
        if (reDef && typeof reDef.onRoundEnd === 'function') {
          relicGoldBonus += reDef.onRoundEnd(state, reInst) || 0;
        }
      }

      var payout = buildPayoutObject(baseReward, state.handsLeft, handsBonus, interest, relicGoldBonus);
      state.gold += payout.total;

      state.shop.rerollCost = eco.shopRerollBase;
      state.shop.payout = payout;
      generateShopStock();

      var winRecords = persistRecords();
      renderRecords();
      renderHUD();
      saveActiveRun('shop');

      state.isAnimating = false;
      updateControlsState();

      // Победа после Босса 8-го Этапа: торжественный экран Победы + кнопка Бесконечного режима
      if (state.ante === eco.maxAntes && state.roundIdx === eco.roundsPerAnte - 1) {
        openVictoryModal(winRecords);
        return;
      }

      openShopModal();
      return;
    }

    if (state.handsLeft <= 0) {
      await wait(300);
      DO.audio.roundFail();
      haptic('error');
      var records = persistRecords();
      clearActiveRun();
      renderRecords();
      updateStartScreenButtons();
      setClosingConfirmation(false);

      state.isAnimating = false;
      updateControlsState();
      openDefeatModal(records);
      return;
    }

    // Раунд продолжается: новая Сдача
    await wait(300);
    if (dom.calcMult) dom.calcMult.classList.remove('on-fire');
    if (dom.calcPreview) dom.calcPreview.classList.remove('slam');
    state.rerollsLeft = getBaseRerollsForCurrentRound();
    renderHUD();

    state.isAnimating = false;
    await rollDice(true);
  }

  /* ========================================================================
     Магазин (#modal-shop): Реликвии, Свитки, Кузница и Предупреждение о Боссе
     ======================================================================== */

  function generateShopStock() {
    var ownedIds = [];
    for (var i = 0; i < state.relics.length; i++) {
      ownedIds.push(state.relics[i].id);
    }

    state.shop.relics = DO.relics.rollShopRelics(ownedIds, 3);

    var handsPool = DO.config.HANDS.slice();
    var scrolls = [];
    for (var s = 0; s < 2 && handsPool.length > 0; s++) {
      var pickIdx = Math.floor(Math.random() * handsPool.length);
      var hand = handsPool.splice(pickIdx, 1)[0];
      var curLvl = Math.max(1, Math.floor(state.handLevels[hand.id] || 1));
      scrolls.push({
        handId: hand.id,
        name: hand.name,
        level: curLvl,
        nextLevel: curLvl + 1,
        upgradeChips: hand.upgradeChips,
        upgradeMult: hand.upgradeMult,
        cost: hand.rank >= 6 ? 5 : 4,
        bought: false
      });
    }
    state.shop.scrolls = scrolls;

    var matKeys = ['gold', 'glass', 'steel', 'heavy'];
    var matId = matKeys[Math.floor(Math.random() * matKeys.length)];
    var mat = DO.config.MATERIALS[matId];
    state.shop.forge = {
      materialId: matId,
      name: mat.shortName || mat.name,
      fullName: mat.name,
      badge: mat.badge || '⚒',
      desc: mat.desc,
      cost: matId === 'glass' || matId === 'steel' ? 6 : 5,
      bought: false
    };
    state.shop.forgePicking = false;
  }

  function renderShop() {
    if (!dom.modalShop) return;

    renderGoldHUD();
    if (dom.shopPayoutLine) {
      dom.shopPayoutLine.innerHTML = formatPayoutHTML(state.shop.payout);
    }

    // Предупреждение о Боссе этого (или следующего при победе над боссом) этапа
    if (dom.shopBossWarn) {
      var previewAnte = state.roundIdx === 2 ? state.ante + 1 : state.ante;
      var upcomingBoss = getBossForAnte(previewAnte);
      if (upcomingBoss) {
        dom.shopBossWarn.textContent =
          '⚠️ Босс Этапа ' + previewAnte + ': ' + upcomingBoss.name + ' — ' + upcomingBoss.shortDesc;
        dom.shopBossWarn.classList.remove('hidden');
      } else {
        dom.shopBossWarn.classList.add('hidden');
      }
    }

    renderRelicShelf();

    // 1. Витрина Реликвий
    if (dom.shopRelics) {
      var hasFreeSlot = state.relics.length < DO.config.ECONOMY.maxRelicSlots;
      var relicsHtml = '';
      for (var i = 0; i < state.shop.relics.length; i++) {
        var r = state.shop.relics[i];
        var rarityLabel = DO.relics.RARITY_LABELS[r.rarity] || 'Обычная';
        var descText = DO.relics.getDescription(r, state);
        var btnHtml = r.bought ? 'Куплено' : !hasFreeSlot ? 'Нет места' : r.cost + COIN_INLINE;
        var canBuy = !r.bought && hasFreeSlot && state.gold >= r.cost;

        relicsHtml +=
          '<div class="shop-relic-card rarity-' +
          r.rarity +
          '" data-shop-relic="' +
          i +
          '">' +
          '  <div class="shop-card-ico" aria-hidden="true">' +
          r.icon +
          '</div>' +
          '  <div class="shop-card-info">' +
          '    <div class="shop-card-title-row">' +
          '      <span class="shop-card-name">' +
          r.name +
          '</span>' +
          '      <span class="rarity-pill rarity-' +
          r.rarity +
          '">' +
          rarityLabel +
          '</span>' +
          '    </div>' +
          '    <div class="shop-card-desc">' +
          descText +
          '</div>' +
          '  </div>' +
          '  <button class="btn-buy" type="button" data-buy-relic="' +
          i +
          '"' +
          (canBuy ? '' : ' disabled') +
          '>' +
          btnHtml +
          '</button>' +
          '</div>';
      }
      dom.shopRelics.innerHTML = relicsHtml;
    }

    // 2. Витрина Свитков
    if (dom.shopScrolls) {
      var scrollsHtml = '';
      for (var s = 0; s < state.shop.scrolls.length; s++) {
        var sc = state.shop.scrolls[s];
        var scCanBuy = !sc.bought && state.gold >= sc.cost;
        var scBtnHtml = sc.bought ? 'Изучен' : sc.cost + COIN_INLINE;

        scrollsHtml +=
          '<div class="shop-scroll-card">' +
          '  <div>' +
          '    <div class="scroll-head">' +
          '      <span aria-hidden="true">📜</span>' +
          '      <span class="scroll-name">' +
          sc.name +
          '</span>' +
          '    </div>' +
          '    <div class="scroll-meta">' +
          '      <span class="scroll-lvl">Ур. ' +
          sc.level +
          ' → ' +
          sc.nextLevel +
          '</span> · +' +
          sc.upgradeChips +
          ' Ф, +' +
          sc.upgradeMult +
          ' М' +
          '    </div>' +
          '  </div>' +
          '  <button class="btn-buy" type="button" data-buy-scroll="' +
          s +
          '"' +
          (scCanBuy ? '' : ' disabled') +
          '>' +
          scBtnHtml +
          '</button>' +
          '</div>';
      }
      dom.shopScrolls.innerHTML = scrollsHtml;
    }

    // 3. Витрина Кузницы кубиков
    if (dom.shopForge && state.shop.forge) {
      var fg = state.shop.forge;
      var fgCanBuy = !fg.bought && state.gold >= fg.cost;
      var fgBtnHtml = fg.bought ? 'Закалено' : state.shop.forgePicking ? 'Выбери ↓' : fg.cost + COIN_INLINE;

      var forgeHtml =
        '<div class="shop-forge-card">' +
        '  <div class="shop-card-ico" aria-hidden="true">' +
        fg.badge +
        '</div>' +
        '  <div class="shop-card-info">' +
        '    <div class="shop-card-title-row">' +
        '      <span class="shop-card-name">Закалить: ' +
        fg.name +
        '</span>' +
        '    </div>' +
        '    <div class="shop-card-desc">' +
        fg.desc +
        '</div>' +
        '  </div>' +
        '  <button class="btn-buy" type="button" data-buy-forge="1"' +
        (fgCanBuy && !state.shop.forgePicking ? '' : ' disabled') +
        '>' +
        fgBtnHtml +
        '</button>' +
        '</div>';

      if (state.shop.forgePicking && !fg.bought) {
        var diceButtons = '';
        for (var d = 0; d < state.dice.length; d++) {
          var die = state.dice[d];
          var curMat = DO.config.MATERIALS[die.material];
          var matCls = curMat && curMat.cssClass ? ' ' + curMat.cssClass : '';
          var matLabel = curMat && die.material !== 'normal' ? curMat.shortName : 'База';

          diceButtons +=
            '<button class="forge-die-btn' +
            matCls +
            '" type="button" data-forge-die="' +
            d +
            '" aria-label="Закалить кубик ' +
            (d + 1) +
            '">' +
            '<span class="forge-die-val">' +
            die.value +
            '</span>' +
            '<span class="forge-die-mat">' +
            matLabel +
            '</span>' +
            '</button>';
        }

        forgeHtml +=
          '<div id="forge-picker" class="forge-picker">' +
          '  <div class="forge-picker-head">' +
          '    <span>Тапни по кубику для закалки (' +
          fg.name +
          '):</span>' +
          '    <button class="forge-cancel" type="button" data-forge-cancel="1">Отмена</button>' +
          '  </div>' +
          '  <div class="forge-dice-row">' +
          diceButtons +
          '  </div>' +
          '</div>';
      }

      dom.shopForge.innerHTML = forgeHtml;
    }

    if (dom.btnShopReroll) {
      dom.btnShopReroll.innerHTML = '🔄 Обновить (' + state.shop.rerollCost + COIN_INLINE + ')';
      dom.btnShopReroll.disabled = state.gold < state.shop.rerollCost;
    }
  }

  function openShopModal() {
    if (!dom.modalShop) return;
    closeTooltip();
    renderShop();
    dom.modalShop.classList.remove('hidden');
  }

  function buyShopRelic(index) {
    var offer = state.shop.relics[index];
    if (!offer || offer.bought) return;
    if (state.relics.length >= DO.config.ECONOMY.maxRelicSlots) return;
    if (state.gold < offer.cost) return;

    DO.audio.resume();
    DO.audio.shopBuy();

    state.gold -= offer.cost;
    offer.bought = true;
    state.relics.push(DO.relics.createInstance(offer.id));

    closeTooltip();
    renderHUD();
    renderShop();
    saveActiveRun('shop');
    spawnSparksAtElement(dom.shopGold, '#FBBF24', 18);
    haptic('medium');
  }

  function buyShopScroll(index) {
    var offer = state.shop.scrolls[index];
    if (!offer || offer.bought) return;
    if (state.gold < offer.cost) return;

    DO.audio.resume();
    DO.audio.shopBuy();

    state.gold -= offer.cost;
    offer.bought = true;
    state.handLevels[offer.handId] = (state.handLevels[offer.handId] || 1) + 1;

    renderHandsModal();
    updateLiveEvaluation(false);
    renderHUD();
    renderShop();
    saveActiveRun('shop');
    spawnSparksAtElement(dom.shopGold, '#60A5FA', 18);
    haptic('medium');
  }

  function startForgeSelection() {
    var fg = state.shop.forge;
    if (!fg || fg.bought || state.gold < fg.cost) return;
    DO.audio.resume();
    DO.audio.uiClick();
    state.shop.forgePicking = true;
    renderShop();
  }

  function applyForgeToDie(dieIndex) {
    var fg = state.shop.forge;
    var die = state.dice[dieIndex];
    if (!fg || fg.bought || !die || state.gold < fg.cost) return;

    DO.audio.resume();
    DO.audio.shopBuy();

    state.gold -= fg.cost;
    die.material = fg.materialId;
    fg.bought = true;
    state.shop.forgePicking = false;

    renderDice();
    renderHUD();
    renderShop();
    saveActiveRun('shop');
    spawnSparksAtElement(dom.shopGold, '#FBBF24', 18);
    haptic('medium');
  }

  function handleShopReroll() {
    if (state.gold < state.shop.rerollCost) return;

    DO.audio.resume();
    DO.audio.uiClick();

    state.gold -= state.shop.rerollCost;
    state.shop.rerollCost += DO.config.ECONOMY.shopRerollIncrement;
    generateShopStock();
    closeTooltip();
    renderHUD();
    renderShop();
    saveActiveRun('shop');
    haptic('medium');
  }

  function openDefeatModal(records) {
    if (!dom.modalEnd) return;

    var isEndless = state.ante > DO.config.ECONOMY.maxAntes;
    if (dom.endBadge) {
      dom.endBadge.textContent = isEndless ? 'БЕСКОНЕЧНЫЙ РЕЖИМ' : 'ЗАБЕГ ЗАВЕРШЁН';
    }
    if (dom.endTitle) {
      dom.endTitle.textContent = isEndless ? 'ФИНАЛ В БЕСКОНЕЧНОСТИ' : 'ПОРАЖЕНИЕ';
    }
    if (dom.endSubtitle) {
      dom.endSubtitle.textContent = isEndless
        ? 'Ты покорил 8 Этапов и дошёл до ' + state.ante + ' Этапа Бесконечного режима!'
        : 'Этап оказался крепче, но каждый забег делает тебя опаснее.';
    }
    if (dom.endAnte) dom.endAnte.textContent = String(state.ante);
    if (dom.endBestHand) dom.endBestHand.textContent = DO.config.formatNum(state.bestHandScore);
    if (dom.endScore) dom.endScore.textContent = DO.config.formatNum(state.runTotalScore);
    if (dom.endRecord) dom.endRecord.textContent = DO.config.formatNum(records.bestScore);

    if (dom.btnEndless) dom.btnEndless.classList.add('hidden');
    if (dom.btnRestart) {
      dom.btnRestart.classList.remove('btn-secondary-hero');
      dom.btnRestart.classList.add('btn-primary-hero');
    }

    dom.modalEnd.classList.remove('hidden');
  }

  function openVictoryModal(records) {
    if (!dom.modalEnd) return;

    setClosingConfirmation(false);

    if (dom.endBadge) dom.endBadge.textContent = 'ТРИУМФ';
    if (dom.endTitle) dom.endTitle.textContent = '🏆 ПОБЕДА! ЭТАП 8 ПРОЙДЕН';
    if (dom.endSubtitle) {
      dom.endSubtitle.textContent =
        'Титан Овердрайва повержен! Продолжи билд в Бесконечном режиме или начни новый забег.';
    }
    if (dom.endAnte) dom.endAnte.textContent = String(state.ante);
    if (dom.endBestHand) dom.endBestHand.textContent = DO.config.formatNum(state.bestHandScore);
    if (dom.endScore) dom.endScore.textContent = DO.config.formatNum(state.runTotalScore);
    if (dom.endRecord) dom.endRecord.textContent = DO.config.formatNum(records.bestScore);

    if (dom.btnEndless) dom.btnEndless.classList.remove('hidden');
    if (dom.btnRestart) {
      dom.btnRestart.classList.remove('btn-primary-hero');
      dom.btnRestart.classList.add('btn-secondary-hero');
    }

    dom.modalEnd.classList.remove('hidden');

    spawnFireStreamAtElement(dom.modalEnd, 40);
    setTimeout(function () {
      spawnSparksAtElement(dom.endTitle, '#FBBF24', 36);
    }, 180);
  }

  function enterEndlessMode() {
    DO.audio.resume();
    DO.audio.uiClick();
    setClosingConfirmation(true);
    if (dom.modalEnd) dom.modalEnd.classList.add('hidden');
    openShopModal();
    haptic('medium');
  }

  async function advanceToNextRound() {
    if (state.isAnimating || state.isRolling) return;
    DO.audio.resume();
    DO.audio.uiClick();
    closeTooltip();

    var eco = DO.config.ECONOMY;
    if (state.roundIdx < eco.roundsPerAnte - 1) {
      state.roundIdx += 1;
    } else {
      state.roundIdx = 0;
      state.ante += 1;
    }

    state.roundScore = 0;
    setupRoundBossState();

    if (dom.calcMult) dom.calcMult.classList.remove('on-fire');
    if (dom.calcPreview) dom.calcPreview.classList.remove('slam');
    if (dom.modalShop) dom.modalShop.classList.add('hidden');

    renderRelicShelf();
    renderHUD();
    await rollDice(true);
    saveActiveRun('round');
  }

  async function startRun() {
    DO.audio.resume();
    DO.audio.uiClick();
    clearRollTimers();
    closeTooltip();
    clearActiveRun();

    initState();
    setupRoundBossState();
    buildDiceDOM();
    renderRelicShelf();
    renderHUD();
    updateLiveEvaluation(false);
    setClosingConfirmation(true);

    if (dom.modalStart) dom.modalStart.classList.add('hidden');
    if (dom.modalShop) dom.modalShop.classList.add('hidden');
    if (dom.modalEnd) dom.modalEnd.classList.add('hidden');
    if (dom.modalHands) dom.modalHands.classList.add('hidden');

    await rollDice(true);
    saveActiveRun('round');
  }

  function resumeSavedRun() {
    var saved = loadActiveRun();
    if (!saved) {
      startRun();
      return;
    }

    DO.audio.resume();
    DO.audio.uiClick();
    clearRollTimers();
    closeTooltip();
    initState();

    state.ante = Math.max(1, Number(saved.ante) || 1);
    state.roundIdx = Math.max(0, Math.min(2, Number(saved.roundIdx) || 0));
    state.roundScore = Math.max(0, Number(saved.roundScore) || 0);
    state.runTotalScore = Math.max(0, Number(saved.runTotalScore) || 0);
    state.bestHandScore = Math.max(0, Number(saved.bestHandScore) || 0);
    state.gold = Math.max(0, Number(saved.gold) || 0);
    state.handsLeft = Math.max(0, Number(saved.handsLeft) || DO.config.ECONOMY.baseHands);
    state.rerollsLeft = Math.max(0, Number(saved.rerollsLeft) || 0);
    state.handLevels = saved.handLevels && typeof saved.handLevels === 'object' ? saved.handLevels : {};
    state.bossOrder = Array.isArray(saved.bossOrder) && saved.bossOrder.length > 0 ? saved.bossOrder : buildInitialBossOrder();
    state.silencedSlot = typeof saved.silencedSlot === 'number' ? saved.silencedSlot : -1;

    state.relics = [];
    if (Array.isArray(saved.relics)) {
      for (var i = 0; i < saved.relics.length; i++) {
        var rData = saved.relics[i];
        var inst = DO.relics.createInstance(rData.id);
        if (inst) {
          inst.stacks = Number(rData.stacks) || 0;
          inst.mult = typeof rData.mult === 'number' ? rData.mult : inst.mult;
          state.relics.push(inst);
        }
      }
    }

    if (Array.isArray(saved.dice) && saved.dice.length === DO.config.ECONOMY.diceCount) {
      state.dice = [];
      for (var d = 0; d < saved.dice.length; d++) {
        var sd = saved.dice[d];
        state.dice.push({
          index: d,
          value: Math.max(1, Math.min(6, Number(sd.value) || 1)),
          held: Boolean(sd.held),
          clamped: Boolean(sd.clamped),
          material: DO.config.MATERIALS[sd.material] ? sd.material : 'normal'
        });
      }
    }

    buildDiceDOM();
    renderRelicShelf();
    renderHUD();
    updateLiveEvaluation(false);
    setClosingConfirmation(true);

    if (dom.modalStart) dom.modalStart.classList.add('hidden');
    if (dom.modalEnd) dom.modalEnd.classList.add('hidden');
    if (dom.modalHands) dom.modalHands.classList.add('hidden');

    if (saved.phase === 'shop' && saved.shop) {
      state.shop = saved.shop;
      if (!Array.isArray(state.shop.relics) || !Array.isArray(state.shop.scrolls) || !state.shop.forge) {
        generateShopStock();
      }
      openShopModal();
    } else if (dom.modalShop) {
      dom.modalShop.classList.add('hidden');
    }
  }

  function openHandsModal() {
    if (!dom.modalHands) return;
    DO.audio.resume();
    DO.audio.uiClick();
    closeTooltip();
    renderHandsModal();
    switchRefTab('hands');
    dom.modalHands.classList.remove('hidden');
    haptic('light');
  }

  function closeHandsModal() {
    if (!dom.modalHands) return;
    dom.modalHands.classList.add('hidden');
  }

  function bindEvents() {
    if (dom.startThemes) {
      dom.startThemes.addEventListener('click', function (evt) {
        var chip = evt.target.closest('.theme-chip');
        if (!chip) return;
        DO.audio.resume();
        DO.audio.uiClick();
        var themeId = chip.getAttribute('data-theme-pick');
        if (themeId) {
          applyTheme(themeId, true);
          haptic('selection');
        }
      });
    }

    if (dom.btnTheme) {
      dom.btnTheme.addEventListener('click', cycleTheme);
    }

    if (dom.btnMute) {
      dom.btnMute.addEventListener('click', function () {
        var muted = DO.audio.toggleMute();
        dom.btnMute.classList.toggle('muted', muted);
        dom.btnMute.setAttribute('aria-pressed', muted ? 'true' : 'false');
        if (!muted) {
          DO.audio.uiClick();
        }
        haptic('light');
      });
    }

    if (dom.btnHands) {
      dom.btnHands.addEventListener('click', openHandsModal);
    }

    if (dom.tabHands) {
      dom.tabHands.addEventListener('click', function () {
        DO.audio.uiClick();
        switchRefTab('hands');
      });
    }

    if (dom.tabMaterials) {
      dom.tabMaterials.addEventListener('click', function () {
        DO.audio.uiClick();
        switchRefTab('materials');
      });
    }

    if (dom.btnCloseHands) {
      dom.btnCloseHands.addEventListener('click', function () {
        DO.audio.uiClick();
        closeHandsModal();
      });
    }

    if (dom.modalHands) {
      dom.modalHands.addEventListener('click', function (evt) {
        if (evt.target === dom.modalHands) {
          DO.audio.uiClick();
          closeHandsModal();
        }
      });
    }

    if (dom.btnContinue) {
      dom.btnContinue.addEventListener('click', resumeSavedRun);
    }

    if (dom.btnStart) {
      dom.btnStart.addEventListener('click', startRun);
    }

    if (dom.btnEndless) {
      dom.btnEndless.addEventListener('click', enterEndlessMode);
    }

    if (dom.btnRestart) {
      dom.btnRestart.addEventListener('click', startRun);
    }

    if (dom.btnShopNext) {
      dom.btnShopNext.addEventListener('click', advanceToNextRound);
    }

    if (dom.btnShopReroll) {
      dom.btnShopReroll.addEventListener('click', handleShopReroll);
    }

    if (dom.relicShelf) {
      dom.relicShelf.addEventListener('click', function (evt) {
        var slotEl = evt.target.closest('.relic-slot.filled');
        if (!slotEl) return;
        DO.audio.resume();
        DO.audio.uiClick();
        var idx = parseInt(slotEl.getAttribute('data-slot'), 10);
        if (!isNaN(idx)) {
          if (tooltipState.open && tooltipState.mode === 'owned' && tooltipState.slotIndex === idx) {
            closeTooltip();
          } else {
            openRelicTooltip(idx);
          }
        }
      });
    }

    if (dom.shopMyRelics) {
      dom.shopMyRelics.addEventListener('click', function (evt) {
        var slotEl = evt.target.closest('.shop-mini-slot.filled');
        if (!slotEl) return;
        DO.audio.resume();
        DO.audio.uiClick();
        var idx = parseInt(slotEl.getAttribute('data-slot'), 10);
        if (!isNaN(idx)) {
          if (tooltipState.open && tooltipState.mode === 'owned' && tooltipState.slotIndex === idx) {
            closeTooltip();
          } else {
            openRelicTooltip(idx);
          }
        }
      });
    }

    if (dom.shopRelics) {
      dom.shopRelics.addEventListener('click', function (evt) {
        var buyBtn = evt.target.closest('[data-buy-relic]');
        if (buyBtn) {
          var buyIdx = parseInt(buyBtn.getAttribute('data-buy-relic'), 10);
          if (!isNaN(buyIdx)) buyShopRelic(buyIdx);
          return;
        }
        var card = evt.target.closest('[data-shop-relic]');
        if (card) {
          var cardIdx = parseInt(card.getAttribute('data-shop-relic'), 10);
          var offer = state.shop.relics[cardIdx];
          if (offer) {
            DO.audio.resume();
            DO.audio.uiClick();
            openShopRelicTooltip(offer);
          }
        }
      });
    }

    if (dom.shopScrolls) {
      dom.shopScrolls.addEventListener('click', function (evt) {
        var btn = evt.target.closest('[data-buy-scroll]');
        if (!btn) return;
        var idx = parseInt(btn.getAttribute('data-buy-scroll'), 10);
        if (!isNaN(idx)) buyShopScroll(idx);
      });
    }

    if (dom.shopForge) {
      dom.shopForge.addEventListener('click', function (evt) {
        var buyBtn = evt.target.closest('[data-buy-forge]');
        if (buyBtn) {
          startForgeSelection();
          return;
        }
        var cancelBtn = evt.target.closest('[data-forge-cancel]');
        if (cancelBtn) {
          DO.audio.uiClick();
          state.shop.forgePicking = false;
          renderShop();
          return;
        }
        var dieBtn = evt.target.closest('[data-forge-die]');
        if (dieBtn) {
          var dieIdx = parseInt(dieBtn.getAttribute('data-forge-die'), 10);
          if (!isNaN(dieIdx)) applyForgeToDie(dieIdx);
        }
      });
    }

    if (dom.tooltipClose) {
      dom.tooltipClose.addEventListener('click', function () {
        DO.audio.uiClick();
        closeTooltip();
      });
    }

    if (dom.btnRelicLeft) {
      dom.btnRelicLeft.addEventListener('click', function () {
        moveSelectedRelic(-1);
      });
    }

    if (dom.btnRelicRight) {
      dom.btnRelicRight.addEventListener('click', function () {
        moveSelectedRelic(1);
      });
    }

    if (dom.btnRelicSell) {
      dom.btnRelicSell.addEventListener('click', sellSelectedRelic);
    }

    document.addEventListener('click', function (evt) {
      if (!tooltipState.open) return;
      if (
        evt.target.closest('#tooltip-popover') ||
        evt.target.closest('.relic-slot.filled') ||
        evt.target.closest('.shop-mini-slot.filled') ||
        evt.target.closest('[data-shop-relic]')
      ) {
        return;
      }
      closeTooltip();
    });

    if (dom.diceTray) {
      dom.diceTray.addEventListener('click', function (evt) {
        var dieEl = evt.target.closest('.die');
        if (!dieEl) return;
        var idx = parseInt(dieEl.getAttribute('data-index'), 10);
        if (!isNaN(idx)) {
          toggleHold(idx);
        }
      });
    }

    if (dom.btnReroll) {
      dom.btnReroll.addEventListener('click', handleRerollClick);
    }

    if (dom.btnPlay) {
      dom.btnPlay.addEventListener('click', handlePlayClick);
    }

    document.addEventListener('keydown', function (evt) {
      if (evt.key === 'Escape') {
        closeHandsModal();
        closeTooltip();
      }
    });

    global.addEventListener('resize', resizeFxCanvas);
  }

  function boot() {
    cacheDOM();
    initTelegram();
    setClosingConfirmation(false);

    var savedTheme = safeStorageGet(DO.config.STORAGE_KEYS.theme) || 'emerald';
    initState();
    renderThemePicker();
    applyTheme(savedTheme, false);
    renderHandsModal();
    buildDiceDOM();
    renderRelicShelf();
    updateLiveEvaluation(false);
    renderHUD();
    renderRecords();
    updateStartScreenButtons();
    resizeFxCanvas();
    startFxLoop();
    bindEvents();
  }

  DO.game = {
    state: state,
    applyTheme: applyTheme,
    cycleTheme: cycleTheme,
    rollDice: rollDice,
    toggleHold: toggleHold,
    startRun: startRun,
    resumeSavedRun: resumeSavedRun,
    advanceToNextRound: advanceToNextRound,
    getActiveBoss: getActiveBoss,
    getBossForAnte: getBossForAnte,
    spawnSparksAtElement: spawnSparksAtElement,
    spawnFloatingText: spawnFloatingText
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
