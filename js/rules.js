(function (global) {
  'use strict';

  var DO = (global.DO = global.DO || {});

  var SMALL_STRAIGHTS = [
    [3, 4, 5, 6],
    [2, 3, 4, 5],
    [1, 2, 3, 4]
  ];

  function extractValues(diceInput) {
    var out = [];
    if (!Array.isArray(diceInput)) return out;
    for (var i = 0; i < diceInput.length; i++) {
      var item = diceInput[i];
      var val = item && typeof item === 'object' ? Number(item.value) : Number(item);
      out.push(isNaN(val) ? 1 : Math.max(1, Math.min(6, Math.floor(val))));
    }
    return out;
  }

  function buildResult(handId, handLevels, scoringIndices) {
    var config = DO.config;
    var handDef = config && config.HANDS_BY_ID ? config.HANDS_BY_ID[handId] : null;
    var level = Math.max(1, Math.floor((handLevels && handLevels[handId]) || 1));

    var baseChips = handDef
      ? handDef.baseChips + (level - 1) * handDef.upgradeChips
      : 5;
    var baseMult = handDef
      ? handDef.baseMult + (level - 1) * handDef.upgradeMult
      : 1;
    var name = handDef ? handDef.name : handId;

    var sortedIndices = scoringIndices.slice().sort(function (a, b) {
      return a - b;
    });

    return {
      id: handId,
      name: name,
      level: level,
      baseChips: baseChips,
      baseMult: baseMult,
      scoringIndices: sortedIndices
    };
  }

  function indicesForValue(values, targetVal, limit) {
    var res = [];
    for (var i = 0; i < values.length; i++) {
      if (values[i] === targetVal) {
        res.push(i);
        if (limit && res.length >= limit) break;
      }
    }
    return res;
  }

  /**
   * Определяет старшую из 9 комбинаций на 5 кубиках.
   * @param {Array<number|{value:number}>} diceValues
   * @param {Object<string, number>} [handLevels]
   * @returns {{id:string, name:string, level:number, baseChips:number, baseMult:number, scoringIndices:number[]}}
   */
  function evaluateHand(diceValues, handLevels) {
    var values = extractValues(diceValues);
    if (values.length === 0) {
      return buildResult('HIGH', handLevels, []);
    }

    var counts = [0, 0, 0, 0, 0, 0, 0];
    for (var i = 0; i < values.length; i++) {
      counts[values[i]] += 1;
    }

    var groups = [];
    for (var face = 6; face >= 1; face--) {
      if (counts[face] > 0) {
        groups.push({ face: face, count: counts[face] });
      }
    }
    groups.sort(function (a, b) {
      if (b.count !== a.count) return b.count - a.count;
      return b.face - a.face;
    });

    var allIndices = [];
    for (var k = 0; k < values.length; k++) {
      allIndices.push(k);
    }

    // 1. FIVE (5 одинаковых)
    if (groups[0] && groups[0].count === 5) {
      return buildResult('FIVE', handLevels, allIndices);
    }

    // 2. FOUR (4 одинаковых)
    if (groups[0] && groups[0].count === 4) {
      return buildResult('FOUR', handLevels, indicesForValue(values, groups[0].face, 4));
    }

    // 3. LARGE_STRAIGHT (1-2-3-4-5 или 2-3-4-5-6)
    var hasLowLarge = counts[1] === 1 && counts[2] === 1 && counts[3] === 1 && counts[4] === 1 && counts[5] === 1;
    var hasHighLarge = counts[2] === 1 && counts[3] === 1 && counts[4] === 1 && counts[5] === 1 && counts[6] === 1;
    if (hasLowLarge || hasHighLarge) {
      return buildResult('LARGE_STRAIGHT', handLevels, allIndices);
    }

    // 4. FULL_HOUSE (3 + 2 одинаковых)
    if (groups[0] && groups[0].count === 3 && groups[1] && groups[1].count === 2) {
      return buildResult('FULL_HOUSE', handLevels, allIndices);
    }

    // 5. SMALL_STRAIGHT (4 последовательных; при дубле берётся ровно один кубик нужного номинала)
    for (var s = 0; s < SMALL_STRAIGHTS.length; s++) {
      var seq = SMALL_STRAIGHTS[s];
      if (counts[seq[0]] > 0 && counts[seq[1]] > 0 && counts[seq[2]] > 0 && counts[seq[3]] > 0) {
        var straightIndices = [];
        for (var q = 0; q < seq.length; q++) {
          var firstMatch = values.indexOf(seq[q]);
          if (firstMatch !== -1) {
            straightIndices.push(firstMatch);
          }
        }
        return buildResult('SMALL_STRAIGHT', handLevels, straightIndices);
      }
    }

    // 6. THREE (3 одинаковых)
    if (groups[0] && groups[0].count === 3) {
      return buildResult('THREE', handLevels, indicesForValue(values, groups[0].face, 3));
    }

    // 7. TWO_PAIR (две разные пары)
    if (groups[0] && groups[0].count === 2 && groups[1] && groups[1].count === 2) {
      var pairIndices = indicesForValue(values, groups[0].face, 2).concat(
        indicesForValue(values, groups[1].face, 2)
      );
      return buildResult('TWO_PAIR', handLevels, pairIndices);
    }

    // 8. PAIR (2 одинаковых)
    if (groups[0] && groups[0].count === 2) {
      return buildResult('PAIR', handLevels, indicesForValue(values, groups[0].face, 2));
    }

    // 9. HIGH (1 кубик с максимальным значением)
    var maxIdx = 0;
    for (var m = 1; m < values.length; m++) {
      if (values[m] > values[maxIdx]) {
        maxIdx = m;
      }
    }
    return buildResult('HIGH', handLevels, [maxIdx]);
  }

  function evaluatePreview(diceValues, handLevels) {
    var res = evaluateHand(diceValues, handLevels);
    return {
      handId: res.id,
      name: res.name,
      level: res.level,
      chips: res.baseChips,
      mult: res.baseMult,
      total: res.baseChips * res.baseMult,
      scoringIndices: res.scoringIndices
    };
  }

  function getBossModifier() {
    return null;
  }

  DO.rules = {
    evaluateHand: evaluateHand,
    evaluatePreview: evaluatePreview,
    getBossModifier: getBossModifier
  };
})(window);
