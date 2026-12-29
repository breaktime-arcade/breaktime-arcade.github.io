/* =========================================================================
   풍물 한판 · 게임 로직
   - 꽹과리(1) · 징(2) · 장구(3) · 북(4) 네 레인으로 쏟아지는 장단을 박자에 맞춰 받아친다
   - PC: D F J K (또는 ← ↓ ↑ →) / 모바일: 네 칸을 탭 (멀티터치)
   - 판정 PERFECT ±55ms(100점) · GREAT ±110ms(70점) · GOOD ±165ms(40점) · MISS
   - 20콤보 신명 모드: 점수 ×2 + 해돋이·꽃가루
   - Web Audio 실시간 합성: 사물놀이 장단(북·장구·징·꽹과리) + 태평소풍 멜로디, 타격마다 악기 소리
   - 60초 동안 새벽 하늘 → 해돋이 (canvas #scene)
   ========================================================================= */
(function () {
  'use strict';

  var POST_URL = 'https://smile-willow.tistory.com/entry/pungmul-hanpan';
  var BEST_KEY = 'pm_best_v1';
  var SOUND_KEY = 'pm_sound_v1';

  var SONG_SEC = 60;
  var INTRO_BEATS = 8;       // 2마디 준비 (3·2·1·시작!)
  var OUTRO_BEATS = 4;       // 마지막 1마디 여운
  var WIN_PERFECT = 0.055;   // ±55ms
  var WIN_GREAT = 0.110;     // ±110ms
  var WIN_GOOD = 0.165;      // ±165ms
  var FEVER_COMBO = 20;
  var APPROACH_BEATS = 1.9;  // 노트가 판정선까지 내려오는 시간(박)

  /* ── 네 악기(레인) ────────────────────────────────────── */
  var LANES = [
    { name: '꽹과리', short: '꽹', key: 'D', color: '#ffd166', color2: '#ff9a1f', ink: '#4a2600' },
    { name: '징',     short: '징', key: 'F', color: '#6aa9ff', color2: '#3766e0', ink: '#081a48' },
    { name: '장구',   short: '장', key: 'J', color: '#ff8a78', color2: '#d93f4a', ink: '#4a0c12' },
    { name: '북',     short: '북', key: 'K', color: '#5fe1c8', color2: '#18a58d', ink: '#02352c' }
  ];

  /* ── 난이도별 장단표 ─────────────────────────────────────
     한 칸 = 8분음표(8칸/마디) 또는 16분음표(16칸/마디)
     토큰: '.' 쉼 / '1'..'4' 레인 / '13' 처럼 두 자리 = 쌍채(동시 타격)
     각 난이도: intro 8박 + bars×4박 + outro 4박 = 총 박 수
     (92 BPM → 92박(23마디), 116 BPM → 116박(29마디), 140 BPM → 140박(35마디)) */
  var DIFFS = {
    easy: {
      id: 'easy', name: '동네 풍물패', emoji: '🌾', bpm: 92,
      bars: [
        '1 . . . . 3 . .',
        '1 . 3 . 1 . 3 .',
        '1 . 3 . 1 . 3 .',
        '1 . . 3 . 1 . 3',
        '1 . 3 . 4 . 3 .',
        '2 . . . 1 . 3 .',
        '1 . 3 . 1 . 3 .',
        '1 . 3 . 4 . 3 .',
        '1 . 2 . 3 . 4 .',
        '1 . 3 . 1 . 4 .',
        '2 . . . 1 . 3 .',
        '4 . 3 . 1 . 3 .',
        '1 . 3 . 4 . 3 .',
        '1 . 2 . 3 . 4 .',
        '1 . 3 . 1 . 4 .',
        '1 . . 3 . 1 . 3',
        '1 . 3 . 4 . 3 .',
        '1 . 2 . 3 . 4 .',
        '1 . 3 . 1 . 3 .',
        '1 . 3 . 4 3 4 .'
      ]
    },
    normal: {
      id: 'normal', name: '한마당 큰잔치', emoji: '🏮', bpm: 116,
      bars: [
        '1 . 3 . 4 . 3 .',
        '1 3 . 3 1 3 . 3',
        '1 . 3 . 4 . 3 .',
        '1 3 4 3 1 3 4 .',
        '2 . 1 . 3 . 4 .',
        '1 . 3 . 4 3 4 .',
        '1 3 . 3 1 3 . 3',
        '4 . 3 . 2 . 1 .',
        '1 . 3 . 4 . 3 . 1 3 4 3 4 . 3 .',
        '1 3 4 3 1 3 4 3',
        '2 . 1 . 3 . 4 .',
        '1 . 3 4 . 3 4 .',
        '1 3 . 3 1 3 4 3',
        '4 . 3 . 2 . 1 . 4 3 2 1 4 . 3 .',
        '1 3 4 3 1 3 4 .',
        '1 . 2 . 3 . 4 .',
        '1 3 . 3 1 3 . 3',
        '4 . 3 . 2 . 1 .',
        '1 . 3 . 4 3 4 . 1 . 3 . 4 3 4 3',
        '1 3 4 3 1 3 4 3',
        '2 . 1 . 3 . 4 .',
        '1 . 3 4 . 3 4 .',
        '1 3 . 3 1 3 4 3',
        '1 3 4 3 1 3 4 .',
        '4 . 3 . 2 . 1 . 4 3 2 1 4 3 2 1',
        '1 3 4 3 1 3 4 .'
      ]
    },
    hard: {
      id: 'hard', name: '해맞이 대풍물', emoji: '🌅', bpm: 140,
      bars: [
        '1 3 4 3 1 3 4 3',
        '1 3 . 3 4 3 . 3',
        '1 . 3 . 4 . 3 . 1 3 4 3 1 . 4 .',
        '13 . 4 . 3 4 3 .',
        '1 3 4 3 1 3 4 3',
        '2 . 1 3 4 3 1 .',
        '4 . 3 . 2 . 1 . 4 3 4 3 1 . 4 .',
        '1 3 4 3 1 3 4 34',
        '1 . 34 . 1 3 4 3',
        '1 3 4 3 1 3 4 3',
        '1 3 4 3 1 . 4 . 3 . 4 3 4 . 3 .',
        '24 . 1 . 3 . 4 .',
        '4 3 2 1 4 3 2 1',
        '1 3 4 3 1 3 4 34',
        '1 . 3 . 4 . 3 . 1 3 4 3 1 . 4 .',
        '13 . 4 . 3 4 3 .',
        '1 3 . 3 4 3 . 3',
        '2 . 1 3 4 3 1 .',
        '4 . 3 . 2 . 1 . 4 3 4 3 1 . 4 .',
        '1 3 4 3 1 3 4 34',
        '1 3 3 . 4 4 3 . 1 3 4 . 3 4 3 .',
        '24 . 1 . 3 . 4 .',
        '4 3 2 1 4 3 2 1',
        '1 3 4 3 1 3 4 3',
        '1 3 4 3 4 3 1 3',
        '13 . 4 . 3 4 3 .',
        '4 . 3 . 2 . 1 . 4 3 2 1 4 . 3 .',
        '1 3 4 3 1 3 4 34',
        '1 3 . 3 4 3 . 3',
        '1 3 4 3 1 . 4 3 4 3 4 . 3 . 4 .',
        '24 . 1 . 3 . 4 .',
        '1 3 4 3 13 4 3 34'
      ]
    }
  };

  var $ = function (id) { return document.getElementById(id); };
  var app = $('app');
  var startScreen = $('screenStart'), playScreen = $('screenPlay'), resultScreen = $('screenResult');
  var pauseOverlay = $('pauseOverlay');
  var judge = $('judge'), comboEl = $('combo'), comboNum = $('comboNum');
  var introCount = $('introCount'), feverBanner = $('feverBanner');
  var hudScore = $('hudScore'), hudProg = $('hudProg'), hudDiff = $('hudDiff');
  var btnSound = $('btnSound'), btnPause = $('btnPause');
  var btnResume = $('btnResume'), btnQuit = $('btnQuit');
  var btnCopy = $('btnCopy'), btnRetry = $('btnRetry'), btnHome = $('btnHome');
  var startBestEl = $('startBest');
  var resGrade = $('resGrade'), resKicker = $('resKicker'), resTitle = $('resTitle'), resScore = $('resScore');
  var resNew = $('resNew'), resAcc = $('resAcc'), resCombo = $('resCombo'), resPerfect = $('resPerfect');
  var resGreat = $('resGreat'), resGood = $('resGood'), resMiss = $('resMiss');
  var resShare = $('resShare'), resBest = $('resBest');
  var toastEl = $('toast');

  /* ── 작은 유틸 ─────────────────────────────────────────── */
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function mixc(a, b, k) {
    return [Math.round(a[0] + (b[0] - a[0]) * k), Math.round(a[1] + (b[1] - a[1]) * k), Math.round(a[2] + (b[2] - a[2]) * k)];
  }
  function rgb(c) { return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')'; }
  function rgbaHex(hex, a) {
    var r = parseInt(hex.substr(1, 2), 16), g = parseInt(hex.substr(3, 2), 16), b = parseInt(hex.substr(5, 2), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + Math.max(0, Math.min(1, a)).toFixed(3) + ')';
  }

  /* ── 캔버스 무대 ───────────────────────────────────────── */
  var cv = $('scene'), cx = cv ? cv.getContext('2d') : null;
  var VW = 960, VH = 540, DPR = 1;
  var LAY = { laneW: 116, x0: 248, areaW: 464, hitY: 424, padH: 86, noteW: 92, noteH: 56, lanternX: [0.06, 0.115, 0.885, 0.94] };

  function layout() {
    VW = window.innerWidth || 960; VH = window.innerHeight || 540;
    DPR = Math.min(2, window.devicePixelRatio || 1);
    if (cv) {
      cv.width = Math.max(1, Math.round(VW * DPR));
      cv.height = Math.max(1, Math.round(VH * DPR));
    }
    var areaW = Math.min(VW * 0.52, VH * 0.86);
    LAY.areaW = areaW;
    LAY.laneW = areaW / 4;
    LAY.x0 = (VW - areaW) / 2;
    LAY.hitY = VH * 0.785;
    LAY.noteW = LAY.laneW * 0.80;
    LAY.noteH = Math.min(LAY.laneW * 0.60, VH * 0.105);
    LAY.padH = Math.min(VH * 0.165, LAY.laneW * 1.05, VH - LAY.hitY - VH * 0.04);
    LAY.lanternX = VW < 520 ? [0.245, 0.755] : [0.06, 0.115, 0.885, 0.94];
  }

  function fit() {
    var w = window.innerWidth || 360, h = window.innerHeight || 203;
    var f = Math.max(7.5, Math.min(20, Math.min(h / 27, w / 30)));
    document.documentElement.style.fontSize = f.toFixed(2) + 'px';
  }

  function roundRectPath(x, y, w, h, r) {
    if (!cx) return;
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    cx.beginPath();
    cx.moveTo(x + r, y);
    cx.lineTo(x + w - r, y); cx.arcTo(x + w, y, x + w, y + r, r);
    cx.lineTo(x + w, y + h - r); cx.arcTo(x + w, y + h, x + w - r, y + h, r);
    cx.lineTo(x + r, y + h); cx.arcTo(x, y + h, x, y + h - r, r);
    cx.lineTo(x, y + r); cx.arcTo(x, y, x + r, y, r);
    cx.closePath();
  }

  var scene = { dawn: 0.24, stars: [], ridges: [], parts: [], flashes: [], lastTs: 0 };

  (function initScene() {
    var rnd = mulberry32(90210);
    for (var i = 0; i < 70; i++) {
      scene.stars.push({ x: rnd(), y: rnd() * 0.56, r: 0.55 + rnd() * 1.1, ph: rnd() * 6.283, sp: 0.7 + rnd() * 1.5 });
    }
    var cfgs = [
      { base: 0.745, amp: 0.075, n: 8 },
      { base: 0.800, amp: 0.085, n: 6 },
      { base: 0.860, amp: 0.060, n: 10 }
    ];
    for (var k = 0; k < cfgs.length; k++) {
      var cg = cfgs[k], pts = [];
      for (var j = 0; j <= cg.n; j++) pts.push({ x: j / cg.n, y: cg.base - cg.amp * (0.22 + rnd() * 0.78) });
      scene.ridges.push(pts);
    }
  })();

  function drawScene(ts) {
    if (!cx) return;
    var w = VW, h = VH, t = ts / 1000;
    var d = Math.max(0, Math.min(1, scene.dawn));
    cx.setTransform(DPR, 0, 0, DPR, 0, 0);
    cx.globalAlpha = 1;

    // 1) 하늘 (밤 → 새벽 → 일출)
    var top = mixc([7, 10, 40], [38, 92, 200], d);
    var mid = mixc([22, 20, 70], [252, 148, 96], d);
    var hor = mixc([60, 36, 96], [255, 220, 140], d);
    var g = cx.createLinearGradient(0, 0, 0, h * 0.9);
    g.addColorStop(0, rgb(top));
    g.addColorStop(0.52, rgb(mid));
    g.addColorStop(1, rgb(hor));
    cx.fillStyle = g; cx.fillRect(0, 0, w, h);

    // 2) 별
    var sa = Math.max(0, 1 - d * 1.35);
    if (sa > 0.01) {
      var sr = Math.max(0.7, h / 540);
      for (var i = 0; i < scene.stars.length; i++) {
        var st = scene.stars[i];
        var tw = 0.55 + 0.45 * Math.sin(t * st.sp + st.ph);
        cx.globalAlpha = sa * tw * 0.9;
        cx.fillStyle = '#fff8e8';
        cx.beginPath(); cx.arc(st.x * w, st.y * h, st.r * sr, 0, 6.2832); cx.fill();
      }
      cx.globalAlpha = 1;
    }

    // 3) 해 (0.38부터 솟아오름)
    var p = Math.max(0, Math.min(1, (d - 0.38) / 0.62));
    if (p > 0) {
      var sunR = Math.min(w, h) * 0.075;
      var sunX = w * 0.5, sunY = h * 0.80 - p * h * 0.50;
      var sg = cx.createRadialGradient(sunX, sunY, sunR * 0.4, sunX, sunY, sunR * 7.5);
      sg.addColorStop(0, 'rgba(255, 224, 140, ' + (0.85 * p).toFixed(3) + ')');
      sg.addColorStop(0.35, 'rgba(255, 160, 96, ' + (0.38 * p).toFixed(3) + ')');
      sg.addColorStop(1, 'rgba(255, 120, 70, 0)');
      cx.fillStyle = sg; cx.fillRect(0, 0, w, h);
      cx.beginPath(); cx.arc(sunX, sunY, sunR * (0.9 + 0.1 * p), 0, 6.2832);
      cx.fillStyle = rgb(mixc([255, 170, 110], [255, 242, 196], p)); cx.fill();
    }

    // 4) 산등성이 3겹
    var k = Math.max(0, Math.min(1, (d - 0.30) / 0.70));
    var nightRidge = [[14, 18, 54], [17, 21, 62], [22, 26, 72]];
    var dayRidge = [[72, 54, 104], [106, 68, 102], [150, 88, 96]];
    for (var r = 0; r < scene.ridges.length; r++) {
      var pts = scene.ridges[r];
      cx.beginPath();
      cx.moveTo(-4, h);
      for (var j = 0; j < pts.length; j++) cx.lineTo(pts[j].x * w, pts[j].y * h);
      cx.lineTo(w + 4, h); cx.closePath();
      cx.fillStyle = rgb(mixc(nightRidge[r], dayRidge[r], k));
      cx.fill();
    }

    // 5) 바닥
    cx.fillStyle = rgb(mixc([8, 8, 28], [58, 34, 54], k));
    cx.fillRect(0, h * 0.93, w, h * 0.07 + 1);

    // 6) 풍물판 등롱
    var lxs = LAY.lanternX;
    var lr = Math.max(3.5, h * 0.021);
    for (var li = 0; li < lxs.length; li++) {
      var lx = lxs[li] * w + Math.sin(t * 1.3 + li * 1.7) * w * 0.006;
      var ly = h * 0.085 + (li % 2) * h * 0.022;
      cx.strokeStyle = 'rgba(255, 220, 170, 0.28)'; cx.lineWidth = Math.max(1, h * 0.002);
      cx.beginPath(); cx.moveTo(lxs[li] * w, 0); cx.lineTo(lx, ly - lr); cx.stroke();
      var lg = cx.createRadialGradient(lx, ly, lr * 0.2, lx, ly, lr * 3.2);
      lg.addColorStop(0, 'rgba(255, 196, 96, 0.5)'); lg.addColorStop(1, 'rgba(255, 170, 60, 0)');
      cx.fillStyle = lg; cx.beginPath(); cx.arc(lx, ly, lr * 3.2, 0, 6.2832); cx.fill();
      cx.fillStyle = '#ffcf70'; cx.beginPath(); cx.ellipse(lx, ly, lr * 0.8, lr, 0, 0, 6.2832); cx.fill();
      cx.fillStyle = '#ff9f43'; cx.fillRect(lx - lr * 0.8, ly + lr * 0.85, lr * 1.6, Math.max(1, lr * 0.25));
      cx.fillStyle = '#ffe9b0'; cx.fillRect(lx - lr * 0.55, ly - lr * 1.35, lr * 1.1, Math.max(1, lr * 0.35));
    }
  }

  /* ── 파티클(무대 캔버스 위) ────────────────────────────── */
  function spawnBurst(px, py, n, opt) {
    opt = opt || {};
    for (var i = 0; i < n; i++) {
      var a = opt.dir != null ? opt.dir + (Math.random() - .5) * (opt.spread || Math.PI * 2) : Math.random() * Math.PI * 2;
      var sp = (opt.speed || 180) * (0.35 + Math.random() * 0.85);
      scene.parts.push({
        x: px, y: py,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - (opt.up || 0),
        g: opt.g != null ? opt.g : 520,
        life: 0, max: (opt.life || .55) * (0.7 + Math.random() * .6),
        size: (opt.size || 5) * (0.6 + Math.random() * .8),
        color: opt.colors ? opt.colors[Math.floor(Math.random() * opt.colors.length)] : '#fff3c4',
        rot: Math.random() * Math.PI, vr: (Math.random() - .5) * 12,
        shape: opt.shape || 'circle'
      });
    }
    if (scene.parts.length > 520) scene.parts.splice(0, scene.parts.length - 520);
  }

  function confetti(n) {
    var cols = ['#ffd166', '#ff8a78', '#6aa9ff', '#5fe1c8', '#ff9f43', '#ffffff'];
    for (var i = 0; i < n; i++) {
      scene.parts.push({
        x: Math.random() * VW,
        y: -8,
        vx: (Math.random() - .5) * 90,
        vy: 80 + Math.random() * 150,
        g: 110,
        life: 0, max: 1.7 + Math.random() * 0.8,
        size: (3.2 + Math.random() * 4.2) * Math.max(0.7, VH / 540),
        color: cols[Math.floor(Math.random() * cols.length)],
        rot: Math.random() * Math.PI, vr: (Math.random() - .5) * 10,
        shape: 'rect'
      });
    }
    if (scene.parts.length > 520) scene.parts.splice(0, scene.parts.length - 520);
  }

  function drawParts(dt) {
    if (!cx) return;
    var parts = scene.parts;
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i];
      p.life += dt;
      if (p.life >= p.max) { parts.splice(i, 1); continue; }
      p.vy += p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.rot += p.vr * dt;
      var k = 1 - p.life / p.max;
      cx.globalAlpha = Math.max(0, Math.min(1, k * 1.6));
      cx.fillStyle = p.color;
      if (p.shape === 'rect') {
        cx.save(); cx.translate(p.x, p.y); cx.rotate(p.rot);
        cx.fillRect(-p.size / 2, -p.size * 0.32, p.size, p.size * 0.64);
        cx.restore();
      } else if (p.shape === 'star') {
        cx.save(); cx.translate(p.x, p.y); cx.rotate(p.rot);
        cx.beginPath();
        for (var j = 0; j < 8; j++) {
          var rr = (j % 2) ? p.size * 0.42 : p.size;
          var ang = j * Math.PI / 4;
          if (j === 0) cx.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
          else cx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
        }
        cx.closePath(); cx.fill(); cx.restore();
      } else {
        cx.beginPath();
        cx.arc(p.x, p.y, Math.max(0.6, p.size * 0.55 * (0.5 + k * 0.7)), 0, Math.PI * 2);
        cx.fill();
      }
    }
    cx.globalAlpha = 1;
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
        musicBus = ctx.createGain(); musicBus.gain.value = 0.46;
        sfxBus = ctx.createGain(); sfxBus.gain.value = 0.85;
        musicBus.connect(comp); sfxBus.connect(comp); comp.connect(master); master.connect(ctx.destination);
        noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.7), ctx.sampleRate);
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
      o.start(t); o.stop(t + dur + 0.08);
    }

    function noise(bus, t, dur, peak, ftype, freq, q) {
      if (!ctx || !on || !noiseBuf) return;
      var src = ctx.createBufferSource(); src.buffer = noiseBuf;
      var f = ctx.createBiquadFilter(); f.type = ftype || 'highpass'; f.frequency.setValueAtTime(freq || 6000, t);
      if (q) f.Q.value = q;
      var g = ctx.createGain(); env(g, t, 0.002, peak, dur);
      src.connect(f); f.connect(g); g.connect(bus);
      src.start(t); src.stop(t + dur + 0.08);
    }

    /* ── 배경 장단 (플레이어 타격과 겹쳐도 구분되게 조용히) ── */
    function bgBuk(t, v) {
      tone(musicBus, 'sine', 108, 54, t, 0.2, 0.5 * v, 0.004);
      noise(musicBus, t, 0.06, 0.1 * v, 'lowpass', 320);
    }
    function bgJangguLow(t, v) {
      tone(musicBus, 'sine', 148, 82, t, 0.11, 0.24 * v, 0.003);
      noise(musicBus, t, 0.035, 0.07 * v, 'lowpass', 700);
    }
    function bgJangguHigh(t, v) {
      tone(musicBus, 'triangle', 430, 330, t, 0.055, 0.11 * v, 0.002);
      noise(musicBus, t, 0.032, 0.1 * v, 'bandpass', 1700, 1.6);
    }
    function bgKk(t, v) { noise(musicBus, t, 0.028, 0.05 * v, 'bandpass', 5200, 4); }
    function bgJing(t, v) {
      tone(musicBus, 'sine', 128, 100, t, 0.85, 0.15 * v, 0.02);
      noise(musicBus, t, 0.35, 0.035 * v, 'lowpass', 450);
    }
    function bass(t, f, dur, v) {
      if (!ctx || !on) return;
      var o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(460, t);
      lp.frequency.exponentialRampToValueAtTime(160, t + dur);
      lp.Q.value = 2.5;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.17 * v, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(lp); lp.connect(g); g.connect(musicBus);
      o.start(t); o.stop(t + dur + 0.06);
    }
    /* 태평소풍 피리 멜로디 */
    function reed(t, f, dur, v) {
      if (!ctx || !on) return;
      var o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t);
      o2.type = 'square'; o2.frequency.setValueAtTime(f * 2.003, t);
      var g2 = ctx.createGain(); g2.gain.value = 0.22;
      lp.type = 'lowpass'; lp.frequency.setValueAtTime(1900, t); lp.Q.value = 1.2;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.085 * v, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); g.connect(musicBus);
      o.start(t); o2.start(t); o.stop(t + dur + 0.06); o2.stop(t + dur + 0.06);
    }

    /* ── 플레이어 타격 악기 소리 (sfxBus) ─────────────────── */
    function hitKkw(t, v) {
      noise(sfxBus, t, 0.085, 0.24 * v, 'bandpass', 4600, 3);
      noise(sfxBus, t, 0.05, 0.13 * v, 'highpass', 6500);
      tone(sfxBus, 'sine', 2489, 2300, t, 0.09, 0.10 * v, 0.002);
      tone(sfxBus, 'triangle', 3520, 3200, t, 0.06, 0.05 * v, 0.002);
    }
    function hitJing(t, v) {
      tone(sfxBus, 'sine', 136, 96, t, 0.95, 0.32 * v, 0.012);
      tone(sfxBus, 'sine', 204, 150, t, 0.75, 0.13 * v, 0.012);
      noise(sfxBus, t, 0.42, 0.06 * v, 'bandpass', 520, 1.4);
    }
    function hitJanggu(t, v) {
      tone(sfxBus, 'sine', 150, 74, t, 0.15, 0.32 * v, 0.003);
      noise(sfxBus, t, 0.045, 0.12 * v, 'lowpass', 800);
      tone(sfxBus, 'triangle', 420, 320, t, 0.06, 0.11 * v, 0.002);
      noise(sfxBus, t, 0.04, 0.15 * v, 'bandpass', 1800, 1.5);
    }
    function hitBuk(t, v) {
      tone(sfxBus, 'sine', 100, 50, t, 0.26, 0.46 * v, 0.004);
      noise(sfxBus, t, 0.09, 0.14 * v, 'lowpass', 300);
    }

    function playLane(lane, v) {
      if (!ctx || !on) return;
      var t = ctx.currentTime + 0.001;
      if (lane === 0) hitKkw(t, v);
      else if (lane === 1) hitJing(t, v);
      else if (lane === 2) hitJanggu(t, v);
      else hitBuk(t, v);
    }

    function sfx(name) {
      if (!ctx || !on) return;
      var t = ctx.currentTime + 0.001;
      if (name === 'spark') {
        tone(sfxBus, 'sine', 2093, 2093, t, 0.05, 0.045, 0.002);
        tone(sfxBus, 'sine', 2637, 2637, t + 0.012, 0.05, 0.03, 0.002);
      } else if (name === 'miss') {
        tone(sfxBus, 'sawtooth', 190, 95, t, 0.12, 0.1, 0.004);
      } else if (name === 'fever') {
        [587.33, 739.99, 880, 1174.66].forEach(function (f, i) {
          tone(sfxBus, 'triangle', f, f, t + i * 0.055, 0.24, 0.13, 0.002);
        });
      } else if (name === 'click') {
        tone(sfxBus, 'sine', 740, 740, t, 0.05, 0.08, 0.002);
      } else if (name === 'count') {
        tone(sfxBus, 'sine', 520, 520, t, 0.08, 0.1, 0.002);
      } else if (name === 'go') {
        tone(sfxBus, 'sine', 880, 880, t, 0.18, 0.13, 0.002);
      } else if (name === 'finish') {
        [587.33, 659.25, 739.99, 880, 1046.5, 1174.66].forEach(function (f, i) {
          tone(sfxBus, 'triangle', f, f, t + i * 0.085, 0.5, 0.15, 0.004);
        });
        tone(sfxBus, 'sine', 293.66, 293.66, t, 0.9, 0.11, 0.02);
      }
    }

    /* ── 장단 반주 ────────────────────────────────────────
       D 장단조 5음계: D E F# A B */
    var BASS_ROOT = [146.83, 146.83, 164.81, 185.00];
    var PENTA = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25];
    var MELODIES = [
      [4, -1, 5, -1, 4, -1, 3, -1],
      [2, -1, 3, 4, -1, 3, 2, -1],
      [5, 5, -1, 4, 5, -1, 4, 3],
      [4, -1, 3, -1, 2, -1, 3, 4],
      [-1, 3, 4, -1, 5, 4, 3, -1],
      [4, -1, 4, 5, -1, 4, 3, 2]
    ];

    function playStep(step, t) {
      var d = diff;
      if (!d) return;
      var bar = Math.floor(step / 8), s = step % 8;
      var hard = d.id === 'hard', easy = d.id === 'easy';
      var root = BASS_ROOT[bar % 4];
      // 북: 1·3박
      if (s === 0 || s === 4) bgBuk(t, s === 0 ? 0.95 : 0.75);
      if (hard && s === 7 && bar % 2) bgBuk(t, 0.4);
      // 장구: 덩(0·4) 덕(2·6)
      if (s === 0 || s === 4) bgJangguLow(t, 0.8);
      if (s === 2 || s === 6) bgJangguHigh(t, 0.8);
      if (!easy && s === 5) bgJangguLow(t, 0.4);
      // 꽹과리 틱: 8분
      if (s % 2 === 1 || s === 0) bgKk(t, s === 0 ? 0.7 : 0.5);
      // 징: 2마디마다
      if (bar % 2 === 0 && s === 0) bgJing(t, 0.85);
      // 베이스
      if (s === 0 || s === 4) bass(t, s === 4 ? root * 1.5 : root, easy ? beatDur * 1.3 : beatDur * 0.85, 1);
      // 태평소 멜로디 (2마디 인트로 뒤부터)
      if (bar >= 2) {
        var mi = MELODIES[bar % MELODIES.length][s];
        if (mi >= 0) reed(t, PENTA[mi], stepDur * 1.7, 1);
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
      sfx: sfx, playLane: playLane, startMusic: startMusic, stopMusic: stopMusic, tick: tickMusic
    };
  })();

  /* ── 게임 상태 ─────────────────────────────────────────── */
  var state = 'title';         // title | playing | paused | result
  var pausedByHidden = false;
  var diff = null, chart = null;
  var beatDur = 0.5, stepDur = 0.25, songStart = 0, songEndTime = 0, songDur = 1;
  var stats = null, fever = false;
  var lastBeat = -99, lastConfetti = 0;
  var musicTimer = null, toastTimer = null, feverBannerTimer = null;
  var shareText = '';
  var debugAuto = false;

  function nowSec() {
    var c = AU.getCtx();
    if (c) return c.currentTime;
    return performance.now() / 1000;
  }

  /* ── 차트 만들기 ───────────────────────────────────────── */
  function buildChart(d) {
    var totalBeats = Math.floor(Math.round(d.bpm * SONG_SEC / 60) / 4) * 4;
    var bars = d.bars;
    var maxBars = Math.floor((totalBeats - INTRO_BEATS - OUTRO_BEATS) / 4);
    var notes = [];
    var id = 0;
    for (var b = 0; b < bars.length && b < maxBars; b++) {
      var toks = bars[b].trim().split(/\s+/);
      var n = toks.length;
      var beatLen = 4 / n;
      var barBeat = INTRO_BEATS + b * 4;
      for (var k = 0; k < n; k++) {
        var tk = toks[k];
        if (tk === '.' || tk === '-') continue;
        for (var c = 0; c < tk.length; c++) {
          var lane = tk.charCodeAt(c) - 49; // '1' → 0
          if (lane < 0 || lane > 3) continue;
          notes.push({ id: id++, lane: lane, beat: barBeat + k * beatLen, time: 0, state: 'pending' });
        }
      }
    }
    notes.sort(function (a, b) { return a.beat - b.beat || a.lane - b.lane; });
    var byLane = [[], [], [], []];
    for (var i = 0; i < notes.length; i++) byLane[notes[i].lane].push(notes[i]);
    return { totalBeats: totalBeats, notes: notes, byLane: byLane, lp: [0, 0, 0, 0], targets: notes.length };
  }

  /* ── 화면 전환 ─────────────────────────────────────────── */
  function showScreen(name) {
    startScreen.classList.toggle('hidden', name !== 'start');
    playScreen.classList.toggle('hidden', name !== 'play');
    resultScreen.classList.toggle('hidden', name !== 'result');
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
    if (acc >= 95) return { g: 'S', title: '풍물판 명인', cls: 'gS' };
    if (acc >= 87) return { g: 'A', title: '한마당 달인', cls: 'gA' };
    if (acc >= 75) return { g: 'B', title: '흥부자 풍물패', cls: 'gB' };
    if (acc >= 60) return { g: 'C', title: '첫 장단', cls: 'gC' };
    return { g: 'D', title: '박자 연습생', cls: 'gD' };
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

  function padFlash(lane, kind) {
    scene.flashes.push({ lane: lane, kind: kind, t0: performance.now() / 1000 });
    if (scene.flashes.length > 24) scene.flashes.splice(0, scene.flashes.length - 24);
  }

  function laneFlashK(lane, t) {
    var k = 0;
    for (var i = 0; i < scene.flashes.length; i++) {
      var f = scene.flashes[i];
      if (f.lane !== lane) continue;
      var age = t - f.t0;
      if (age >= 0 && age < 0.28) k = Math.max(k, 1 - age / 0.28);
    }
    return k;
  }

  function padCenter(lane) {
    var cxp = LAY.x0 + (lane + 0.5) * LAY.laneW;
    return { x: cxp, y: LAY.hitY + Math.min(LAY.padH, VH - LAY.hitY) * 0.5 };
  }

  function setFever(v) {
    if (fever === v) return;
    fever = v;
    app.classList.toggle('fever', fever);
    comboEl.classList.toggle('fever', fever);
    clearTimeout(feverBannerTimer);
    if (fever) {
      if (stats) stats.fevers++;
      AU.sfx('fever');
      confetti(26);
      lastConfetti = performance.now() / 1000;
      // 배너는 진입할 때만 잠깐 (노트를 가리지 않게)
      feverBanner.classList.add('show');
      feverBannerTimer = setTimeout(function () { feverBanner.classList.remove('show'); }, 2400);
    } else {
      feverBanner.classList.remove('show');
    }
  }

  /* ── 판정 ──────────────────────────────────────────────── */
  function judgeNote(n, now, lane) {
    var ms = Math.abs((now - n.time) * 1000);
    var g = ms <= WIN_PERFECT * 1000 ? 'perfect' : (ms <= WIN_GREAT * 1000 ? 'great' : 'good');
    n.state = g;
    stats[g]++;
    stats.combo++;
    if (stats.combo > stats.maxCombo) stats.maxCombo = stats.combo;
    if (!fever && stats.combo >= FEVER_COMBO) setFever(true);
    var pts = g === 'perfect' ? 100 : (g === 'great' ? 70 : 40);
    stats.score += pts * (fever ? 2 : 1);
    updateHud();
    comboEl.classList.remove('pop'); void comboEl.offsetWidth; comboEl.classList.add('pop');

    var v = g === 'perfect' ? 1 : (g === 'great' ? 0.85 : 0.7);
    AU.playLane(lane, v);
    if (g === 'perfect') AU.sfx('spark');
    padFlash(lane, g);
    showJudge(g === 'perfect' ? 'PERFECT' : (g === 'great' ? 'GREAT' : 'GOOD'), g);

    var pc = padCenter(lane);
    if (g === 'perfect') {
      spawnBurst(pc.x, pc.y - LAY.padH * 0.2, 10, { colors: ['#ffe08a', '#ffd166', '#ffffff', LANES[lane].color], speed: 210, life: .5, shape: 'star', size: LAY.noteH * 0.14, up: 40 });
    } else if (g === 'great') {
      spawnBurst(pc.x, pc.y - LAY.padH * 0.2, 6, { colors: ['#5fe1c8', '#ffffff', LANES[lane].color], speed: 160, life: .42, size: LAY.noteH * 0.1, up: 30 });
    } else {
      spawnBurst(pc.x, pc.y - LAY.padH * 0.2, 4, { colors: ['#ffffff', LANES[lane].color], speed: 120, life: .35, size: LAY.noteH * 0.08, up: 20 });
    }
  }

  function missNote(n, lane) {
    n.state = 'miss';
    stats.miss++;
    stats.combo = 0;
    if (fever) setFever(false);
    updateHud();
    padFlash(lane, 'miss');
    showJudge('MISS', 'miss');
    AU.sfx('miss');
  }

  function handleLane(lane) {
    if (state !== 'playing' || !chart) return;
    if (lane < 0 || lane > 3) return;
    var now = nowSec();
    var arr = chart.byLane[lane], p = chart.lp[lane];
    while (p < arr.length && arr[p].state !== 'pending') p++;
    chart.lp[lane] = p;
    var n = arr[p];
    if (n && now >= n.time - WIN_GOOD && now <= n.time + WIN_GOOD) {
      judgeNote(n, now, lane);
      chart.lp[lane] = p + 1;
    } else {
      // 허공 타격: 소리만 톡 (감점 없음)
      AU.playLane(lane, 0.35);
      padFlash(lane, 'empty');
    }
  }

  function laneAtX(clientX) {
    var x = clientX;
    var rel = (x - LAY.x0) / LAY.laneW;
    if (rel < 0 || rel >= 4) return -1;
    return Math.floor(rel);
  }

  /* ── 게임 시작 / 일시정지 / 종료 ───────────────────────── */
  function diffChipText(d) {
    return window.innerWidth < 520 ? (d.emoji + ' ' + d.bpm + ' BPM') : (d.emoji + ' ' + d.name + ' · ' + d.bpm + ' BPM');
  }

  function startGame(diffId) {
    var d = DIFFS[diffId];
    if (!d) return;
    AU.unlock();
    AU.sfx('click');
    diff = d;
    chart = buildChart(d);
    beatDur = 60 / d.bpm;
    stepDur = beatDur / 2;
    stats = { score: 0, combo: 0, maxCombo: 0, perfect: 0, great: 0, good: 0, miss: 0, targets: chart.targets, fevers: 0 };
    fever = false;
    lastBeat = -99; lastConfetti = 0;
    scene.flashes.length = 0;
    scene.parts.length = 0;
    judge.className = 'judge';
    comboEl.className = 'combo'; comboNum.textContent = '0';
    introCount.className = 'introCount'; introCount.textContent = '';
    clearTimeout(feverBannerTimer); feverBanner.classList.remove('show');
    app.classList.remove('fever');

    var c = AU.getCtx();
    var t0 = (c ? c.currentTime : performance.now() / 1000) + 0.55;
    songStart = t0;
    for (var i = 0; i < chart.notes.length; i++) chart.notes[i].time = songStart + chart.notes[i].beat * beatDur;
    songDur = (chart.totalBeats - 1) * beatDur;
    songEndTime = songStart + songDur;

    hudScore.textContent = '0';
    hudProg.style.width = '0%';
    hudDiff.textContent = diffChipText(d);

    pauseOverlay.classList.add('hidden');
    app.className = 'playing';
    showScreen('play');
    scene.dawn = 0.28;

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
    scene.flashes.length = 0;
    showScreen('start');
    renderStartBest();
  }

  function finishGame() {
    if (state !== 'playing') return;
    state = 'result';
    clearInterval(musicTimer); musicTimer = null;
    AU.stopMusic();
    for (var lane = 0; lane < 4; lane++) {
      var arr = chart.byLane[lane];
      for (var i = chart.lp[lane]; i < arr.length; i++) {
        if (arr[i].state === 'pending') { arr[i].state = 'miss'; stats.miss++; }
      }
      chart.lp[lane] = arr.length;
    }
    stats.combo = 0;
    setFever(false);
    app.classList.remove('fever', 'paused');
    scene.flashes.length = 0;
    AU.sfx('finish');
    scene.dawn = 1;
    showResult();
  }

  function showResult() {
    var total = stats.targets;
    var acc = total ? (stats.perfect * 100 + stats.great * 70 + stats.good * 40) / (total * 100) * 100 : 0;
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
    resGreat.textContent = stats.great;
    resGood.textContent = stats.good;
    resMiss.textContent = stats.miss;
    resBest.textContent = Number(best[diff.id].score).toLocaleString('ko-KR') + '점';

    shareText = '🪘 풍물 한판 · ' + diff.name + ' (' + diff.bpm + ' BPM)\n' +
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

  /* ── 노트·무대 그리기 ──────────────────────────────────── */
  function drawNote(lane, y) {
    var L = LANES[lane];
    var cxp = LAY.x0 + (lane + 0.5) * LAY.laneW;
    var nw = LAY.noteW, nh = LAY.noteH;
    var x = cxp - nw / 2, yy = y - nh / 2;
    cx.save();
    cx.shadowColor = L.color; cx.shadowBlur = nh * 0.55;
    var g = cx.createLinearGradient(0, yy, 0, yy + nh);
    g.addColorStop(0, L.color); g.addColorStop(1, L.color2);
    cx.fillStyle = g;
    roundRectPath(x, yy, nw, nh, nh * 0.44); cx.fill();
    cx.restore();
    cx.fillStyle = 'rgba(255,255,255,0.34)';
    roundRectPath(x + nw * 0.08, yy + nh * 0.1, nw * 0.84, nh * 0.24, nh * 0.12); cx.fill();
    cx.fillStyle = L.ink;
    cx.textAlign = 'center'; cx.textBaseline = 'middle';
    cx.font = '900 ' + Math.round(nh * 0.60) + 'px "Jua", "Noto Sans KR", sans-serif';
    cx.fillText(L.short, cxp, yy + nh * 0.56);
  }

  function drawPlayfield(now, ts) {
    if (!cx || !chart) return;
    var w = VW, h = VH, t = ts / 1000;
    var x0 = LAY.x0, lw = LAY.laneW, aw = LAY.areaW, hitY = LAY.hitY;
    cx.setTransform(DPR, 0, 0, DPR, 0, 0);
    cx.globalAlpha = 1;

    // 판 패널
    cx.fillStyle = 'rgba(8, 10, 32, 0.60)';
    roundRectPath(x0 - lw * 0.05, -4, aw + lw * 0.1, h + 8, Math.min(10, lw * 0.08)); cx.fill();
    for (var i = 0; i < 4; i++) {
      cx.fillStyle = i % 2 ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.015)';
      cx.fillRect(x0 + i * lw, 0, lw, hitY - 1);
    }
    cx.fillStyle = 'rgba(190, 205, 255, 0.10)';
    for (var dv = 0; dv <= 4; dv++) cx.fillRect(x0 + dv * lw - 1, 0, 2, hitY + LAY.padH);

    // 노트
    var approach = beatDur * APPROACH_BEATS;
    var pxPerSec = (hitY + LAY.noteH) / approach;
    for (var n = 0; n < chart.notes.length; n++) {
      var nt = chart.notes[n];
      if (nt.state !== 'pending') continue;
      var dt = nt.time - now;
      if (dt > approach) break;
      if (dt < -0.3) continue;
      var ny = hitY - dt * pxPerSec;
      if (ny < -LAY.noteH) continue;
      drawNote(nt.lane, ny);
    }

    // 판정선
    var hg = cx.createLinearGradient(x0, 0, x0 + aw, 0);
    hg.addColorStop(0, '#ffd166'); hg.addColorStop(0.34, '#6aa9ff'); hg.addColorStop(0.67, '#ff7a6b'); hg.addColorStop(1, '#5fe1c8');
    cx.fillStyle = hg;
    cx.fillRect(x0, hitY - Math.max(2, h * 0.005), aw, Math.max(4, h * 0.01));

    // 패드
    var padTop = hitY + Math.max(2, h * 0.004);
    var ph = Math.max(10, Math.min(LAY.padH, h - padTop - h * 0.02));
    for (var q = 0; q < 4; q++) {
      var L = LANES[q];
      var fl = laneFlashK(q, t);
      var px = x0 + q * lw + lw * 0.055, pw = lw * 0.89;
      var rad = Math.min(8, pw * 0.14);
      cx.fillStyle = rgbaHex(L.color, 0.13 + 0.42 * fl);
      roundRectPath(px, padTop, pw, ph, rad); cx.fill();
      cx.strokeStyle = rgbaHex(L.color, 0.5 + 0.5 * fl); cx.lineWidth = Math.max(1.2, ph * 0.05);
      roundRectPath(px, padTop, pw, ph, rad); cx.stroke();

      cx.textAlign = 'center'; cx.textBaseline = 'middle';
      cx.fillStyle = fl > 0.3 ? '#ffffff' : rgbaHex(L.color, 0.95);
      cx.font = '900 ' + Math.round(ph * 0.30) + 'px "Jua", "Noto Sans KR", sans-serif';
      cx.fillText(L.name, x0 + (q + 0.5) * lw, padTop + ph * (VW >= 600 ? 0.41 : 0.5));
      if (VW >= 600) {
        var kb = ph * 0.3;
        cx.fillStyle = 'rgba(255,255,255,0.14)';
        roundRectPath(x0 + (q + 0.5) * lw - kb * 0.95, padTop + ph * 0.64, kb * 1.9, kb, kb * 0.3); cx.fill();
        cx.fillStyle = '#ffffff';
        cx.font = '700 ' + Math.round(kb * 0.72) + 'px "Noto Sans KR", sans-serif';
        cx.fillText(L.key, x0 + (q + 0.5) * lw, padTop + ph * 0.64 + kb * 0.52);
      }

      // 타격 링
      for (var f = 0; f < scene.flashes.length; f++) {
        var ff = scene.flashes[f];
        if (ff.lane !== q) continue;
        var age = t - ff.t0;
        if (age < 0 || age > 0.32) continue;
        var fr = 1 - age / 0.32;
        var cxp2 = x0 + (q + 0.5) * lw, cyp2 = padTop + ph / 2;
        var rad2 = lw * (0.42 + (1 - fr) * 0.6);
        cx.strokeStyle = ff.kind === 'perfect' ? rgbaHex('#ffe08a', fr) : ff.kind === 'great' ? rgbaHex('#5fe1c8', fr) : ff.kind === 'miss' ? rgbaHex('#ff5d5d', fr * 0.8) : rgbaHex('#ffffff', fr * 0.5);
        cx.lineWidth = Math.max(1, ph * 0.07 * fr + 0.6);
        cx.beginPath(); cx.arc(cxp2, cyp2, rad2, 0, 6.2832); cx.stroke();
      }
    }

    // 위쪽 페이드
    var fg = cx.createLinearGradient(0, 0, 0, h * 0.2);
    fg.addColorStop(0, 'rgba(8,10,32,0.9)'); fg.addColorStop(1, 'rgba(8,10,32,0)');
    cx.fillStyle = fg; cx.fillRect(x0 - lw * 0.05, 0, aw + lw * 0.1, h * 0.2);
  }

  /* ── 매 프레임 갱신 ────────────────────────────────────── */
  function onBeat(b) {
    if (b < 0) return;
    if (b === 0) setIntro('장단 준비!');
    else if (b === 4) { setIntro('3'); AU.sfx('count'); }
    else if (b === 5) { setIntro('2'); AU.sfx('count'); }
    else if (b === 6) { setIntro('1'); AU.sfx('count'); }
    else if (b === 7) { setIntro('시작!'); AU.sfx('go'); }
    else if (b === INTRO_BEATS) setIntro('');
  }

  function updatePlay(ts) {
    var now = nowSec();
    var t = now - songStart;
    var beat = t / beatDur;

    // 진행 바 + 새벽 → 일출
    var prog = Math.max(0, Math.min(1, t / songDur));
    hudProg.style.width = (prog * 100).toFixed(1) + '%';
    scene.dawn = 0.28 + 0.72 * prog;

    // 박자 + 인트로 카운트
    var bi = Math.floor(beat);
    if (bi >= 0 && bi !== lastBeat) {
      lastBeat = bi;
      onBeat(bi);
    }

    // 디버그 자동 타격(주소에 ?pmdebug=1 일 때만)
    if (debugAuto) {
      for (var dl = 0; dl < 4; dl++) {
        var da = chart.byLane[dl], dp = chart.lp[dl];
        while (dp < da.length && da[dp].state !== 'pending') dp++;
        chart.lp[dl] = dp;
        if (dp < da.length && da[dp].time - now <= 0.025) {
          judgeNote(da[dp], now, dl);
          chart.lp[dl] = dp + 1;
        }
      }
    }

    // 놓친 노트(MISS) 검사
    for (var lane = 0; lane < 4; lane++) {
      var arr = chart.byLane[lane], p = chart.lp[lane];
      while (p < arr.length && arr[p].state !== 'pending') p++;
      while (p < arr.length && arr[p].time + WIN_GOOD < now) {
        missNote(arr[p], lane);
        p++;
        while (p < arr.length && arr[p].state !== 'pending') p++;
      }
      chart.lp[lane] = p;
    }

    // 신명 꽃가루
    var vt = ts / 1000;
    if (fever && vt - lastConfetti > 0.18) {
      lastConfetti = vt;
      confetti(5);
    }

    // 종료
    if (now >= songEndTime) finishGame();
  }

  function loop(ts) {
    requestAnimationFrame(loop);
    var dt = scene.lastTs ? Math.min(0.05, (ts - scene.lastTs) / 1000) : 0.016;
    scene.lastTs = ts;

    // 타이틀·결과의 새벽 하늘
    if (state === 'title') {
      scene.dawn += (0.24 - scene.dawn) * 0.05;
    } else if (state === 'result') {
      scene.dawn += (1 - scene.dawn) * 0.08;
    }

    drawScene(ts);
    if ((state === 'playing' || state === 'paused') && chart) {
      drawPlayfield(nowSec(), ts);
    }
    drawParts(dt);

    if (state === 'playing') {
      updatePlay(ts);
      // 파티클이 무대 위에 그려지므로 판정 뒤 한 번 더 그려준다
      drawParts(0);
    } else if (state === 'paused') {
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
      var lane = laneAtX(e.clientX);
      if (lane >= 0) handleLane(lane);
    }
  }, { passive: false });

  var KEYMAP = { KeyD: 0, KeyF: 1, KeyJ: 2, KeyK: 3, ArrowLeft: 0, ArrowDown: 1, ArrowUp: 2, ArrowRight: 3 };

  document.addEventListener('keydown', function (e) {
    if (e.repeat) return;
    var k = e.code || e.key;
    if (state === 'playing' && KEYMAP[k] != null) {
      AU.unlock();
      e.preventDefault();
      handleLane(KEYMAP[k]);
    } else if (k === 'Space' || k === 'Enter' || k === 'NumpadEnter') {
      if (state === 'paused') { e.preventDefault(); resumeGame(); }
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

  window.addEventListener('resize', function () {
    fit(); layout();
    if (diff) hudDiff.textContent = diffChipText(diff);
  });

  /* ── 테스트용(주소에 ?pmdebug=1 이 있을 때만) ───────────── */
  if (/[?&]pmdebug=1/.test(location.search)) {
    window.__pmErrors = [];
    window.addEventListener('error', function (e) { window.__pmErrors.push(String(e.message || e.error)); });
    window.addEventListener('unhandledrejection', function (e) { window.__pmErrors.push('rejection: ' + String((e.reason && e.reason.message) || e.reason)); });
    window.__pm = {
      get state() { return state; },
      get fever() { return fever; },
      get stats() { return stats ? JSON.parse(JSON.stringify(stats)) : null; },
      get songTime() { return chart ? nowSec() - songStart : 0; },
      chart: function () {
        if (!chart) return null;
        return {
          beatDur: beatDur, totalBeats: chart.totalBeats, songEndTime: songEndTime - songStart, targets: chart.targets,
          notes: chart.notes.map(function (n) { return { time: n.time - songStart, beat: n.beat, lane: n.lane, state: n.state }; })
        };
      },
      auto: function (v) { debugAuto = v !== false; },
      lane: handleLane,
      start: startGame
    };
  }

  /* ── 초기화 ────────────────────────────────────────────── */
  fit(); layout();
  updateSoundBtn();
  renderStartBest();
  app.className = 'title';
  showScreen('start');
  state = 'title';
  requestAnimationFrame(loop);
})();
