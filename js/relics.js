(function (global) {
  'use strict';

  var DO = (global.DO = global.DO || {});

  function roundMult(val) {
    return Math.round(val * 100) / 100;
  }

  function formatMultBadge(val) {
    var r = Math.round(val * 10) / 10;
    return '×' + (r % 1 === 0 ? String(r) : r.toFixed(1));
  }

  function countSteelOrGold(dice) {
    if (!Array.isArray(dice)) return 0;
    var count = 0;
    for (var i = 0; i < dice.length; i++) {
      if (dice[i].material === 'steel' || dice[i].material === 'gold') {
        count += 1;
      }
    }
    return count;
  }

  /**
   * Каталог из 24 синергийных Реликвий (common, uncommon, rare).
   */
  var CATALOG = [
    // 1. Шулерская метка
    {
      id: 'trickster_mark',
      name: 'Шулерская метка',
      icon: '🎯',
      rarity: 'common',
      cost: 4,
      badge: '+30',
      desc: function () {
        return '+30 Фишек к каждой сыгранной руке.';
      },
      onAfterDice: function (ctx) {
        ctx.chips += 30;
        return { label: '+30', fxType: 'chips' };
      }
    },
    // 2. Алая печать
    {
      id: 'crimson_seal',
      name: 'Алая печать',
      icon: '♦️',
      rarity: 'common',
      cost: 4,
      badge: '+4',
      desc: function () {
        return '+4 Мульта к каждой сыгранной руке.';
      },
      onAfterDice: function (ctx) {
        ctx.mult = roundMult(ctx.mult + 4);
        return { label: '+4', fxType: 'mult' };
      }
    },
    // 3. Нечётный кураж
    {
      id: 'odd_courage',
      name: 'Нечётный кураж',
      icon: '⚡',
      rarity: 'common',
      cost: 5,
      badge: '135',
      desc: function () {
        return 'Каждый сыгравший нечётный кубик (1, 3, 5) даёт +3 Мульта.';
      },
      onDieScored: function (die, idx, ctx) {
        if (die.value % 2 === 1) {
          ctx.mult = roundMult(ctx.mult + 3);
          return { label: '+3', fxType: 'mult' };
        }
        return null;
      }
    },
    // 4. Чётная точность
    {
      id: 'even_precision',
      name: 'Чётная точность',
      icon: '🔷',
      rarity: 'common',
      cost: 5,
      badge: '246',
      desc: function () {
        return 'Каждый сыгравший чётный кубик (2, 4, 6) даёт +14 Фишек.';
      },
      onDieScored: function (die, idx, ctx) {
        if (die.value % 2 === 0) {
          ctx.chips += 14;
          return { label: '+14', fxType: 'chips' };
        }
        return null;
      }
    },
    // 5. Охотник за шестёрками
    {
      id: 'six_hunter',
      name: 'Охотник за 6',
      icon: '👑',
      rarity: 'common',
      cost: 5,
      badge: '6→+5',
      desc: function () {
        return 'Каждая сыгравшая шестёрка (6) даёт +5 Мульта.';
      },
      onDieScored: function (die, idx, ctx) {
        if (die.value === 6) {
          ctx.mult = roundMult(ctx.mult + 5);
          return { label: '+5', fxType: 'mult' };
        }
        return null;
      }
    },
    // 6. Туз в рукаве
    {
      id: 'ace_sleeve',
      name: 'Туз в рукаве',
      icon: '🃏',
      rarity: 'common',
      cost: 5,
      badge: '1→+35',
      desc: function () {
        return 'Каждая сыгравшая единица (1) даёт +35 Фишек и +2 Мульта.';
      },
      onDieScored: function (die, idx, ctx) {
        if (die.value === 1) {
          ctx.chips += 35;
          ctx.mult = roundMult(ctx.mult + 2);
          return { label: '+35 · +2', fxType: 'mult' };
        }
        return null;
      }
    },
    // 7. Любитель пар
    {
      id: 'pair_lover',
      name: 'Любитель пар',
      icon: '👯',
      rarity: 'common',
      cost: 4,
      badge: '+8',
      desc: function () {
        return '+8 Мульта, если рука — Пара, Две пары или Фулл-хаус.';
      },
      onAfterDice: function (ctx) {
        var id = ctx.evalRes && ctx.evalRes.id;
        if (id === 'PAIR' || id === 'TWO_PAIR' || id === 'FULL_HOUSE') {
          ctx.mult = roundMult(ctx.mult + 8);
          return { label: '+8', fxType: 'mult' };
        }
        return null;
      }
    },
    // 8. Тройная тяга
    {
      id: 'triple_thrust',
      name: 'Тройная тяга',
      icon: '🔱',
      rarity: 'common',
      cost: 5,
      badge: '+12',
      desc: function () {
        return '+12 Мульта, если рука — Сет, Фулл-хаус, Каре или Пять в ряд.';
      },
      onAfterDice: function (ctx) {
        var id = ctx.evalRes && ctx.evalRes.id;
        if (id === 'THREE' || id === 'FULL_HOUSE' || id === 'FOUR' || id === 'FIVE') {
          ctx.mult = roundMult(ctx.mult + 12);
          return { label: '+12', fxType: 'mult' };
        }
        return null;
      }
    },
    // 9. Бегун по стритам
    {
      id: 'straight_runner',
      name: 'Бегун по стритам',
      icon: '🏃',
      rarity: 'common',
      cost: 5,
      badge: '+15',
      desc: function () {
        return '+15 Мульта и +40 Фишек, если рука — Малый или Большой стрит.';
      },
      onAfterDice: function (ctx) {
        var id = ctx.evalRes && ctx.evalRes.id;
        if (id === 'SMALL_STRAIGHT' || id === 'LARGE_STRAIGHT') {
          ctx.chips += 40;
          ctx.mult = roundMult(ctx.mult + 15);
          return { label: '+40 · +15', fxType: 'mult' };
        }
        return null;
      }
    },
    // 10. Золотой карман
    {
      id: 'gold_pocket',
      name: 'Золотой карман',
      icon: '🪙',
      rarity: 'common',
      cost: 5,
      badge: '💰→Ф',
      getBadge: function (inst, state) {
        return '+' + ((state && state.gold) || 0);
      },
      desc: function (inst, state) {
        var gold = (state && state.gold) || 0;
        return '+1 Фишка за каждую 1 💰 на счёте (сейчас +' + gold + ' Фишек).';
      },
      onAfterDice: function (ctx) {
        var gold = Math.max(0, Math.floor((ctx.state && ctx.state.gold) || 0));
        if (gold > 0) {
          ctx.chips += gold;
          return { label: '+' + gold, fxType: 'chips' };
        }
        return null;
      }
    },
    // 11. Лишний бросок
    {
      id: 'extra_roll',
      name: 'Лишний бросок',
      icon: '🎲',
      rarity: 'common',
      cost: 5,
      badge: '+1🎲',
      desc: function () {
        return '+1 Переброс в начале каждого раунда.';
      },
      onRoundStart: function (state) {
        state.rerollsLeft += 1;
      }
    },
    // 12. Запасная сдача
    {
      id: 'spare_hand',
      name: 'Запасная сдача',
      icon: '🎴',
      rarity: 'uncommon',
      cost: 7,
      badge: '+1⚡',
      desc: function () {
        return '+1 Сдача в начале каждого раунда.';
      },
      onRoundStart: function (state) {
        state.handsLeft += 1;
      }
    },
    // 13. Разгон мотора
    {
      id: 'engine_boost',
      name: 'Разгон мотора',
      icon: '🔥',
      rarity: 'uncommon',
      cost: 7,
      badge: '+0',
      getBadge: function (inst) {
        return '+' + ((inst.stacks || 0) * 2);
      },
      desc: function (inst) {
        var bonus = (inst.stacks || 0) * 2;
        return 'Получает навсегда +2 Мульта за каждую сыгранную руку в забеге (сейчас +' + bonus + ' Мульта).';
      },
      onAfterDice: function (ctx, inst) {
        inst.stacks = (inst.stacks || 0) + 1;
        var bonus = inst.stacks * 2;
        ctx.mult = roundMult(ctx.mult + bonus);
        return { label: '+' + bonus, fxType: 'mult' };
      }
    },
    // 14. Азартный реролл
    {
      id: 'gambler_reroll',
      name: 'Азартный реролл',
      icon: '🎰',
      rarity: 'uncommon',
      cost: 7,
      badge: '+0',
      getBadge: function (inst) {
        return '+' + ((inst.stacks || 0) * 2);
      },
      desc: function (inst) {
        var bonus = (inst.stacks || 0) * 2;
        return 'Получает навсегда +2 Мульта за каждый Переброс в забеге (сейчас +' + bonus + ' Мульта).';
      },
      onReroll: function (state, inst) {
        inst.stacks = (inst.stacks || 0) + 1;
      },
      onAfterDice: function (ctx, inst) {
        var bonus = (inst.stacks || 0) * 2;
        if (bonus > 0) {
          ctx.mult = roundMult(ctx.mult + bonus);
          return { label: '+' + bonus, fxType: 'mult' };
        }
        return null;
      }
    },
    // 15. Копилка жадности
    {
      id: 'greed_piggy',
      name: 'Копилка жадности',
      icon: '🐷',
      rarity: 'uncommon',
      cost: 7,
      badge: '+3💰',
      desc: function () {
        return '+3 💰 в конце каждого раунда, если осталась хотя бы 1 Сдача (0 при 0 сдач).';
      },
      onRoundEnd: function (state) {
        return state.handsLeft > 0 ? 3 : 0;
      }
    },
    // 16. Стальной магнит
    {
      id: 'steel_magnet',
      name: 'Стальной магнит',
      icon: '🧲',
      rarity: 'uncommon',
      cost: 7,
      badge: '⚒️+12',
      getBadge: function (inst, state) {
        var cnt = state ? countSteelOrGold(state.dice) : 0;
        return cnt > 0 ? '+' + (cnt * 12) : '⚒️';
      },
      desc: function (inst, state) {
        var cnt = state ? countSteelOrGold(state.dice) : 0;
        return (
          '+12 Мульта и +40 Фишек за каждый Стальной или Золотой кубик в твоём наборе (сейчас: ' +
          cnt +
          ' шт. = +' +
          cnt * 40 +
          ' Ф, +' +
          cnt * 12 +
          ' М).'
        );
      },
      onAfterDice: function (ctx) {
        var cnt = countSteelOrGold(ctx.dice);
        if (cnt > 0) {
          var chips = cnt * 40;
          var mult = cnt * 12;
          ctx.chips += chips;
          ctx.mult = roundMult(ctx.mult + mult);
          return { label: '+' + chips + ' · +' + mult, fxType: 'mult' };
        }
        return null;
      }
    },
    // 17. Эхо первой грани
    {
      id: 'first_echo',
      name: 'Эхо первой грани',
      icon: '🪞',
      rarity: 'uncommon',
      cost: 8,
      badge: '↻1',
      desc: function () {
        return 'ПОВТОР: первый сыгравший кубик в руке срабатывает второй раз!';
      },
      getExtraTriggers: function (die, idx, orderInScoring) {
        return orderInScoring === 0 ? 1 : 0;
      }
    },
    // 18. Двойной каскад
    {
      id: 'double_cascade',
      name: 'Двойной каскад',
      icon: '🌊',
      rarity: 'rare',
      cost: 10,
      badge: '↻5·6',
      desc: function () {
        return 'ПОВТОР: все сыгравшие 5 и 6 срабатывают дважды!';
      },
      getExtraTriggers: function (die) {
        return die.value === 5 || die.value === 6 ? 1 : 0;
      }
    },
    // 19. Последний шанс
    {
      id: 'last_chance',
      name: 'Последний шанс',
      icon: '⏳',
      rarity: 'uncommon',
      cost: 8,
      badge: '×2.5',
      desc: function () {
        return '×2.5 Мульт, если это последняя оставшаяся Сдача в раунде.';
      },
      onAfterDice: function (ctx) {
        if (ctx.wasLastHand) {
          ctx.mult = roundMult(ctx.mult * 2.5);
          return { label: '×2.5', fxType: 'xmult' };
        }
        return null;
      }
    },
    // 20. Дубль-множитель
    {
      id: 'pair_multiplier',
      name: 'Дубль-множитель',
      icon: '♊',
      rarity: 'rare',
      cost: 10,
      badge: '×2',
      desc: function () {
        return '×2 Мульт, если рука — Пара, Две пары, Сет или Фулл-хаус.';
      },
      onAfterDice: function (ctx) {
        var id = ctx.evalRes && ctx.evalRes.id;
        if (id === 'PAIR' || id === 'TWO_PAIR' || id === 'THREE' || id === 'FULL_HOUSE') {
          ctx.mult = roundMult(ctx.mult * 2);
          return { label: '×2', fxType: 'xmult' };
        }
        return null;
      }
    },
    // 21. Снайпер стритов
    {
      id: 'straight_sniper',
      name: 'Снайпер стритов',
      icon: '🏹',
      rarity: 'rare',
      cost: 10,
      badge: '×3',
      desc: function () {
        return '×3 Мульт, если рука — Малый или Большой стрит.';
      },
      onAfterDice: function (ctx) {
        var id = ctx.evalRes && ctx.evalRes.id;
        if (id === 'SMALL_STRAIGHT' || id === 'LARGE_STRAIGHT') {
          ctx.mult = roundMult(ctx.mult * 3);
          return { label: '×3', fxType: 'xmult' };
        }
        return null;
      }
    },
    // 22. Алмазная грань
    {
      id: 'diamond_face',
      name: 'Алмазная грань',
      icon: '💎',
      rarity: 'rare',
      cost: 11,
      badge: '6→×1.5',
      desc: function () {
        return '×1.5 Мульт за каждую сыгравшую шестёрку (6) в комбинации!';
      },
      onDieScored: function (die, idx, ctx) {
        if (die.value === 6) {
          ctx.mult = roundMult(ctx.mult * 1.5);
          return { label: '×1.5', fxType: 'xmult' };
        }
        return null;
      }
    },
    // 23. Стеклянный трон
    {
      id: 'glass_throne',
      name: 'Стеклянный трон',
      icon: '❄️',
      rarity: 'rare',
      cost: 11,
      badge: '×1.2',
      getBadge: function (inst) {
        return formatMultBadge(inst.mult || 1.2);
      },
      desc: function (inst) {
        var m = Number(inst.mult || 1.2);
        return 'Получает +0.4 к ×Мульт каждый раз, когда разбивается Стеклянный кубик (сейчас ×' + m.toFixed(1) + ').';
      },
      onGlassBreak: function (inst) {
        inst.mult = Math.round((Number(inst.mult || 1.2) + 0.4) * 10) / 10;
        return inst.mult;
      },
      onAfterDice: function (ctx, inst) {
        var m = Number(inst.mult || 1.2);
        ctx.mult = roundMult(ctx.mult * m);
        return { label: formatMultBadge(m), fxType: 'xmult' };
      }
    },
    // 24. Банковский овердрайв
    {
      id: 'bank_overdrive',
      name: 'Банковский овердрайв',
      icon: '🏦',
      rarity: 'rare',
      cost: 12,
      badge: '×1.0',
      getBadge: function (inst, state) {
        var g = (state && state.gold) || 0;
        return formatMultBadge(1 + Math.floor(g / 5) * 0.1);
      },
      desc: function (inst, state) {
        var g = (state && state.gold) || 0;
        var m = 1 + Math.floor(g / 5) * 0.1;
        return '×0.1 Мульт за каждые 5 💰 на руках (старт ×1.0; сейчас ×' + m.toFixed(1) + ').';
      },
      onAfterDice: function (ctx) {
        var g = Math.max(0, Math.floor((ctx.state && ctx.state.gold) || 0));
        var m = Math.round((1 + Math.floor(g / 5) * 0.1) * 10) / 10;
        if (m > 1) {
          ctx.mult = roundMult(ctx.mult * m);
          return { label: formatMultBadge(m), fxType: 'xmult' };
        }
        return null;
      }
    }
  ];

  var BY_ID = {};
  for (var i = 0; i < CATALOG.length; i++) {
    BY_ID[CATALOG[i].id] = CATALOG[i];
  }

  var RARITY_LABELS = {
    common: 'Обычная',
    uncommon: 'Необычная',
    rare: 'Редкая'
  };

  function getById(id) {
    return BY_ID[id] || null;
  }

  function createInstance(id) {
    var def = getById(id);
    if (!def) return null;

    return {
      id: def.id,
      name: def.name,
      icon: def.icon,
      rarity: def.rarity,
      cost: def.cost,
      badge: def.badge,
      stacks: 0,
      mult: def.id === 'glass_throne' ? 1.2 : 1
    };
  }

  function getBadgeText(inst, state) {
    var def = inst ? getById(inst.id) : null;
    if (!def) return inst ? inst.badge || '★' : '★';
    if (typeof def.getBadge === 'function') {
      return def.getBadge(inst, state);
    }
    return def.badge;
  }

  function getDescription(inst, state) {
    var def = inst ? getById(inst.id) : null;
    if (!def) return '';
    return typeof def.desc === 'function' ? def.desc(inst, state) : String(def.desc || '');
  }

  function getSellValue(inst) {
    if (!inst) return 2;
    return Math.max(2, Math.floor((inst.cost || 4) / 2));
  }

  function pickWeightedRarity() {
    var r = Math.random();
    if (r < 0.6) return 'common';
    if (r < 0.9) return 'uncommon';
    return 'rare';
  }

  /**
   * Подбирает count уникальных реликвий для магазина с весами 60% common / 30% uncommon / 10% rare.
   */
  function rollShopRelics(ownedIds, count) {
    var targetCount = Math.max(1, count || 3);
    var excluded = {};
    if (Array.isArray(ownedIds)) {
      for (var i = 0; i < ownedIds.length; i++) {
        excluded[ownedIds[i]] = true;
      }
    }

    var picked = [];
    for (var k = 0; k < targetCount; k++) {
      var targetRarity = pickWeightedRarity();
      var pool = [];
      var fallbackPool = [];

      for (var c = 0; c < CATALOG.length; c++) {
        var item = CATALOG[c];
        if (excluded[item.id]) continue;
        fallbackPool.push(item);
        if (item.rarity === targetRarity) {
          pool.push(item);
        }
      }

      var source = pool.length > 0 ? pool : fallbackPool;
      if (source.length === 0) break;

      var chosen = source[Math.floor(Math.random() * source.length)];
      excluded[chosen.id] = true;
      picked.push(createInstance(chosen.id));
    }

    return picked;
  }

  DO.relics = {
    CATALOG: CATALOG,
    RARITY_LABELS: RARITY_LABELS,
    getById: getById,
    createInstance: createInstance,
    getBadgeText: getBadgeText,
    getDescription: getDescription,
    getSellValue: getSellValue,
    rollShopRelics: rollShopRelics
  };
})(window);
