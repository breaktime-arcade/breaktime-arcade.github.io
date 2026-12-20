/* =========================================================================
   쿵짝 떡방아 · 게임 로직
   - 박자에 맞춰 화면 탭 / Space / Enter → 절구를 쿵!
   - 떡(1탭) · 황금 쌍떡(연타 2탭) · 뜨거운 돌(피하기)
   - 판정 PERFECT ±65ms / GOOD ±140ms / MISS, 15콤보 피버 타임(점수 2배)
   - Web Audio로 비트(킥·스네어·장구·베이스·멜로디)를 실시간 합성
   ========================================================================= */
(function () {
  'use strict';

  var POST_URL = 'https://smile-willow.tistory.com/entry/tteok-beat';
  var BEST_KEY = 'tb_best_v1';
  var SOUND_KEY = 'tb_sound_v1';

  var SONG_SEC = 60;
  var INTRO_BEATS = 8;      // 2마디 준비
  var OUTRO_BEATS = 4;      // 마지막 1마디 여운
  var WIN_PERFECT = 0.065;  // ±65ms
  var WIN_GOOD = 0.140;     // ±140ms
  var FEVER_COMBO = 15;
  var APPROACH_BEATS = 1.35;
  var RING_MAX = 2.1;

  /* ── 난이도별 마디 틀 (8칸 = 8분음표: n 일반 · g 황금 쌍떡(다음 칸 차지) · s 뜨거운 돌 · . 쉼) ── */
  var DIFFS = {
    easy: {
      id: 'easy', name: '느긋한 장터', emoji: '🌙', bpm: 96, seed: 9617,
      warmup: [
        ['n', '.', 'n', '.', 'n', '.', '.', '.'],
        ['n', '.', 'n', '.', 'n', '.', 'n', '.']
      ],
      bars: [
        ['n', '.', 'n', '.', 'n', '.', 'n', '.'],
        ['n', '.', 'n', '.', 'n', '.', '.', '.'],
        ['n', '.', '.', '.', 'n', '.', '.', '.'],
        ['n', '.', 'g', '.', '.', '.', 'n', '.'],
        ['n', '.', 'n', '.', 's', '.', 'n', '.'],
        ['n', '.', '.', '.', 'g', '.', '.', '.'],
        ['n', '.', '.', '.', 'n', '.', 'g', '.'],
        ['n', '.', 'n', '.', '.', '.', 'n', '.']
      ]
    },
    normal: {
      id: 'normal', name: '신나는 5일장', emoji: '🎪', bpm: 120, seed: 12042,
      warmup: [
        ['n', '.', 'n', '.', 'n', '.', '.', '.'],
        ['n', '.', 'n', '.', 'n', '.', 'n', '.']
      ],
      bars: [
        ['n', '.', 'n', '.', 'n', '.', 'n', '.'],
        ['n', '.', 'n', '.', 'n', 'n', '.', 'n'],
        ['n', '.', '.', 'n', '.', 'n', 'n', '.'],
        ['n', '.', 'g', '.', '.', '.', 'n', '.'],
        ['n', '.', 'n', '.', 's', '.', 'n', '.'],
        ['n', '.', '.', '.', 's', '.', 'n', 'n'],
        ['n', 'n', '.', 'n', '.', '.', 'g', '.'],
        ['n', '.', '.', '.', 'g', '.', 'n', '.'],
        ['n', '.', 'n', 'n', '.', '.', 'n', '.'],
        ['n', '.', '.', 'n', 'n', '.', 'n', '.'],
        ['n', '.', 'n', '.', 'n', '.', '.', '.']
      ]
    },
    hard: {
      id: 'hard', name: '불타는 축제', emoji: '🔥', bpm: 144, seed: 14408,
      warmup: [
        ['n', '.', 'n', '.', 'n', '.', 'n', '.'],
        ['n', '.', 'n', 'n', '.', 'n', '.', 'n']
      ],
      bars: [
        ['n', 'n', '.', 'n', 'n', '.', 'n', 'n'],
        ['n', '.', 'n', 'n', '.', 'n', '.', 'n'],
        ['n', 'n', '.', 'n', '.', 'n', 'n', '.'],
        ['n', '.', 'n', '.', 'n', 'n', '.', '.'],
        ['n', 'n', 'n', '.', 's', '.', 'n', '.'],
        ['n', '.', 'g', '.', 'n', '.', 'g', '.'],
        ['.', 'n', 'n', '.', 'n', '.', 'g', '.'],
        ['n', 'n', '.', 'n', '.', '.', 'n', '.'],
        ['n', '.', '.', 'n', 'n', '.', 'n', 'n'],
        ['n', '.', 'n', '.', 's', '.', 'n', 'n'],
        ['n', '.', 'n', '.', 's', '.', 'n', '.'],
        ['n', '.', 'n', 'n', '.', 'n', 'n', '.']
      ]
    }
  };

  var $ = function (id) { return document.getElementById(id); };
  var app = $('app');
  var startScreen = $('screenStart'), playScreen = $('screenPlay'), resultScreen = $('screenResult');
  var pauseOverlay = $('pauseOverlay');
  var hitArea = $('hitArea'), ringLayer = $('ringLayer'), stage = $('stage');
  var tteokIcon = $('tteokIcon'), mortar = $('mortar'), pestle = $('pestle');
  var judge = $('judge'), comboEl = $('combo'), comboNum = $('comboNum');
  var introCount = $('introCount'), feverBanner = $('feverBanner');
  var beatPipsEl = $('beatPips');
  var hudScore = $('hudScore'), hudProg = $('hudProg'), hudDiff = $('hudDiff');
  var btnSound = $('btnSound'), btnPause = $('btnPause');
  var btnResume = $('btnResume'), btnQuit = $('btnQuit');
  var btnCopy = $('btnCopy'), btnRetry = $('btnRetry'), btnHome = $('btnHome');
  var startBestEl = $('startBest');
  var resGrade = $('resGrade'), resKicker = $('resKicker'), resTitle = $('resTitle'), resScore = $('resScore');
  var resNew = $('resNew'), resAcc = $('resAcc'), resCombo = $('resCombo'), resPerfect = $('resPerfect');
  var resGood = $('resGood'), resMiss = $('resMiss'), resStones = $('resStones');
  var resShare = $('resShare'), resBest = $('resBest');
  var toastEl = $('toast');

  /* ── 화면 크기에 맞춘 글자 크기 ────────────────────────── */
  function fit() {
    var w = window.innerWidth || 360, h = window.innerHeight || 203;
    var f = Math.max(7.5, Math.min(20, Math.min(h / 27, w / 30)));
    document.documentElement.style.fontSize = f.toFixed(2) + 'px';
    resizeFx();
  }

  /* ── 파티클(fxCanvas) ─────────────────────────────────── */
  var fx = { cv: null, cx: null, dpr: 1, w: 0, h: 0, parts: [], lastT: 0 };

  function resizeFx() {
    fx.w = window.innerWidth || 360;
    fx.h = window.innerHeight || 203;
    fx.dpr = Math.min(2, window.devicePixelRatio || 1);
    if (!fx.cv) return;
    fx.cv.width = Math.max(1, Math.round(fx.w * fx.dpr));
    fx.cv.height = Math.max(1, Math.round(fx.h * fx.dpr));
  }

  function burst(x, y, n, opt) {
    opt = opt || {};
    for (var i = 0; i < n; i++) {
      var a = opt.dir != null ? opt.dir + (Math.random() - .5) * (opt.spread || Math.PI * 2) : Math.random() * Math.PI * 2;
      var sp = (opt.speed || 180) * (0.35 + Math.random() * 0.85);
      fx.parts.push({
        x: x, y: y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - (opt.up || 0),
        g: opt.g != null ? opt.g : 520,
        life: 0, max: (opt.life || .6) * (0.7 + Math.random() * .6),
        size: (opt.size || 5) * (0.6 + Math.random() * .8),
        color: opt.colors ? opt.colors[Math.floor(Math.random() * opt.colors.length)] : '#fff3c4',
        rot: Math.random() * Math.PI, vr: (Math.random() - .5) * 12,
        shape: opt.shape || 'circle'
      });
    }
    if (fx.parts.length > 600) fx.parts.splice(0, fx.parts.length - 600);
  }

  function confetti(n) {
    var cols = ['#ffd23f', '#ff5fa2', '#6ee7ff', '#7dffb0', '#ff9f43', '#ffffff'];
    for (var i = 0; i < n; i++) {
      fx.parts.push({
        x: Math.random() * fx.w,
        y: -10,
        vx: (Math.random() - .5) * 90,
        vy: 90 + Math.random() * 150,
        g: 110,
        life: 0, max: 1.7 + Math.random() * 0.8,
        size: 4 + Math.random() * 5,
        color: cols[Math.floor(Math.random() * cols.length)],
        rot: Math.random() * Math.PI, vr: (Math.random() - .5) * 10,
        shape: 'rect'
      });
    }
    if (fx.parts.length > 600) fx.parts.splice(0, fx.parts.length - 600);
  }

  function drawFx(ts) {
    if (!fx.cx) return;
    var now = ts || performance.now();
    var dt = fx.lastT ? Math.min(0.05, (now - fx.lastT) / 1000) : 0.016;
    fx.lastT = now;
    var c = fx.cx;
    c.setTransform(fx.dpr, 0, 0, fx.dpr, 0, 0);
    c.clearRect(0, 0, fx.w, fx.h);
    if (!fx.parts.length) return;
    for (var i = fx.parts.length - 1; i >= 0; i--) {
      var p = fx.parts[i];
      p.life += dt;
      if (p.life >= p.max) { fx.parts.splice(i, 1); continue; }
      p.vy += p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.rot += p.vr * dt;
      var k = 1 - p.life / p.max;
      c.globalAlpha = Math.max(0, Math.min(1, k * 1.6));
      c.fillStyle = p.color;
      if (p.shape === 'rect') {
        c.save(); c.translate(p.x, p.y); c.rotate(p.rot);
        c.fillRect(-p.size / 2, -p.size * 0.32, p.size, p.size * 0.64);
        c.restore();
      } else if (p.shape === 'star') {
        c.save(); c.translate(p.x, p.y); c.rotate(p.rot);
        c.beginPath();
        for (var j = 0; j < 8; j++) {
          var r = (j % 2) ? p.size * 0.42 : p.size;
          var ang = j * Math.PI / 4;
          if (j === 0) c.moveTo(Math.cos(ang) * r, Math.sin(ang) * r);
          else c.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
        }
        c.closePath(); c.fill(); c.restore();
      } else {
        c.beginPath();
        c.arc(p.x, p.y, Math.max(0.6, p.size * 0.55 * (0.5 + k * 0.7)), 0, Math.PI * 2);
        c.fill();
      }
    }
    c.globalAlpha = 1;
  }

  function centerXY() {
    var r = hitArea.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  /* ── 오디오 (Web Audio 실시간 합성) ─────────────────────── */
  var AU = (function () {
    var ctx = null, master = null, musicBus = null, sfxBus = null, noiseBuf = null;
    var on = true;
    try { on = localStorage.getItem(SOUND_KEY) !== '0'; } catch (e) {}
    var musicOn = false, nextStep = 0, nextStepTime = 0, totalSteps = 0;

    function ensure() {
      if (ctx) return ctx;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = on ? 0.9 : 0;
        var comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -16; comp.knee.value = 18; comp.ratio.value = 5;
        comp.attack.value = 0.004; comp.release.value = 0.18;
        musicBus = ctx.createGain(); musicBus.gain.value = 0.52;
        sfxBus = ctx.createGain(); sfxBus.gain.value = 0.8;
        musicBus.connect(comp); sfxBus.connect(comp); comp.connect(master); master.connect(ctx.destination);
        noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.6), ctx.sampleRate);
        var d = noiseBuf.getChannelData(0);
        for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      } catch (e) { ctx = null; }
      return ctx;
    }

    function unlock() {
      var c = ensure();
      if (c && c.state === 'suspended') { try { c.resume(); } catch (e) {} }
    }

    function setOn(v) {
      on = !!v;
      if (master) master.gain.value = on ? 0.9 : 0;
      try { localStorage.setItem(SOUND_KEY, on ? '1' : '0'); } catch (e) {}
    }

    function env(g, t, a, peak, d) {
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
      g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
    }

    function tone(bus, type, f0, f1, t, dur, peak, attack) {
      if (!ctx || !on) return;
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, t);
      if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      env(g, t, attack || 0.005, peak, dur);
      o.connect(g); g.connect(bus);
      o.start(t); o.stop(t + dur + 0.06);
    }

    function noise(bus, t, dur, peak, ftype, freq, q) {
      if (!ctx || !on || !noiseBuf) return;
      var src = ctx.createBufferSource(); src.buffer = noiseBuf;
      var f = ctx.createBiquadFilter(); f.type = ftype || 'highpass'; f.frequency.setValueAtTime(freq || 6000, t);
      if (q) f.Q.value = q;
      var g = ctx.createGain(); env(g, t, 0.002, peak, dur);
      src.connect(f); f.connect(g); g.connect(bus);
      src.start(t); src.stop(t + dur + 0.06);
    }

    /* 무대 악기 */
    function kick(t, v) {
      tone(musicBus, 'sine', 150, 42, t, 0.16, 0.55 * v, 0.004);
      noise(musicBus, t, 0.02, 0.08 * v, 'highpass', 3000);
    }
    function snare(t, v) {
      noise(musicBus, t, 0.09, 0.2 * v, 'bandpass', 1900, 0.9);
      tone(musicBus, 'triangle', 210, 140, t, 0.07, 0.12 * v, 0.003);
    }
    function hat(t, v) { noise(musicBus, t, 0.025, 0.07 * v, 'highpass', 7500); }
    function jangguLow(t, v) {
      tone(musicBus, 'sine', 120, 72, t, 0.16, 0.3 * v, 0.004);
      noise(musicBus, t, 0.05, 0.08 * v, 'lowpass', 500);
    }
    function jangguHigh(t, v) {
      tone(musicBus, 'triangle', 360, 280, t, 0.06, 0.14 * v, 0.002);
      noise(musicBus, t, 0.035, 0.12 * v, 'bandpass', 1500, 1.4);
    }
    function bass(t, f, dur, v) {
      if (!ctx || !on) return;
      var o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(520, t);
      lp.frequency.exponentialRampToValueAtTime(180, t + dur);
      lp.Q.value = 3;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.2 * v, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(lp); lp.connect(g); g.connect(musicBus);
      o.start(t); o.stop(t + dur + 0.06);
    }
    function pluck(t, f, dur, v) {
      if (!ctx || !on) return;
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.075 * v, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(musicBus);
      o.start(t); o.stop(t + dur + 0.06);
    }
    function bell(t, v) {
      tone(musicBus, 'sine', 1174, 1174, t, 0.25, 0.05 * v, 0.002);
      tone(musicBus, 'sine', 1568, 1568, t, 0.2, 0.035 * v, 0.002);
      noise(musicBus, t, 0.04, 0.06 * v, 'bandpass', 5200, 2);
    }

    function sfx(name) {
      if (!ctx || !on) return;
      var t = ctx.currentTime + 0.001;
      if (name === 'pound') {
        tone(sfxBus, 'sine', 170, 52, t, 0.12, 0.5, 0.003);
        noise(sfxBus, t, 0.06, 0.16, 'lowpass', 900);
      } else if (name === 'perfect') {
        tone(sfxBus, 'sine', 880, 880, t, 0.16, 0.16, 0.002);
        tone(sfxBus, 'sine', 1320, 1320, t + 0.01, 0.18, 0.11, 0.002);
        noise(sfxBus, t, 0.03, 0.06, 'highpass', 6000);
      } else if (name === 'good') {
        tone(sfxBus, 'triangle', 660, 660, t, 0.12, 0.14, 0.002);
      } else if (name === 'gold') {
        tone(sfxBus, 'sine', 1047, 1047, t, 0.15, 0.15, 0.002);
        tone(sfxBus, 'sine', 1568, 1568, t + 0.01, 0.18, 0.1, 0.002);
      } else if (name === 'miss') {
        tone(sfxBus, 'sawtooth', 220, 110, t, 0.16, 0.11, 0.004);
      } else if (name === 'stone') {
        tone(sfxBus, 'square', 110, 60, t, 0.22, 0.18, 0.004);
        noise(sfxBus, t, 0.18, 0.22, 'lowpass', 1200);
      } else if (name === 'fever') {
        [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) {
          tone(sfxBus, 'triangle', f, f, t + i * 0.055, 0.22, 0.14, 0.002);
        });
      } else if (name === 'click') {
        tone(sfxBus, 'sine', 740, 740, t, 0.05, 0.08, 0.002);
      } else if (name === 'count') {
        tone(sfxBus, 'sine', 520, 520, t, 0.08, 0.1, 0.002);
      } else if (name === 'go') {
        tone(sfxBus, 'sine', 880, 880, t, 0.18, 0.14, 0.002);
      } else if (name === 'finish') {
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach(function (f, i) {
          tone(sfxBus, 'triangle', f, f, t + i * 0.09, 0.5, 0.16, 0.004);
        });
        tone(sfxBus, 'sine', 261.63, 261.63, t, 0.9, 0.12, 0.02);
      }
    }

    var BASS_ROOT = [146.83, 146.83, 174.61, 130.81];
    var PENTA = [293.66, 349.23, 392.0, 440.0, 523.25, 587.33];
    var MELODIES = [
      [4, -1, 5, -1, 4, -1, 3, -1],
      [2, -1, 3, 4, -1, 3, 2, -1],
      [4, 4, -1, 5, 4, -1, 3, -1],
      [5, -1, 4, -1, 3, 2, -1, -1]
    ];

    function playStep(step, t) {
      var d = diff;
      if (!d) return;
      var bar = Math.floor(step / 8), s = step % 8;
      var hard = d.id === 'hard', easy = d.id === 'easy';
      var root = BASS_ROOT[bar % 4];
      if (s === 0 || s === 4) kick(t, 1);
      if (s === 2 || s === 6) snare(t, 0.9);
      if (hard && s === 7 && (bar % 2)) kick(t, 0.5);
      if (s % 2 === 0) hat(t, s % 4 === 0 ? 0.9 : 0.65);
      else if (!easy) hat(t, 0.4);
      if (s === 0) jangguLow(t, 1);
      if (s === 2 || s === 6) jangguHigh(t, 0.75);
      if (s === 5) jangguLow(t, 0.55);
      if (hard && s === 3) jangguHigh(t, 0.45);
      var bs = 0;
      if (easy) bs = (s === 0 || s === 4) ? 1 : 0;
      else bs = (s === 0 || s === 4) ? 1 : ((s === 3 || s === 6) ? 0.8 : 0);
      if (bs) bass(t, s === 6 ? root * 1.5 : root, easy ? beatDur * 1.4 : beatDur * 0.85, bs);
      if (bar >= 2) {
        var mi = MELODIES[bar % 4][s];
        if (mi >= 0) pluck(t, PENTA[mi], 0.22, 1);
        if (s === 0 && bar % 4 === 0) bell(t, 0.8);
      }
    }

    function startMusic(t0) {
      if (!ctx || !chart) return;
      nextStep = 0; nextStepTime = t0;
      totalSteps = chart.totalBeats * 2;
      musicOn = true;
      tickMusic();
    }
    function stopMusic() { musicOn = false; }
    function tickMusic() {
      if (!ctx || !musicOn) return;
      var ahead = ctx.currentTime + 0.14;
      var guard = 0;
      while (musicOn && nextStep < totalSteps && nextStepTime < ahead && guard++ < 24) {
        playStep(nextStep, nextStepTime);
        nextStep++;
        nextStepTime += stepDur;
      }
      if (nextStep >= totalSteps) musicOn = false;
    }

    return {
      ensure: ensure, unlock: unlock, setOn: setOn,
      isOn: function () { return on; },
      getCtx: function () { return ctx; },
      sfx: sfx, startMusic: startMusic, stopMusic: stopMusic, tick: tickMusic
    };
  })();

  /* ── 게임 상태 ─────────────────────────────────────────── */
  var state = 'title';         // title | playing | paused | result
  var pausedByHidden = false;
  var diff = null, chart = null;
  var beatDur = 0.5, stepDur = 0.25, songStart = 0, songEndTime = 0;
  var stats = null, fever = false;
  var ringIdx = 0, missIdx = 0, stoneIdx = 0, curNoteIdx = 0, iconNote = null;
  var lastBeat = -99, lastConfetti = 0;
  var activeRings = [];
  var musicTimer = null, toastTimer = null;
  var shareText = '';

  function nowSec() {
    var c = AU.getCtx();
    return c ? c.currentTime : performance.now() / 1000;
  }

  /* ── 차트 생성 ─────────────────────────────────────────── */
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function buildChart(d) {
    var totalBeats = Math.round(d.bpm * SONG_SEC / 60); // 96 / 120 / 144
    var playable = totalBeats - INTRO_BEATS - OUTRO_BEATS;
    var barCount = Math.floor(playable / 4);
    var rnd = mulberry32(d.seed);
    var notes = [], id = 0, lastKey = '';
    for (var b = 0; b < barCount; b++) {
      var pool = (b < 2) ? d.warmup : d.bars;
      var tpl, key;
      for (var tries = 0; tries < 14; tries++) {
        tpl = pool[Math.floor(rnd() * pool.length)];
        key = tpl.join('');
        if (key !== lastKey) break;
      }
      lastKey = key;
      var barBeat = INTRO_BEATS + b * 4;
      for (var s = 0; s < 8; s++) {
        var ch = tpl[s];
        if (ch === '.') continue;
        var beat = barBeat + s * 0.5;
        if (ch === 'n') {
          notes.push({ id: id++, beat: beat, type: 'normal', hits: [{ beat: beat, state: 'pending', note: null }], state: 'pending', resolvedHits: 0 });
        } else if (ch === 'g') {
          notes.push({ id: id++, beat: beat, type: 'golden', hits: [{ beat: beat, state: 'pending', note: null }, { beat: beat + 0.5, state: 'pending', note: null }], state: 'pending', resolvedHits: 0 });
          s++;
        } else if (ch === 's') {
          notes.push({ id: id++, beat: beat, type: 'stone', hits: [], state: 'pending', resolvedHits: 0 });
        }
      }
    }
    var hits = [], stones = [];
    for (var i = 0; i < notes.length; i++) {
      var n = notes[i];
      for (var h = 0; h < n.hits.length; h++) {
        n.hits[h].note = n;
        hits.push(n.hits[h]);
      }
      if (n.type === 'stone') stones.push(n);
    }
    hits.sort(function (a, b) { return a.beat - b.beat; });
    return { totalBeats: totalBeats, notes: notes, hits: hits, stones: stones, targets: hits.length };
  }

  /* ── 화면 전환 ─────────────────────────────────────────── */
  function showScreen(name) {
    startScreen.classList.toggle('hidden', name !== 'start');
    playScreen.classList.toggle('hidden', name !== 'play');
    resultScreen.classList.toggle('hidden', name !== 'result');
  }

  function setScreen(name) {
    showScreen(name);
  }

  /* ── 최고 기록 ─────────────────────────────────────────── */
  function loadBest() {
    try { return JSON.parse(localStorage.getItem(BEST_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function saveBest(obj) {
    try { localStorage.setItem(BEST_KEY, JSON.stringify(obj)); } catch (e) {}
  }
  function renderStartBest() {
    var best = loadBest();
    ['easy', 'normal', 'hard'].forEach(function (k) {
      var el = $('best-' + k);
      var b = best[k];
      if (el) el.textContent = b ? (b.grade + ' · ' + Number(b.score).toLocaleString('ko-KR') + '점') : '기록 없음';
    });
    var top = null;
    ['easy', 'normal', 'hard'].forEach(function (k) {
      if (best[k] && (!top || best[k].score > top.score)) top = best[k];
    });
    if (startBestEl) {
      if (top && top.diffId && DIFFS[top.diffId]) {
        startBestEl.textContent = DIFFS[top.diffId].name + ' ' + Number(top.score).toLocaleString('ko-KR') + '점';
      } else {
        startBestEl.textContent = top ? Number(top.score).toLocaleString('ko-KR') + '점' : '아직 없음';
      }
    }
  }

  function gradeOf(acc) {
    if (acc >= 95) return { g: 'S', title: '떡방아 장인', cls: 'gS' };
    if (acc >= 87) return { g: 'A', title: '쿵짝 달인', cls: 'gA' };
    if (acc >= 75) return { g: 'B', title: '떡방아 견습', cls: 'gB' };
    if (acc >= 60) return { g: 'C', title: '장터 구경꾼', cls: 'gC' };
    return { g: 'D', title: '떡이 아직 딱딱해요', cls: 'gD' };
  }

  /* ── 노트 아이콘(SVG) ──────────────────────────────────── */
  function noteHTML(type) {
    if (type === 'golden') {
      return '<span class="tag">짝-짝! ×2</span>' +
        '<svg viewBox="0 0 100 100" aria-hidden="true">' +
        '<defs><radialGradient id="tgG" cx="35%" cy="28%" r="75%"><stop offset="0%" stop-color="#fffbe0"/><stop offset="50%" stop-color="#ffd23f"/><stop offset="100%" stop-color="#d98a00"/></radialGradient></defs>' +
        '<ellipse cx="50" cy="54" rx="40" ry="35" fill="url(#tgG)" stroke="#b06a00" stroke-width="3"/>' +
        '<ellipse cx="36" cy="38" rx="12" ry="7" fill="#fff" opacity=".8"/>' +
        '<circle cx="38" cy="54" r="4.5" fill="#5a3200"/><circle cx="62" cy="54" r="4.5" fill="#5a3200"/>' +
        '<path d="M42 66 Q50 74 58 66" fill="none" stroke="#5a3200" stroke-width="4" stroke-linecap="round"/>' +
        '<path d="M14 22 l3.4 6.8 6.8 3.4 -6.8 3.4 -3.4 6.8 -3.4 -6.8 -6.8 -3.4 6.8 -3.4z" fill="#fff7c2"/>' +
        '<path d="M86 66 l2.6 5.2 5.2 2.6 -5.2 2.6 -2.6 5.2 -2.6 -5.2 -5.2 -2.6 5.2 -2.6z" fill="#fff7c2"/>' +
        '</svg>';
    }
    if (type === 'stone') {
      return '<span class="tag">치지 마!</span>' +
        '<svg viewBox="0 0 100 100" aria-hidden="true">' +
        '<polygon points="16,74 24,40 46,20 74,28 88,60 74,84 36,88" fill="#4a3b52" stroke="#241a2c" stroke-width="4" stroke-linejoin="round"/>' +
        '<path d="M32 54 L46 60 L42 74 M56 40 L64 56 L80 58 M50 30 L52 42" fill="none" stroke="#ff6a3d" stroke-width="5" stroke-linecap="round"/>' +
        '<path d="M18 70 L26 42 L45 24" fill="none" stroke="rgba(255,255,255,.28)" stroke-width="4" stroke-linecap="round"/>' +
        '</svg>';
    }
    return '<svg viewBox="0 0 100 100" aria-hidden="true">' +
      '<defs><radialGradient id="tgN" cx="35%" cy="28%" r="75%"><stop offset="0%" stop-color="#ffffff"/><stop offset="55%" stop-color="#fff1dc"/><stop offset="100%" stop-color="#f0c39c"/></radialGradient></defs>' +
      '<ellipse cx="50" cy="54" rx="40" ry="35" fill="url(#tgN)" stroke="#d79a6a" stroke-width="3"/>' +
      '<ellipse cx="36" cy="38" rx="12" ry="7" fill="#fff" opacity=".85"/>' +
      '<circle cx="38" cy="54" r="4.5" fill="#6b3f2a"/><circle cx="62" cy="54" r="4.5" fill="#6b3f2a"/>' +
      '<path d="M42 66 Q50 74 58 66" fill="none" stroke="#6b3f2a" stroke-width="4" stroke-linecap="round"/>' +
      '<circle cx="27" cy="64" r="6" fill="#ffb3c1" opacity=".7"/><circle cx="73" cy="64" r="6" fill="#ffb3c1" opacity=".7"/>' +
      '</svg>';
  }

  /* ── UI 피드백 ─────────────────────────────────────────── */
  function updateSoundBtn() {
    var on = AU.isOn();
    btnSound.textContent = on ? '🔊' : '🔇';
    btnSound.title = on ? '소리 끄기' : '소리 켜기';
    btnSound.setAttribute('aria-label', btnSound.title);
  }

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 1800);
  }

  function showJudge(text, kind) {
    judge.textContent = text;
    judge.className = 'judge ' + kind;
    void judge.offsetWidth;
    judge.classList.add('show');
  }

  function setIntro(text) {
    if (!text) { introCount.classList.remove('show'); return; }
    introCount.textContent = text;
    introCount.className = 'introCount';
    void introCount.offsetWidth;
    introCount.classList.add('show');
  }

  function updateHud() {
    if (!stats) return;
    hudScore.textContent = stats.score.toLocaleString('ko-KR');
    comboNum.textContent = stats.combo;
    comboEl.classList.toggle('show', stats.combo >= 2);
    comboEl.classList.toggle('fever', fever);
  }

  function setFever(v) {
    if (fever === v) return;
    fever = v;
    app.classList.toggle('fever', fever);
    comboEl.classList.toggle('fever', fever);
    if (fever) {
      if (stats) stats.fevers++;
      AU.sfx('fever');
      var c = centerXY();
      burst(c.x, c.y, 26, { colors: ['#ffd23f', '#ff5fa2', '#6ee7ff', '#ffffff'], speed: 260, life: .7, shape: 'star', size: 8 });
      confetti(26);
      lastConfetti = nowSec();
    }
  }

  function poundVisual(strength) {
    pestle.classList.remove('hit'); void pestle.offsetWidth; pestle.classList.add('hit');
    mortar.classList.remove('slam'); void mortar.offsetWidth; mortar.classList.add('slam');
    setTimeout(function () { mortar.classList.remove('slam'); }, 90);
    var c = centerXY();
    burst(c.x, c.y + 6, Math.round(6 * strength), { colors: ['#fff3c4', '#ffe08a', '#f3c9a2'], speed: 140 * strength, life: .45, size: 4.5, g: 520, up: 40 });
  }

  function shakeStage() {
    stage.classList.remove('shake'); void stage.offsetWidth; stage.classList.add('shake');
    setTimeout(function () { stage.classList.remove('shake'); }, 240);
  }

  /* ── 판정 ──────────────────────────────────────────────── */
  function spawnRing(hit) {
    if (hit.ringEl || hit.state !== 'pending') return;
    var el = document.createElement('div');
    el.className = 'ring' + (hit.note.type === 'golden' ? ' gold' : '');
    el.style.opacity = '0';
    ringLayer.appendChild(el);
    hit.ringEl = el;
    activeRings.push(hit);
  }

  function resolveRing(hit, burstFlag) {
    var el = hit.ringEl;
    if (!el) return;
    hit.ringEl = null;
    if (burstFlag) {
      el.style.transform = 'scale(1.14)';
      el.style.opacity = '1';
      el.classList.add('burst');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 210);
    } else if (el.parentNode) {
      el.parentNode.removeChild(el);
    }
  }

  function judgeHit(h, now) {
    var ms = (now - h.time) * 1000;
    var perfect = Math.abs(ms) <= WIN_PERFECT * 1000;
    h.state = perfect ? 'perfect' : 'good';
    h.note.resolvedHits++;
    if (perfect) stats.perfect++; else stats.good++;
    stats.combo++;
    if (stats.combo > stats.maxCombo) stats.maxCombo = stats.combo;
    if (!fever && stats.combo >= FEVER_COMBO) setFever(true);
    var mult = fever ? 2 : 1;
    stats.score += (perfect ? 100 : 60) * mult;
    updateHud();
    comboEl.classList.remove('pop'); void comboEl.offsetWidth; comboEl.classList.add('pop');
    resolveRing(h, true);
    poundVisual(perfect ? 1 : 0.7);
    AU.sfx('pound');
    if (perfect) AU.sfx(h.note.type === 'golden' ? 'gold' : 'perfect');
    else AU.sfx('good');
    showJudge(perfect ? 'PERFECT' : 'GOOD', perfect ? 'perfect' : 'good');
    if (perfect) {
      var c = centerXY();
      burst(c.x, c.y, 9, { colors: ['#ffd23f', '#fff3c4', '#6ee7ff'], speed: 190, life: .5, shape: 'star', size: 7, up: 30 });
    }
  }

  function onMiss(h) {
    h.state = 'miss';
    stats.miss++;
    stats.combo = 0;
    if (fever) setFever(false);
    updateHud();
    resolveRing(h, false);
    showJudge('MISS', 'miss');
    AU.sfx('miss');
  }

  function hitStone(st) {
    st.state = 'hit';
    stats.stones++;
    stats.combo = 0;
    if (fever) setFever(false);
    updateHud();
    showJudge('뜨거워! 💥', 'hot');
    AU.sfx('stone');
    shakeStage();
    var c = centerXY();
    burst(c.x, c.y, 18, { colors: ['#ff6b6b', '#ff9f43', '#ffd23f', '#4a3b52'], speed: 260, life: .6, size: 6, g: 600 });
  }

  function handleTap() {
    if (state !== 'playing' || !chart) return;
    var now = nowSec();
    // 1) 떡 타격: 창 안의 가장 이른 미해결 타격
    var best = null;
    for (var i = 0; i < chart.hits.length; i++) {
      var h = chart.hits[i];
      if (h.time - now > WIN_GOOD) break;
      if (h.state === 'pending' && now - h.time <= WIN_GOOD) {
        if (!best || h.time < best.time) best = h;
      }
    }
    if (best) { judgeHit(best, now); return; }
    // 2) 뜨거운 돌: 창 안에 있으면 피격
    for (var s = 0; s < chart.stones.length; s++) {
      var st = chart.stones[s];
      if (st.state === 'pending' && Math.abs(now - st.time) <= WIN_GOOD) { hitStone(st); return; }
    }
    // 3) 허공 탭: 가볍게 절구만 톡
    poundVisual(0.45);
  }

  /* ── 게임 시작 / 일시정지 / 종료 ───────────────────────── */
  function startGame(diffId) {
    var d = DIFFS[diffId];
    if (!d) return;
    AU.unlock();
    AU.sfx('click');
    diff = d;
    chart = buildChart(d);
    beatDur = 60 / d.bpm;
    stepDur = beatDur / 2;
    stats = { score: 0, combo: 0, maxCombo: 0, perfect: 0, good: 0, miss: 0, stones: 0, targets: chart.targets, fevers: 0 };
    fever = false;
    ringIdx = 0; missIdx = 0; stoneIdx = 0; curNoteIdx = 0; iconNote = null;
    lastBeat = -99; lastConfetti = 0;
    activeRings.length = 0;
    ringLayer.innerHTML = '';
    tteokIcon.style.opacity = '0'; tteokIcon.innerHTML = ''; tteokIcon.className = 'tteokIcon';
    judge.className = 'judge';
    comboEl.className = 'combo'; comboNum.textContent = '0';
    introCount.className = 'introCount'; introCount.textContent = '';
    app.classList.remove('fever');
    for (var p = 0; p < beatPips.length; p++) beatPips[p].classList.remove('on');

    var c = AU.getCtx();
    var t0 = (c ? c.currentTime : performance.now() / 1000) + 0.55;
    songStart = t0;
    for (var i = 0; i < chart.hits.length; i++) chart.hits[i].time = songStart + chart.hits[i].beat * beatDur;
    for (var j = 0; j < chart.stones.length; j++) {
      chart.stones[j].time = songStart + chart.stones[j].beat * beatDur;
      chart.stones[j].state = 'pending';
    }
    songEndTime = songStart + (chart.totalBeats - 1) * beatDur;

    hudScore.textContent = '0';
    hudProg.style.width = '0%';
    hudDiff.textContent = d.emoji + ' ' + d.name + ' · ' + d.bpm + ' BPM';

    pauseOverlay.classList.add('hidden');
    app.className = 'playing';
    showScreen('play');

    clearInterval(musicTimer);
    AU.startMusic(songStart);
    musicTimer = setInterval(AU.tick, 25);
    state = 'playing';
    if (document.activeElement && document.activeElement.blur) { try { document.activeElement.blur(); } catch (e) {} }
  }

  function pauseGame(fromHidden) {
    if (state !== 'playing') return;
    state = 'paused';
    pausedByHidden = !!fromHidden;
    clearInterval(musicTimer); musicTimer = null;
    var c = AU.getCtx();
    if (c && c.state === 'running') { try { c.suspend(); } catch (e) {} }
    pauseOverlay.classList.remove('hidden');
    app.classList.add('paused');
    if (document.activeElement && document.activeElement.blur) { try { document.activeElement.blur(); } catch (e) {} }
  }

  function resumeGame() {
    if (state !== 'paused') return;
    pausedByHidden = false;
    state = 'playing';
    pauseOverlay.classList.add('hidden');
    app.classList.remove('paused');
    var c = AU.getCtx();
    if (c) { try { var pr = c.resume(); if (pr && pr.catch) pr.catch(function () {}); } catch (e) {} }
    clearInterval(musicTimer);
    musicTimer = setInterval(AU.tick, 25);
    AU.sfx('click');
    if (document.activeElement && document.activeElement.blur) { try { document.activeElement.blur(); } catch (e) {} }
  }

  function quitToTitle() {
    clearInterval(musicTimer); musicTimer = null;
    AU.stopMusic();
    var c = AU.getCtx();
    if (c && c.state === 'suspended' && !document.hidden) { try { c.resume(); } catch (e) {} }
    state = 'title';
    pausedByHidden = false;
    pauseOverlay.classList.add('hidden');
    app.className = 'title';
    app.classList.remove('fever', 'paused');
    showScreen('start');
    renderStartBest();
  }

  function finishGame() {
    if (state !== 'playing') return;
    state = 'result';
    clearInterval(musicTimer); musicTimer = null;
    AU.stopMusic();
    for (var i = 0; i < chart.hits.length; i++) {
      var h = chart.hits[i];
      if (h.state === 'pending') { h.state = 'miss'; stats.miss++; }
    }
    for (var s = 0; s < chart.stones.length; s++) {
      if (chart.stones[s].state === 'pending') chart.stones[s].state = 'safe';
    }
    stats.combo = 0;
    setFever(false);
    app.classList.remove('fever', 'paused');
    ringLayer.innerHTML = '';
    activeRings.length = 0;
    tteokIcon.style.opacity = '0'; iconNote = null;
    AU.sfx('finish');
    showResult();
  }

  function showResult() {
    var total = stats.targets;
    var acc = total ? (stats.perfect * 100 + stats.good * 60) / total : 0;
    acc = Math.max(0, Math.min(100, Math.round(acc * 10) / 10));
    var grade = gradeOf(acc);
    var best = loadBest();
    var prev = best[diff.id];
    var isNew = !prev || stats.score > prev.score;
    if (isNew) {
      best[diff.id] = { score: stats.score, acc: acc, combo: stats.maxCombo, grade: grade.g, diffId: diff.id, date: Date.now() };
      saveBest(best);
    }
    resKicker.textContent = diff.emoji + ' ' + diff.name + ' · ' + diff.bpm + ' BPM';
    resGrade.className = 'gradeBadge';
    void resGrade.offsetWidth;
    resGrade.className = 'gradeBadge ' + grade.cls;
    resGrade.textContent = grade.g;
    resTitle.textContent = grade.title;
    resScore.textContent = stats.score.toLocaleString('ko-KR');
    resNew.classList.toggle('hidden', !isNew);
    resAcc.textContent = acc.toFixed(1) + '%';
    resCombo.textContent = stats.maxCombo;
    resPerfect.textContent = stats.perfect;
    resGood.textContent = stats.good;
    resMiss.textContent = stats.miss;
    resStones.textContent = stats.stones;
    resBest.textContent = Number(best[diff.id].score).toLocaleString('ko-KR') + '점';

    shareText = '🥁 쿵짝 떡방아 · ' + diff.name + ' (' + diff.bpm + ' BPM)\n' +
      '점수 ' + stats.score.toLocaleString('ko-KR') + '점 · 정확도 ' + acc.toFixed(1) + '% · 최대 콤보 ' + stats.maxCombo + '\n' +
      '등급 ' + grade.g + ' · ' + grade.title + '\n' +
      '👉 ' + POST_URL;
    resShare.textContent = shareText;

    app.className = 'result';
    showScreen('result');
    if (acc >= 87) {
      setTimeout(function () { confetti(40); }, 180);
      setTimeout(function () { confetti(30); }, 700);
    }
  }

  function copyResult() {
    if (!shareText) return;
    function done(ok) { toast(ok ? '결과가 복사됐어요! 📋' : '복사에 실패했어요. 길게 눌러 복사해 주세요.'); }
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = shareText;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed'; ta.style.left = '-9999px'; ta.style.top = '0';
        document.body.appendChild(ta);
        ta.select(); ta.setSelectionRange(0, shareText.length);
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        done(ok);
      } catch (e) { done(false); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(shareText).then(function () { done(true); }, fallback);
    } else fallback();
  }

  /* ── 매 프레임 갱신 ────────────────────────────────────── */
  var beatPips = [];

  function updateNoteIcon(now) {
    while (curNoteIdx < chart.notes.length) {
      var nn = chart.notes[curNoteIdx];
      var done;
      if (nn.type === 'stone') done = (nn.state !== 'pending');
      else {
        done = true;
        for (var i = 0; i < nn.hits.length; i++) if (nn.hits[i].state === 'pending') { done = false; break; }
      }
      if (!done) break;
      curNoteIdx++;
    }
    var n = chart.notes[curNoteIdx];
    if (!n) {
      if (iconNote !== null) { iconNote = null; tteokIcon.style.opacity = '0'; }
      return;
    }
    var firstTime = n.type === 'stone' ? n.time : n.hits[0].time;
    if (firstTime - now > APPROACH_BEATS * beatDur) {
      if (iconNote !== null) { iconNote = null; tteokIcon.style.opacity = '0'; }
      return;
    }
    if (iconNote !== n) {
      iconNote = n;
      tteokIcon.className = 'tteokIcon ' + n.type;
      tteokIcon.innerHTML = noteHTML(n.type);
      tteokIcon.style.opacity = '1';
      void tteokIcon.offsetWidth;
      tteokIcon.classList.add('pop');
    }
  }

  function updateRings(now) {
    var appSec = APPROACH_BEATS * beatDur;
    for (var i = activeRings.length - 1; i >= 0; i--) {
      var h = activeRings[i];
      if (!h.ringEl || h.state !== 'pending') { activeRings.splice(i, 1); continue; }
      var remaining = h.time - now;
      var s, o;
      if (remaining >= 0) {
        var p = Math.min(1, remaining / appSec);
        s = 1 + (RING_MAX - 1) * p;
        o = Math.min(1, (1 - p) * 7);
      } else {
        var q = Math.min(1, (-remaining) / WIN_GOOD);
        s = 1 - q * 0.22;
        o = Math.max(0, 1 - q);
      }
      h.ringEl.style.transform = 'scale(' + s.toFixed(3) + ')';
      h.ringEl.style.opacity = o.toFixed(2);
    }
  }

  function onBeat(b) {
    if (b < 0) return;
    if (b === 0) setIntro('🥁 박자에 맞춰!');
    else if (b === 4) { setIntro('3'); AU.sfx('count'); }
    else if (b === 5) { setIntro('2'); AU.sfx('count'); }
    else if (b === 6) { setIntro('1'); AU.sfx('count'); }
    else if (b === 7) { setIntro('쿵짝!'); AU.sfx('go'); }
    else if (b === INTRO_BEATS) setIntro('');
  }

  function updatePlay() {
    var now = nowSec();
    var t = now - songStart;
    var beat = t / beatDur;

    // 진행 바
    var dur = (chart.totalBeats - 1) * beatDur;
    hudProg.style.width = Math.max(0, Math.min(100, (t / dur) * 100)).toFixed(1) + '%';

    // 박자 점 + 인트로 카운트
    var bi = Math.floor(beat);
    if (bi >= 0 && bi !== lastBeat) {
      lastBeat = bi;
      var inBar = bi % 4;
      for (var p = 0; p < beatPips.length; p++) beatPips[p].classList.toggle('on', p === inBar);
      onBeat(bi);
    }

    // 링 소환
    while (ringIdx < chart.hits.length && chart.hits[ringIdx].time - now <= APPROACH_BEATS * beatDur) {
      spawnRing(chart.hits[ringIdx]);
      ringIdx++;
    }
    updateRings(now);

    // 놓친 떡(MISS) 검사
    while (missIdx < chart.hits.length && chart.hits[missIdx].time + WIN_GOOD < now) {
      var m = chart.hits[missIdx];
      if (m.state === 'pending') onMiss(m);
      missIdx++;
    }

    // 돌 통과 처리
    while (stoneIdx < chart.stones.length) {
      var st = chart.stones[stoneIdx];
      if (st.state === 'pending') {
        if (now > st.time + WIN_GOOD) { st.state = 'safe'; stoneIdx++; continue; }
        break;
      }
      stoneIdx++;
    }

    updateNoteIcon(now);

    // 피버 꽃가루
    if (fever && now - lastConfetti > 0.16) {
      lastConfetti = now;
      confetti(5);
    }

    // 종료
    if (now >= songEndTime) finishGame();
  }

  function loop(ts) {
    requestAnimationFrame(loop);
    drawFx(ts);
    if (state === 'playing') {
      updatePlay();
    } else if (state === 'paused') {
      // 일시정지 중에는 오디오 시계가 흐르지 않게 유지한다(arcade.js가 다시 켜도 되돌림)
      var c = AU.getCtx();
      if (c && c.state === 'running') { try { c.suspend(); } catch (e) {} }
    }
  }

  /* ── 입력 ──────────────────────────────────────────────── */
  app.addEventListener('pointerdown', function (e) {
    AU.unlock();
    if (e.target && e.target.closest && e.target.closest('button')) return;
    if (state === 'playing') {
      if (e.preventDefault) e.preventDefault();
      handleTap();
    }
  }, { passive: false });

  document.addEventListener('keydown', function (e) {
    if (e.repeat) return;
    var k = e.code || e.key;
    if (k === 'Space' || k === 'Enter' || k === 'NumpadEnter') {
      AU.unlock();
      if (state === 'playing') { e.preventDefault(); handleTap(); }
      else if (state === 'paused') { e.preventDefault(); resumeGame(); }
    } else if (k === 'Escape' || k === 'KeyP') {
      if (state === 'playing') { e.preventDefault(); pauseGame(); }
      else if (state === 'paused') { e.preventDefault(); resumeGame(); }
    }
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden && state === 'playing') pauseGame(true);
  });

  var diffBtns = document.querySelectorAll('.diffBtn');
  for (var bi2 = 0; bi2 < diffBtns.length; bi2++) {
    (function (b) {
      b.addEventListener('click', function () {
        if (state === 'playing') return;
        startGame(b.getAttribute('data-diff'));
      });
    })(diffBtns[bi2]);
  }

  btnSound.addEventListener('click', function () {
    AU.unlock();
    AU.setOn(!AU.isOn());
    updateSoundBtn();
    if (AU.isOn()) AU.sfx('click');
  });
  btnPause.addEventListener('click', function () { pauseGame(false); });
  btnResume.addEventListener('click', function () { resumeGame(); });
  btnQuit.addEventListener('click', function () { quitToTitle(); });
  btnCopy.addEventListener('click', function () { copyResult(); });
  btnRetry.addEventListener('click', function () { if (diff) startGame(diff.id); });
  btnHome.addEventListener('click', function () { quitToTitle(); });

  window.addEventListener('resize', fit);

  /* ── 테스트용(주소에 ?tbdebug=1 이 있을 때만) ───────────── */
  if (/[?&]tbdebug=1/.test(location.search)) {
    window.__tbErrors = [];
    window.addEventListener('error', function (e) { window.__tbErrors.push(String(e.message || e.error)); });
    window.addEventListener('unhandledrejection', function (e) { window.__tbErrors.push('rejection: ' + String((e.reason && e.reason.message) || e.reason)); });
    window.__tb = {
      get state() { return state; },
      get fever() { return fever; },
      get stats() { return stats ? JSON.parse(JSON.stringify(stats)) : null; },
      get songTime() { return chart ? nowSec() - songStart : 0; },
      chart: function () {
        if (!chart) return null;
        return {
          beatDur: beatDur, totalBeats: chart.totalBeats, songEndTime: songEndTime - songStart,
          hits: chart.hits.map(function (h) { return { time: h.time - songStart, beat: h.beat, state: h.state, type: h.note.type }; }),
          stones: chart.stones.map(function (s) { return { time: s.time - songStart, beat: s.beat, state: s.state }; })
        };
      },
      tap: handleTap,
      start: startGame
    };
  }

  /* ── 초기화 ────────────────────────────────────────────── */
  fx.cv = $('fxCanvas');
  fx.cx = fx.cv ? fx.cv.getContext('2d') : null;
  beatPips = beatPipsEl ? Array.prototype.slice.call(beatPipsEl.children) : [];
  fit();
  updateSoundBtn();
  renderStartBest();
  app.className = 'title';
  showScreen('start');
  requestAnimationFrame(loop);
})();
