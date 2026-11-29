(function (global) {
  'use strict';

  var DO = (global.DO = global.DO || {});

  /**
   * 9 покерных комбинаций на 5 кубиках (от самой сильной к базовой для отображения и расчёта).
   */
  var HANDS = [
    {
      id: 'FIVE',
      rank: 9,
      name: 'ПЯТЬ В РЯД (Овердрайв)',
      shortDesc: 'Все 5 кубиков одного номинала',
      example: [6, 6, 6, 6, 6],
      baseChips: 150,
      baseMult: 14,
      upgradeChips: 60,
      upgradeMult: 6
    },
    {
      id: 'FOUR',
      rank: 8,
      name: 'Каре (Четвёрка)',
      shortDesc: '4 кубика одинакового номинала',
      example: [5, 5, 5, 5, 2],
      baseChips: 95,
      baseMult: 9,
      upgradeChips: 40,
      upgradeMult: 4
    },
    {
      id: 'LARGE_STRAIGHT',
      rank: 7,
      name: 'Большой стрит',
      shortDesc: '5 последовательных значений подряд',
      example: [2, 3, 4, 5, 6],
      baseChips: 80,
      baseMult: 8,
      upgradeChips: 35,
      upgradeMult: 4
    },
    {
      id: 'FULL_HOUSE',
      rank: 6,
      name: 'Фулл-хаус',
      shortDesc: 'Тройка и пара одновременно',
      example: [6, 6, 6, 4, 4],
      baseChips: 60,
      baseMult: 6,
      upgradeChips: 30,
      upgradeMult: 3
    },
    {
      id: 'SMALL_STRAIGHT',
      rank: 5,
      name: 'Малый стрит',
      shortDesc: '4 последовательных значения подряд',
      example: [1, 2, 3, 4, 6],
      baseChips: 45,
      baseMult: 5,
      upgradeChips: 25,
      upgradeMult: 3
    },
    {
      id: 'THREE',
      rank: 4,
      name: 'Сет (Тройка)',
      shortDesc: '3 кубика одинакового номинала',
      example: [4, 4, 4, 2, 1],
      baseChips: 35,
      baseMult: 4,
      upgradeChips: 20,
      upgradeMult: 2
    },
    {
      id: 'TWO_PAIR',
      rank: 3,
      name: 'Две пары',
      shortDesc: 'Две разные пары кубиков',
      example: [5, 5, 3, 3, 1],
      baseChips: 25,
      baseMult: 3,
      upgradeChips: 15,
      upgradeMult: 2
    },
    {
      id: 'PAIR',
      rank: 2,
      name: 'Пара',
      shortDesc: '2 кубика одного номинала',
      example: [6, 6, 4, 3, 1],
      baseChips: 12,
      baseMult: 2,
      upgradeChips: 10,
      upgradeMult: 1
    },
    {
      id: 'HIGH',
      rank: 1,
      name: 'Старшая грань',
      shortDesc: 'Учитывается старший кубик руки',
      example: [6, 4, 3, 2, 1],
      baseChips: 5,
      baseMult: 1,
      upgradeChips: 5,
      upgradeMult: 1
    }
  ];

  var HANDS_BY_ID = {};
  for (var i = 0; i < HANDS.length; i++) {
    HANDS_BY_ID[HANDS[i].id] = HANDS[i];
  }

  /**
   * Цели раундов по 8 Этапам (Анте): [Малый, Большой, Босс].
   */
  var ANTES = [
    [160, 240, 340],
    [650, 1000, 1450],
    [2800, 4400, 6500],
    [12500, 20000, 30000],
    [55000, 85000, 130000],
    [240000, 380000, 600000],
    [1100000, 1800000, 2800000],
    [5000000, 8000000, 12500000]
  ];

  var ENDLESS_MULTIPLIER = 4.8;

  /**
   * Возвращает целевой счёт для заданного этапа (ante >= 1) и раунда (0..2).
   * Для Этапов > 8 включает Бесконечный режим (Endless) с ростом ×4.8 за этап.
   */
  function getTargetScore(ante, roundIdx) {
    var safeAnte = Math.max(1, Math.floor(ante || 1));
    var safeRound = Math.max(0, Math.min(2, Math.floor(roundIdx || 0)));

    if (safeAnte <= ANTES.length) {
      return ANTES[safeAnte - 1][safeRound];
    }

    var baseStage8 = ANTES[ANTES.length - 1][safeRound];
    var endlessSteps = safeAnte - ANTES.length;
    var raw = baseStage8 * Math.pow(ENDLESS_MULTIPLIER, endlessSteps);
    return Math.round(raw / 100000) * 100000;
  }

  var ECONOMY = {
    maxAntes: 8,
    roundsPerAnte: 3,
    startGold: 4,
    roundRewards: [4, 5, 7],
    handBonusPerLeft: 1,
    interestStep: 5,
    interestMax: 5,
    shopRerollBase: 4,
    shopRerollIncrement: 1,
    maxRelicSlots: 5,
    baseHands: 3,
    baseRerolls: 3,
    diceCount: 5
  };

  var ROUND_NAMES = ['МАЛЫЙ', 'БОЛЬШОЙ', 'БОСС'];

  var MATERIALS = {
    normal: {
      id: 'normal',
      name: 'Слоновая кость',
      desc: 'Классическая грань без модификаторов кузни.',
      cssClass: ''
    },
    gold: {
      id: 'gold',
      name: 'Золотая кость',
      shortName: 'Золото',
      desc: 'При входе в комбинацию приносит +2 монеты прямо во время подсчёта.',
      cssClass: 'mat-gold',
      badge: '✦'
    },
    glass: {
      id: 'glass',
      name: 'Хрустальная кость',
      shortName: 'Стекло',
      desc: 'Даёт ×2 к Множителю при срабатывании, но после руки с шансом 25% разбивается.',
      cssClass: 'mat-glass',
      badge: '◆'
    },
    steel: {
      id: 'steel',
      name: 'Стальная кость',
      shortName: 'Сталь',
      desc: 'Если НЕ вошла в комбинацию, срабатывает в конце и даёт ×1.5 к Множителю.',
      cssClass: 'mat-steel',
      badge: '⛨'
    },
    heavy: {
      id: 'heavy',
      name: 'Тяжёлый обсидиан',
      shortName: 'Тяжёлый',
      desc: 'Чаще выпадают 5 и 6 (по 30%) и добавляет +15 к Фишкам в комбинации.',
      cssClass: 'mat-heavy',
      badge: '▲'
    }
  };

  var THEMES = [
    {
      id: 'emerald',
      name: 'Изумрудное сукно',
      swatch: 'radial-gradient(circle at 35% 35%, #266951, #091913)',
      tgHeaderColor: '#0e261d',
      tgBgColor: '#091913'
    },
    {
      id: 'obsidian',
      name: 'Обсидиан и Золото',
      swatch: 'radial-gradient(circle at 35% 35%, #373746, #0C0C10)',
      tgHeaderColor: '#15151c',
      tgBgColor: '#0c0c10'
    },
    {
      id: 'paper',
      name: 'Японская бумага',
      swatch: 'radial-gradient(circle at 35% 35%, #F8F3E9, #D63A42)',
      tgHeaderColor: '#ebe1d0',
      tgBgColor: '#e2d6c3'
    },
    {
      id: 'velvet',
      name: 'Красный бархат',
      swatch: 'radial-gradient(circle at 35% 35%, #6A1F33, #1A060C)',
      tgHeaderColor: '#2b0b14',
      tgBgColor: '#1a060c'
    }
  ];

  var STORAGE_KEYS = {
    bestScore: 'bestScore',
    bestAnte: 'bestAnte',
    bestHand: 'bestHand',
    theme: 'theme',
    activeRun: 'do_active_run'
  };

  var BOSSES = [
    {
      id: 'short_fuse',
      name: 'Короткий фитиль',
      shortDesc: '2 переброса на Сдачу вместо 3',
      desc: 'Только 2 переброса на Сдачу вместо 3 (бонус от реликвий сохраняется).'
    },
    {
      id: 'curse_six',
      name: 'Проклятие шестёрок',
      shortDesc: '6 не дают фишек и эффектов',
      desc: 'Кубики с гранью 6 не добавляют фишек и не запускают эффекты (но участвуют в комбинациях).'
    },
    {
      id: 'iron_clamp',
      name: 'Железный капкан',
      shortDesc: 'После переброса 1 кубик зажимается',
      desc: 'После каждого Переброса один случайный незамороженный кубик фиксируется до конца Сдачи.'
    },
    {
      id: 'house_tax',
      name: 'Налог крупье',
      shortDesc: 'Сдача списывает 1 монету',
      desc: 'Каждая сыгранная Сдача списывает 1 монету со счёта (если баланс > 0).'
    },
    {
      id: 'high_bar',
      name: 'Высокая планка',
      shortDesc: 'Старшая и Пара дают 0 × 0',
      desc: 'Комбинации Старшая грань и Пара заблокированы (0 × 0). Собирай минимум Две пары или Сет.'
    },
    {
      id: 'dampener',
      name: 'Глушитель',
      shortDesc: 'Базовый мульт снижен на -1',
      desc: 'Базовый множитель любой комбинации снижен на -1 (минимум 1).'
    },
    {
      id: 'silencer',
      name: 'Печать тишины',
      shortDesc: '1 случайная реликвия отключена',
      desc: 'Одна случайная надетая Реликвия на время этого раунда полностью отключена.'
    },
    {
      id: 'overdrive_titan',
      name: 'Титан Овердрайва',
      shortDesc: 'Максимум 2 замка на кубиках',
      desc: 'Одновременно можно заморозить не более 2 кубиков.'
    }
  ];

  var BOSSES_BY_ID = {};
  for (var b = 0; b < BOSSES.length; b++) {
    BOSSES_BY_ID[BOSSES[b].id] = BOSSES[b];
  }

  /**
   * Форматирует числа с пробелами до 99 999 и суффиксами K / M / B для больших значений.
   */
  function formatNum(num) {
    var n = Math.floor(Number(num) || 0);
    var sign = n < 0 ? '-' : '';
    var abs = Math.abs(n);

    if (abs >= 1000000000) {
      return sign + (abs / 1000000000).toFixed(2) + 'B';
    }
    if (abs >= 1000000) {
      return sign + (abs / 1000000).toFixed(2) + 'M';
    }
    if (abs >= 100000) {
      var kVal = Math.min(999.9, Math.floor(abs / 100) / 10);
      return sign + kVal.toFixed(1) + 'K';
    }
    return sign + abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  }

  DO.config = {
    HANDS: HANDS,
    HANDS_BY_ID: HANDS_BY_ID,
    ANTES: ANTES,
    ENDLESS_MULTIPLIER: ENDLESS_MULTIPLIER,
    ECONOMY: ECONOMY,
    ROUND_NAMES: ROUND_NAMES,
    MATERIALS: MATERIALS,
    THEMES: THEMES,
    BOSSES: BOSSES,
    BOSSES_BY_ID: BOSSES_BY_ID,
    STORAGE_KEYS: STORAGE_KEYS,
    getTargetScore: getTargetScore,
    formatNum: formatNum,
    formatNumber: formatNum
  };
})(window);
