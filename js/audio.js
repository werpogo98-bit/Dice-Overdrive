(function (global) {
  'use strict';

  var DO = (global.DO = global.DO || {});

  /**
   * Тактильный ASMR-синтезатор на чистом Web Audio API.
   * Выход masterGain проходит через мягкий lowpass-фильтр 2400 Hz.
   */
  var ctx = null;
  var masterGain = null;
  var masterFilter = null;
  var noiseBuffer = null;
  var muted = false;

  // Мажорная пентатоника (C4..C6) для тёплой маримбы/калимбы
  var PENTATONIC = [
    261.63, 293.66, 329.63, 392.0, 440.0,
    523.25, 587.33, 659.25, 783.99, 880.0, 1046.5
  ];

  function ensureContext() {
    if (ctx) return ctx;

    var AudioCtx = global.AudioContext || global.webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      ctx = new AudioCtx();
      masterGain = ctx.createGain();
      masterGain.gain.value = muted ? 0 : 0.7;

      masterFilter = ctx.createBiquadFilter();
      masterFilter.type = 'lowpass';
      masterFilter.frequency.value = 2400;
      masterFilter.Q.value = 0.7;

      masterGain.connect(masterFilter);
      masterFilter.connect(ctx.destination);

      buildNoiseBuffer();
    } catch (e) {
      ctx = null;
      masterGain = null;
      masterFilter = null;
    }

    return ctx;
  }

  function buildNoiseBuffer() {
    if (!ctx || noiseBuffer) return;
    var length = Math.floor(ctx.sampleRate * 0.25);
    var buf = ctx.createBuffer(1, length, ctx.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    noiseBuffer = buf;
  }

  function resume() {
    var audioCtx = ensureContext();
    if (!audioCtx) return;

    if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
      try {
        audioCtx.resume();
      } catch (e) {
        // Игнорируем ограничения автовоспроизведения до следующего жеста
      }
    }
  }

  function canPlay() {
    if (muted) return false;
    var audioCtx = ensureContext();
    if (!audioCtx) return false;
    if (audioCtx.state === 'suspended') {
      resume();
    }
    return Boolean(masterGain);
  }

  function isMuted() {
    return muted;
  }

  function setMuted(nextMuted) {
    muted = Boolean(nextMuted);
    if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.7, ctx.currentTime, 0.015);
    }
    return muted;
  }

  function toggleMute() {
    resume();
    return setMuted(!muted);
  }

  function playTone(opts) {
    if (!canPlay()) return;

    var start = opts.startTime || ctx.currentTime;
    var attack = opts.attack || 0.004;
    var decay = opts.decay || 0.12;
    var freq = opts.freq || 440;
    var endFreq = opts.endFreq || freq;
    var peak = opts.gain || 0.12;
    var type = opts.type || 'sine';

    var osc = ctx.createOscillator();
    var gainNode = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + attack + decay);
    }

    gainNode.gain.setValueAtTime(0.0001, start);
    gainNode.gain.linearRampToValueAtTime(peak, start + attack);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, start + attack + decay);

    osc.connect(gainNode);
    gainNode.connect(masterGain);

    osc.start(start);
    osc.stop(start + attack + decay + 0.02);
  }

  function playFilteredNoise(startTime, duration, centerFreq, qVal, peakGain) {
    if (!canPlay() || !noiseBuffer) return;

    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer;

    var filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(centerFreq, startTime);
    filter.Q.setValueAtTime(qVal, startTime);

    var gainNode = ctx.createGain();
    gainNode.gain.setValueAtTime(0.0001, startTime);
    gainNode.gain.linearRampToValueAtTime(peakGain, startTime + 0.003);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(gainNode);
    gainNode.connect(masterGain);

    src.start(startTime);
    src.stop(startTime + duration + 0.01);
  }

  /**
   * Мягкий деревянный перестук 2–4 костей о сукно.
   */
  function diceRoll(count) {
    if (!canPlay()) return;

    var hits = Math.max(2, Math.min(4, count || 3));
    var t = ctx.currentTime + 0.008;

    for (var i = 0; i < hits; i++) {
      var pitch = 230 + Math.random() * 110;
      var amp = 0.085 - i * 0.012;

      playTone({
        startTime: t,
        type: 'triangle',
        freq: pitch,
        endFreq: pitch * 0.45,
        attack: 0.002,
        decay: 0.032,
        gain: Math.max(0.03, amp)
      });

      playFilteredNoise(t, 0.028, 950 + Math.random() * 350, 1.8, 0.045);

      t += 0.038 + Math.random() * 0.022;
    }
  }

  /**
   * Короткий тактильный клик заморозки кубика.
   */
  function dieLock(isLocked) {
    if (!canPlay()) return;

    var now = ctx.currentTime;
    playTone({
      startTime: now,
      type: 'triangle',
      freq: isLocked ? 520 : 410,
      endFreq: isLocked ? 690 : 280,
      attack: 0.003,
      decay: 0.048,
      gain: 0.095
    });
  }

  /**
   * Тёплая маримба/калимба вверх по мажорной пентатонике.
   */
  function tallyStep(stepIndex) {
    if (!canPlay()) return;

    var idx = Math.max(0, Math.min(PENTATONIC.length - 1, Math.floor(stepIndex || 0)));
    var freq = PENTATONIC[idx];
    var now = ctx.currentTime;

    playTone({
      startTime: now,
      type: 'sine',
      freq: freq,
      attack: 0.004,
      decay: 0.15,
      gain: 0.15
    });

    // Лёгкий деревянный обертон маримбы
    playTone({
      startTime: now,
      type: 'sine',
      freq: freq * 2,
      attack: 0.004,
      decay: 0.065,
      gain: 0.032
    });
  }

  /**
   * Сочный глубокий удар при финальном умножении Фишки × Мульт.
   */
  function scoreSlam(isBig) {
    if (!canPlay()) return;

    var now = ctx.currentTime;
    playTone({
      startTime: now,
      type: 'sine',
      freq: 110,
      endFreq: 42,
      attack: 0.004,
      decay: 0.24,
      gain: 0.24
    });

    playTone({
      startTime: now,
      type: 'triangle',
      freq: 165,
      endFreq: 68,
      attack: 0.003,
      decay: 0.085,
      gain: 0.09
    });

    if (isBig) {
      var chord = [261.63, 329.63, 392.0, 587.33];
      for (var i = 0; i < chord.length; i++) {
        playTone({
          startTime: now + i * 0.016,
          type: 'sine',
          freq: chord[i],
          attack: 0.012,
          decay: 0.38,
          gain: 0.065
        });
      }
    }
  }

  /**
   * Короткий победный перезвон из 3 нот.
   */
  function roundWin() {
    if (!canPlay()) return;

    var now = ctx.currentTime;
    var notes = [523.25, 659.25, 783.99];
    for (var i = 0; i < notes.length; i++) {
      var t = now + i * 0.09;
      playTone({
        startTime: t,
        type: 'sine',
        freq: notes[i],
        attack: 0.005,
        decay: 0.22,
        gain: 0.13
      });
      playTone({
        startTime: t,
        type: 'sine',
        freq: notes[i] * 2,
        attack: 0.005,
        decay: 0.12,
        gain: 0.03
      });
    }
  }

  /**
   * Мягкий глухой нисходящий тон при поражении.
   */
  function roundFail() {
    if (!canPlay()) return;

    var now = ctx.currentTime;
    var notes = [246.94, 196.0, 146.83];
    for (var i = 0; i < notes.length; i++) {
      playTone({
        startTime: now + i * 0.12,
        type: 'triangle',
        freq: notes[i],
        endFreq: notes[i] * 0.88,
        attack: 0.008,
        decay: 0.19,
        gain: 0.1
      });
    }
  }

  /**
   * Тихий аккуратный клик для кнопок интерфейса.
   */
  function uiClick() {
    if (!canPlay()) return;

    playTone({
      startTime: ctx.currentTime,
      type: 'sine',
      freq: 360,
      endFreq: 230,
      attack: 0.002,
      decay: 0.025,
      gain: 0.055
    });
  }

  /**
   * Приятный звон покупки в магазине.
   */
  function shopBuy() {
    if (!canPlay()) return;

    var now = ctx.currentTime;
    playTone({
      startTime: now,
      type: 'sine',
      freq: 660,
      attack: 0.003,
      decay: 0.11,
      gain: 0.12
    });
    playTone({
      startTime: now + 0.065,
      type: 'sine',
      freq: 987.77,
      attack: 0.003,
      decay: 0.18,
      gain: 0.11
    });
  }

  /**
   * Хрупкий звон расколовшегося стеклянного кубика.
   */
  function glassBreak() {
    if (!canPlay()) return;

    var now = ctx.currentTime;
    var shards = [1650, 1280, 920];
    for (var i = 0; i < shards.length; i++) {
      playTone({
        startTime: now + i * 0.025,
        type: 'triangle',
        freq: shards[i],
        endFreq: shards[i] * 0.55,
        attack: 0.002,
        decay: 0.09,
        gain: 0.08
      });
    }
    playFilteredNoise(now, 0.14, 1850, 2.2, 0.08);
  }

  DO.audio = {
    resume: resume,
    isMuted: isMuted,
    setMuted: setMuted,
    toggleMute: toggleMute,
    diceRoll: diceRoll,
    dieLock: dieLock,
    tallyStep: tallyStep,
    scoreSlam: scoreSlam,
    roundWin: roundWin,
    roundFail: roundFail,
    uiClick: uiClick,
    shopBuy: shopBuy,
    glassBreak: glassBreak,
    // Совместимые псевдонимы для вызовов из каркаса
    init: resume,
    playClick: uiClick,
    playHold: function (isLocked) {
      dieLock(Boolean(isLocked));
    },
    playRoll: function (count) {
      diceRoll(count || 3);
    },
    playScore: scoreSlam,
    playWin: roundWin
  };
})(window);
