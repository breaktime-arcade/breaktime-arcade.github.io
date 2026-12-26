/*!
 * 한강 네온 드리프트 · 게임 로직
 * © 쉬는시간 오락실 (smile-willow.tistory.com) · 무단 복제·배포 금지
 *
 * 60초 타임어택 원버튼 드리프트 레이싱.
 *  - 좌우 조향(←→ / A·D / 화면 좌우 탭) + 드리프트(Space / DRIFT 버튼)
 *  - 드리프트를 유지하면 점수가 쌓이고, 떼는 순간 Lv.1~3 미니 터보
 *  - 차 사이를 아슬아슬하게 추월하면 +250점과 짧은 부스트, 콤보 상승
 *  - 부딪히면 속도가 뚝 떨어지고 콤보 리셋 (게임 오버는 없음)
 *  - 최고 기록과 고스트(주행 샘플)를 모드별 localStorage에 저장
 *  - 오늘의 코스: KST 날짜를 씨앗으로 매일 같은 도로·차량 배치
 */
(function () {
  'use strict';

  var QS = new URLSearchParams(location.search);
  var DEBUG = QS.has('nddebug');
  window.__ndErrors = [];
  window.addEventListener('error', function (e) {
    try { window.__ndErrors.push(String((e && e.message) || e)); } catch (x) {}
  });

  var $ = function (id) { return document.getElementById(id); };

  /* ── 상수 ───────────────────────────────────────────────── */
  var DW = 960, DH = 540, HORIZON = 232;
  var FOCAL0 = 560, CAM_H = 0.085, SEG = 0.06, RW = 1.0;
  var Z_RATE = 2.4;          // speedPct 1.0 일 때 초당 z 진행
  var MPS = 80;              // speedPct 1.0 일 때 초당 미터
  var KMH_SCALE = 280;       // 속도 표시(km/h) = speedPct × 280
  var DURATION = 60;         // 한 판 60초
  var SEG_MAX = 3600;
  var LANES = [-0.66, 0, 0.66];
  var TRAFFIC_COLORS = ['#e9edf5', '#3aa0ff', '#ff5964', '#ffc847', '#7de2a8', '#b07bff'];
  var BILLBOARDS = ['한강', 'SEOUL', 'DRIFT', 'NIGHT', '24H', 'RIVER', '야경', '속도'];
  var GANTRIES = ['한강대로', '올림픽대로', '강변북로', 'NIGHT RUN', 'SEOUL 24'];
  var SHARE_URL = 'https://smile-willow.tistory.com/entry/neon-drift';
  var KEYS = { sound: 'nd_sound', bestDaily: 'nd_best_daily', bestFree: 'nd_best_free' };
  var GRADES = [
    { g: 'S', min: 12000, title: '🏆 한강의 전설' },
    { g: 'A', min: 8000, title: '🔥 드리프트 고수' },
    { g: 'B', min: 5000, title: '🏎️ 야간 주행자' },
    { g: 'C', min: 2800, title: '🚗 초보 드라이버' },
    { g: 'D', min: 0, title: '🛴 첫 라이선스' }
  ];

  /* ── 도우미 ─────────────────────────────────────────────── */
  function comma(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function hashStr(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function kstDate() {
    var d = new Date(Date.now() + 9 * 3600 * 1000);
    return d.getUTCFullYear() + ('0' + (d.getUTCMonth() + 1)).slice(-2) + ('0' + d.getUTCDate()).slice(-2);
  }

  /* ── 캔버스 ─────────────────────────────────────────────── */
  var app = $('app');
  var canvas = $('game');
  var ctx = canvas.getContext('2d');
  var dpr = Math.min(2, window.devicePixelRatio || 1);
  var vw = 360, vh = 203;
  var viewS = 1, viewOx = 0, viewOy = 0;
  var tiny = false;
  var isTouch = false;

  function resizeCanvas() {
    vw = window.innerWidth || 360; vh = window.innerHeight || 203;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(vw * dpr));
    canvas.height = Math.max(1, Math.round(vh * dpr));
    viewS = Math.min(vw / DW, vh / DH);
    viewOx = (vw - DW * viewS) / 2;
    viewOy = (vh - DH * viewS) / 2;
  }
  function fit() {
    var w = window.innerWidth || 360, h = window.innerHeight || 620;
    var f = Math.max(7.5, Math.min(20, Math.min(h / 27, w / 30)));
    document.documentElement.style.fontSize = f.toFixed(2) + 'px';
    tiny = (h < 300 || w < 560);
    resizeCanvas();
    syncAppClass();
  }
  window.addEventListener('resize', fit);

  function syncAppClass() {
    app.className = 'state-' + state + (isTouch ? ' app-touch' : '') + (tiny ? ' tiny' : '');
  }

  /* ── 글로우 스프라이트 ───────────────────────────────────── */
  function makeGlow(color) {
    var c = document.createElement('canvas'); c.width = c.height = 64;
    var g = c.getContext('2d');
    var gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, color);
    gr.addColorStop(0.35, color);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = 0.85;
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    return c;
  }
  var glowCyan = makeGlow('rgba(95,243,255,1)');
  var glowPink = makeGlow('rgba(255,79,154,1)');
  var glowWarm = makeGlow('rgba(255,196,92,1)');
  var glowRed = makeGlow('rgba(255,59,72,1)');
  var glowWhite = makeGlow('rgba(255,255,255,1)');

  /* ── 하늘·스카이라인 ─────────────────────────────────────── */
  var stars = (function () {
    var r = mulberry32(4242), a = [];
    for (var i = 0; i < 90; i++) a.push({ x: r() * DW, y: r() * (HORIZON - 30), s: 0.6 + r() * 1.5, p: r() * 6.28 });
    return a;
  })();

  function makeSkyline(w, h, seedNum, o) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var g = c.getContext('2d');
    var rng = mulberry32(seedNum);
    var x = 0;
    var neon = ['#5ff3ff', '#ff4f9a', '#ffd166', '#b07bff'];
    var winCols = ['255,217,138', '123,227,255', '255,142,190'];
    while (x < w) {
      var bw = Math.round(o.minW + rng() * o.wVar);
      var bh = Math.round(o.minH + rng() * o.hVar);
      g.fillStyle = o.body;
      g.fillRect(x, h - bh, bw, bh);
      // 옥상 디테일
      if (rng() < 0.35) g.fillRect(x + (bw * 0.35 | 0), h - bh - (4 + rng() * 10 | 0), 2, 14);
      if (rng() < 0.3) { g.fillStyle = o.body; g.fillRect(x + (bw * 0.6 | 0), h - bh - 3, Math.max(4, bw * 0.25 | 0), 3); }
      // 창문
      for (var wy = h - bh + 6; wy < h - 6; wy += o.winStep || 9) {
        for (var wx = x + 4; wx < x + bw - 4; wx += o.winW || 7) {
          if (rng() < (o.winProb || 0.34)) {
            g.fillStyle = 'rgba(' + winCols[(rng() * winCols.length) | 0] + ',' + (0.35 + rng() * 0.55).toFixed(2) + ')';
            g.fillRect(wx, wy, o.winS || 3, (o.winS || 3) + 1);
          }
        }
      }
      // 네온 간판
      if (o.signs && rng() < 0.5 && bw > 34) {
        var col = neon[(rng() * neon.length) | 0];
        g.strokeStyle = col; g.lineWidth = 1.5;
        var sw = Math.min(bw - 8, 34 + rng() * 26), sh = 14 + rng() * 6;
        var sx = x + (bw - sw) / 2, sy = h - bh + 8 + rng() * Math.max(6, bh * 0.4);
        g.strokeRect(sx, sy, sw, sh);
        if (o.text) {
          g.fillStyle = col;
          g.font = 'bold ' + Math.round(sh * 0.78) + 'px Jua, "Noto Sans KR", sans-serif';
          g.textAlign = 'center'; g.textBaseline = 'middle';
          g.fillText(o.text[(rng() * o.text.length) | 0], sx + sw / 2, sy + sh * 0.54);
        }
      }
      x += bw + 1 + (rng() * 5 | 0);
    }
    return c;
  }
  var skyFar = null, skyNear = null, skyFar2 = null;
  function buildSkyline() {
    skyFar = makeSkyline(1280, 112, 101, { minW: 20, wVar: 34, minH: 26, hVar: 72, body: '#181042', winStep: 7, winW: 5, winS: 2, winProb: 0.30 });
    skyFar2 = makeSkyline(900, 104, 202, { minW: 26, wVar: 44, minH: 20, hVar: 56, body: '#150e3c', winStep: 8, winW: 6, winS: 2, winProb: 0.24 });
    skyNear = makeSkyline(1700, 158, 303, { minW: 44, wVar: 62, minH: 44, hVar: 96, body: '#0b0826', winStep: 9, winW: 7, winS: 3, winProb: 0.30, signs: true, text: ['한강', '서울', '밤', 'DRIFT', 'NEON', '24'] });
  }
  buildSkyline();
  if (document.fonts && document.fonts.ready) {
    try { document.fonts.ready.then(function () { buildSkyline(); }); } catch (e) {}
  }

  /* ── Web Audio (엔진·드리프트·효과음·BGM) ─────────────────── */
  var Sfx = (function () {
    var ac = null, master = null, engine = null, driftN = null, boostN = null, nBuf = null, on = true;
    var bgmTimer = null, bgm = { on: false, step: 0, next: 0 };
    try { on = localStorage.getItem(KEYS.sound) !== '0'; } catch (e) {}

    function actx() {
      if (!ac) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try {
          ac = new AC();
          master = ac.createGain();
          master.gain.value = on ? 1 : 0;
          master.connect(ac.destination);
        } catch (e) { ac = null; return null; }
      }
      if (ac.state === 'suspended') { try { ac.resume(); } catch (e) {} }
      return ac;
    }
    function makeNoise(c) {
      if (nBuf) return nBuf;
      var len = Math.floor(c.sampleRate * 1.2);
      nBuf = c.createBuffer(1, len, c.sampleRate);
      var d = nBuf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      return nBuf;
    }
    function ensure() {
      var c = actx(); if (!c || engine) return;
      try {
        var o1 = c.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 55;
        var o2 = c.createOscillator(); o2.type = 'square'; o2.frequency.value = 27;
        var f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500; f.Q.value = 1.1;
        var g = c.createGain(); g.gain.value = 0;
        o1.connect(f); o2.connect(f); f.connect(g); g.connect(master); o1.start(); o2.start();
        engine = { o1: o1, o2: o2, f: f, g: g };

        var ds = c.createBufferSource(); ds.buffer = makeNoise(c); ds.loop = true;
        var dbp = c.createBiquadFilter(); dbp.type = 'bandpass'; dbp.frequency.value = 1100; dbp.Q.value = 0.8;
        var dg = c.createGain(); dg.gain.value = 0;
        ds.connect(dbp); dbp.connect(dg); dg.connect(master); ds.start();
        driftN = { g: dg, f: dbp };

        var bs = c.createBufferSource(); bs.buffer = makeNoise(c); bs.loop = true;
        var bf = c.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = 1500; bf.Q.value = 0.6;
        var bg2 = c.createGain(); bg2.gain.value = 0;
        bs.connect(bf); bf.connect(bg2); bg2.connect(master); bs.start();
        boostN = { g: bg2, f: bf };
      } catch (e) {}
    }
    function tone(freq, delay, dur, type, vol, slideTo) {
      if (!on) return; var c = actx(); if (!c) return;
      try {
        var t0 = c.currentTime + (delay || 0);
        var o = c.createOscillator(), g = c.createGain();
        o.type = type || 'sine';
        o.frequency.setValueAtTime(freq, t0);
        if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        o.connect(g); g.connect(master);
        o.start(t0); o.stop(t0 + dur + 0.03);
      } catch (e) {}
    }
    function burst(delay, dur, freq, q, vol, sweepTo, ftype) {
      if (!on) return; var c = actx(); if (!c) return;
      try {
        var t0 = c.currentTime + (delay || 0);
        var src = c.createBufferSource(); src.buffer = makeNoise(c);
        var f = c.createBiquadFilter(); f.type = ftype || 'bandpass'; f.frequency.setValueAtTime(freq, t0); f.Q.value = q || 0.8;
        if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur);
        var g = c.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        src.connect(f); f.connect(g); g.connect(master);
        src.start(t0); src.stop(t0 + dur + 0.03);
      } catch (e) {}
    }
    function play(name) {
      if (!on) return;
      if (!actx()) return;
      if (name === 'click') { tone(660, 0, 0.06, 'square', 0.045, 880); }
      else if (name === 'beep') { tone(520, 0, 0.12, 'square', 0.06); }
      else if (name === 'go') { tone(880, 0, 0.3, 'square', 0.075, 1320); burst(0, 0.25, 800, 0.6, 0.05, 3000); }
      else if (name === 'tick') { tone(880, 0, 0.05, 'square', 0.04); }
      else if (name === 'near') { tone(880, 0, 0.1, 'triangle', 0.06, 1320); burst(0, 0.22, 1800, 0.8, 0.07, 600); }
      else if (name === 'tier1') { tone(523.25, 0, 0.12, 'triangle', 0.055); tone(659.25, 0.06, 0.14, 'triangle', 0.055); }
      else if (name === 'tier2') { [523.25, 659.25, 783.99].forEach(function (f, i) { tone(f, i * 0.06, 0.16, 'triangle', 0.06); }); burst(0, 0.28, 900, 0.6, 0.05, 2600); }
      else if (name === 'tier3') { [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) { tone(f, i * 0.055, 0.2, 'triangle', 0.065); }); burst(0, 0.36, 800, 0.6, 0.065, 3200); }
      else if (name === 'crash') { tone(150, 0, 0.24, 'square', 0.085, 46); burst(0, 0.3, 420, 0.7, 0.11, 110, 'lowpass'); }
      else if (name === 'rumble') { burst(0, 0.07, 180, 1.2, 0.05, 0, 'bandpass'); }
      else if (name === 'finish') { [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach(function (f, i) { tone(f, i * 0.09, 0.28, 'triangle', 0.065); }); }
    }
    function updateEngine(sp, dr, bo, playing) {
      if (!ac || !engine) return;
      var t = ac.currentTime;
      try {
        engine.o1.frequency.setTargetAtTime(50 + sp * 95 + bo * 46, t, 0.05);
        engine.o2.frequency.setTargetAtTime(25 + sp * 47 + bo * 22, t, 0.05);
        engine.f.frequency.setTargetAtTime(320 + sp * 1500 + bo * 620, t, 0.08);
        engine.g.gain.setTargetAtTime(playing ? (0.024 + 0.022 * bo + 0.008 * sp) : 0, t, 0.07);
        driftN.g.gain.setTargetAtTime(playing ? 0.11 * dr * sp : 0, t, 0.04);
        driftN.f.frequency.setTargetAtTime(900 + 600 * sp, t, 0.05);
        boostN.g.gain.setTargetAtTime(playing ? 0.07 * bo : 0, t, 0.05);
      } catch (e) {}
    }
    /* ── 신스웨이브 BGM 루프 ── */
    var PROG = [
      { root: 45, chord: [0, 3, 7, 12] },
      { root: 41, chord: [0, 4, 7, 12] },
      { root: 48, chord: [0, 4, 7, 12] },
      { root: 43, chord: [0, 4, 7, 12] }
    ];
    function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
    function synNote(midi, t, dur, type, vol, cut) {
      if (!on || !ac) return;
      try {
        var o = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter();
        o.type = type; o.frequency.setValueAtTime(mtof(midi), t);
        f.type = 'lowpass'; f.frequency.value = cut; f.Q.value = 0.8;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(f); f.connect(g); g.connect(master);
        o.start(t); o.stop(t + dur + 0.03);
      } catch (e) {}
    }
    function synHit(t, dur, freq, vol) {
      if (!on || !ac || !nBuf) return;
      try {
        var src = ac.createBufferSource(); src.buffer = nBuf;
        var f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = freq;
        var g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        src.connect(f); f.connect(g); g.connect(master);
        src.start(t); src.stop(t + dur + 0.02);
      } catch (e) {}
    }
    function bgmTick() {
      if (!bgm.on || !ac) return;
      var stepDur = 60 / 118 / 4;
      var t = ac.currentTime;
      if (bgm.next < t) bgm.next = t + 0.04;
      var guard = 0;
      while (bgm.next < t + 0.22 && guard++ < 8) {
        var s = bgm.step % 16, bar = Math.floor(bgm.step / 16) % 4, p = PROG[bar];
        var tt = bgm.next;
        if (s % 2 === 0) synNote(p.root + (s === 8 ? 12 : (s === 14 ? 7 : 0)), tt, stepDur * 1.7, 'sawtooth', 0.034, 420);
        var arpIdx = [0, 1, 2, 3, 2, 1, 2, 3][s % 8];
        synNote(p.root + 24 + p.chord[arpIdx], tt, stepDur * 0.85, 'square', 0.0105, 2200);
        if (s % 2 === 1) synHit(tt, 0.03, 6000, 0.012);
        if (s === 4 || s === 12) synHit(tt, 0.055, 1800, 0.02);
        bgm.next += stepDur; bgm.step++;
      }
    }
    function bgmStart() {
      var c = actx(); if (!c) return;
      ensure();
      if (bgm.on) return;
      bgm.on = true; bgm.step = 0; bgm.next = c.currentTime + 0.08;
      if (bgmTimer) clearInterval(bgmTimer);
      bgmTimer = setInterval(bgmTick, 60);
    }
    function bgmStop() {
      bgm.on = false;
      if (bgmTimer) { clearInterval(bgmTimer); bgmTimer = null; }
    }
    function setOn(v) {
      on = !!v;
      try { localStorage.setItem(KEYS.sound, on ? '1' : '0'); } catch (e) {}
      if (master) { try { master.gain.value = on ? 1 : 0; } catch (e) {} }
      if (on) { actx(); ensure(); }
    }
    return {
      unlock: function () { var c = actx(); if (c) ensure(); },
      play: play,
      updateEngine: updateEngine,
      bgmStart: bgmStart,
      bgmStop: bgmStop,
      toggle: function () { setOn(!on); return on; },
      isOn: function () { return on; }
    };
  })();

  /* ── 트랙 생성 ───────────────────────────────────────────── */
  var track = null;
  function buildTrack(seed) {
    var rng = mulberry32(hashStr(seed));
    var n = SEG_MAX + 4;
    var xc = new Float64Array(n), th = new Float64Array(n);
    var yc = new Float64Array(n), yth = new Float64Array(n), kk = new Float64Array(n);
    var idx = 0, x = 0, t = 0, y = 0, yt = 0;

    function add(k, hill, len) {
      for (var i = 0; i < len && idx < n - 1; i++) {
        kk[idx] = k; xc[idx] = x; th[idx] = t; yc[idx] = y; yth[idx] = yt;
        x += t * SEG + 0.5 * k * SEG * SEG;
        t += k * SEG;
        y += yt * SEG + 0.5 * hill * SEG * SEG;
        yt += hill * SEG;
        idx++;
      }
    }
    add(0, 0, 90);                      // 출발 직선 (5.4 z = 180m)
    var guard = 0;
    while (idx < n - 150 && guard++ < 400) {
      var r = rng(), k = 0, len = 60;
      var hill = (rng() - 0.5) * 0.009;
      if (y > 0.09 && yt > 0) hill = -Math.abs(hill);
      if (y < -0.09 && yt < 0) hill = Math.abs(hill);
      if (r < 0.26) { k = 0; len = 52 + (rng() * 54 | 0); hill *= 0.5; }
      else if (r < 0.52) { k = (rng() < 0.5 ? -1 : 1) * (0.045 + rng() * 0.045); len = 68 + (rng() * 48 | 0); }
      else if (r < 0.78) { k = (rng() < 0.5 ? -1 : 1) * (0.085 + rng() * 0.055); len = 48 + (rng() * 38 | 0); }
      else if (r < 0.93) { k = (rng() < 0.5 ? -1 : 1) * (0.14 + rng() * 0.065); len = 34 + (rng() * 18 | 0); }
      else {
        var s = rng() < 0.5 ? -1 : 1, a = 0.075 + rng() * 0.04;
        add(s * a, hill * 0.6, 38 + (rng() * 16 | 0));
        add(-s * a, -hill * 0.4, 38 + (rng() * 16 | 0));
        add(0, 0, 22);
        continue;
      }
      add(k, hill * 0.55, len);
    }
    while (idx < n - 1) add(0, 0, 1);
    return { xc: xc, th: th, yc: yc, yth: yth, k: kk, n: n };
  }

  function interp(arr, f) {
    var i = Math.floor(f);
    if (i < 0) i = 0;
    if (i > track.n - 2) i = track.n - 2;
    var u = f - i;
    if (u < 0) u = 0; else if (u > 1) u = 1;
    return arr[i] + (arr[i + 1] - arr[i]) * u;
  }

  /* ── 교통 차량 생성 ──────────────────────────────────────── */
  function buildTraffic(seed, n) {
    var rng = mulberry32(hashStr(seed + '-traffic'));
    var cars = [], z0 = 7.2;
    var maxZ = (n - 60) * SEG;
    var guard = 0;
    while (z0 < maxZ && guard++ < 4000) {
      var prog = clamp(z0 / (maxZ * 0.85), 0, 1);
      var gap = 2.5 - 1.05 * prog + rng() * 1.7;
      var li = (rng() * 3) | 0;
      cars.push({
        z: z0, lane: LANES[li], x: LANES[li] + (rng() - 0.5) * 0.08,
        v: 0.30 + rng() * 0.17 + prog * 0.07,
        color: (rng() * TRAFFIC_COLORS.length) | 0,
        phase: rng() * 6.28, passed: false
      });
      if (rng() < 0.10 + prog * 0.22) {
        var li2 = (li + 1 + ((rng() * 2) | 0)) % 3;
        cars.push({
          z: z0 + rng() * 0.25, lane: LANES[li2], x: LANES[li2] + (rng() - 0.5) * 0.07,
          v: 0.30 + rng() * 0.17 + prog * 0.05,
          color: (rng() * TRAFFIC_COLORS.length) | 0,
          phase: rng() * 6.28, passed: false
        });
      }
      z0 += gap;
    }
    cars.sort(function (a, b) { return a.z - b.z; });
    return cars;
  }

  /* ── 게임 상태 ───────────────────────────────────────────── */
  var state = 'title';
  var mode = 'daily';
  var isTouchMode = false;
  var traffic = [];
  var attractTrack = null;

  var z = 1.5, playerX = 0, speedPct = 0, boostTime = 0, invuln = 0, drifting = false, driftTime = 0;
  var timeLeft = DURATION, elapsed = 0, score = 0, meters = 0;
  var combo = 0, maxCombo = 0, nearMissCount = 0, driftCount = 0, boostCount = 0, maxKmh = 0;
  var countdownT = 0, cdStep = 0.6, lastCdLabel = '', goT = 0, lastSec = -1;
  var ghost = null, ghostSamples = [], ghostTimer = 0;
  var shake = 0, flash = 0, driftFlash = 0, driftFlashTier = 0;
  var camX = 0, camTh = 0, camY = 0, camYth = 0, focalCur = FOCAL0, skyOff = 0;
  var timeAbs = 0;          // 렌더 장식용 절대 시간
  var particles = [], floaters = [];
  var newBestFlag = false;
  var botOn = false;
  var pausedFromPlay = false;

  var input = { keyL: false, keyR: false, keyD: false, btnL: false, btnR: false, btnD: false, ptrL: false, ptrR: false };
  var pointers = {};

  function comboMult() { return 1 + 0.1 * Math.min(combo, 20); }

  /* ── 최고 기록 ───────────────────────────────────────────── */
  function loadBest(m) {
    try { var raw = localStorage.getItem(KEYS['best' + (m === 'daily' ? 'Daily' : 'Free')]); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function saveBest(m, obj) {
    try { localStorage.setItem(KEYS['best' + (m === 'daily' ? 'Daily' : 'Free')], JSON.stringify(obj)); } catch (e) {}
  }
  function fmtBest(b) {
    if (!b || !b.score) return '아직 없음';
    return comma(b.score) + '점 · ' + (b.meters / 1000).toFixed(1) + 'km';
  }
  function refreshBestLabels() {
    $('bestDaily').textContent = fmtBest(loadBest('daily'));
    $('bestFree').textContent = fmtBest(loadBest('free'));
  }

  /* ── 화면 전환 ───────────────────────────────────────────── */
  function setScreens(which) {
    $('screenStart').classList.toggle('hidden', which !== 'start');
    $('screenPause').classList.toggle('hidden', which !== 'pause');
    $('screenResult').classList.toggle('hidden', which !== 'result');
  }
  function showCount(label) {
    var el = $('countMsg');
    el.textContent = label;
    el.classList.toggle('go', label === 'GO!');
    el.classList.remove('hidden');
  }
  function hideCount() { $('countMsg').classList.add('hidden'); }
  function clearInput() {
    input.keyL = input.keyR = input.keyD = input.btnL = input.btnR = input.btnD = input.ptrL = input.ptrR = false;
    pointers = {};
    var d = document.querySelectorAll('.tbtn.down');
    for (var i = 0; i < d.length; i++) d[i].classList.remove('down');
  }
  function blurActive() { try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) {} }

  function showTitle() {
    state = 'title'; mode = null;
    clearInput();
    Sfx.bgmStop();
    Sfx.updateEngine(0, 0, 0, false);
    hideCount(); setScreens('start');
    refreshBestLabels();
    traffic = [];
    attractTrack = attractTrack || buildTrack('attract');
    track = attractTrack;
    z = 1.5; playerX = 0; speedPct = 0.62; boostTime = 0; drifting = false; driftTime = 0;
    combo = 0; score = 0; meters = 0; elapsed = 0; timeLeft = DURATION;
    particles = []; floaters = [];
    shake = 0; flash = 0; driftFlash = 0;
    ghost = null; ghostSamples = [];
    syncAppClass();
    updateHudStatic();
  }

  function startGame(m) {
    Sfx.unlock();
    blurActive();
    mode = m;
    state = 'countdown';
    clearInput();
    var seed = m === 'daily' ? ('daily-' + kstDate()) : ('free-' + Date.now() + '-' + ((Math.random() * 1e6) | 0));
    track = buildTrack(seed);
    traffic = buildTraffic(seed, track.n);
    z = 1.5; playerX = 0; speedPct = 0.35; boostTime = 0; invuln = 0;
    drifting = false; driftTime = 0;
    timeLeft = DURATION; elapsed = 0; score = 0; meters = 0;
    combo = 0; maxCombo = 0; nearMissCount = 0; driftCount = 0; boostCount = 0; maxKmh = 0;
    countdownT = 2.4; cdStep = 0.6; lastCdLabel = ''; goT = 0; lastSec = -1;
    ghost = null; ghostSamples = []; ghostTimer = 0;
    var b = loadBest(m);
    if (b && b.ghost && b.ghost.length > 3) ghost = b.ghost;
    particles = []; floaters = [];
    shake = 0; flash = 0; driftFlash = 0;
    skyOff = 0; focalCur = FOCAL0;
    newBestFlag = false;
    hideCount(); setScreens(null);
    Sfx.bgmStart();
    updateHudStatic();
    syncAppClass();
  }

  function pauseGame() {
    if (state !== 'play') return;
    state = 'paused';
    pausedFromPlay = true;
    clearInput();
    setScreens('pause');
    Sfx.bgmStop();
    Sfx.updateEngine(0, 0, 0, false);
    syncAppClass();
  }
  function resumeGame() {
    if (state !== 'paused') return;
    blurActive();
    setScreens(null);
    state = 'countdown'; countdownT = 1.2; cdStep = 0.4; lastCdLabel = '';
    clearInput();
    Sfx.bgmStart();
    syncAppClass();
  }

  function gradeOf(sc) {
    for (var i = 0; i < GRADES.length; i++) if (sc >= GRADES[i].min) return GRADES[i];
    return GRADES[GRADES.length - 1];
  }

  function finish() {
    if (state === 'result') return;
    state = 'result';
    clearInput();
    drifting = false; driftTime = 0;
    if (ghostSamples.length < 2) ghostSamples.push([+elapsed.toFixed(2), Math.round(meters), +playerX.toFixed(2)]);
    var sc = Math.floor(score);
    var g = gradeOf(sc);
    var prev = loadBest(mode);
    newBestFlag = !prev || sc > prev.score;
    if (newBestFlag) {
      saveBest(mode, {
        score: sc, meters: Math.round(meters), maxCombo: maxCombo, nearMiss: nearMissCount,
        drifts: driftCount, boosts: boostCount, maxKmh: Math.round(maxKmh), grade: g.g,
        date: kstDate(), ghost: ghostSamples
      });
    }
    var best = loadBest(mode);
    $('resMode').textContent = (mode === 'daily' ? '📅 오늘의 코스 완주' : '🎲 자유 질주 완주') + ' · ' + kstDate().slice(4, 6) + '/' + kstDate().slice(6, 8);
    $('resGrade').textContent = g.g;
    $('resTitle').textContent = g.title;
    $('resScore').textContent = comma(sc);
    $('resDist').textContent = (meters / 1000).toFixed(2) + ' km';
    $('resSpeed').textContent = Math.round(maxKmh) + ' km/h';
    $('resCombo').textContent = maxCombo + '콤보';
    $('resDrift').textContent = driftCount + '회';
    $('resNear').textContent = nearMissCount + '회';
    $('resBoost').textContent = boostCount + '회';
    $('resNew').classList.toggle('hidden', !newBestFlag);
    $('resBest').textContent = fmtBest(best);
    setScreens('result');
    hideCount();
    Sfx.bgmStop();
    Sfx.updateEngine(0, 0, 0, false);
    Sfx.play('finish');
    refreshBestLabels();
    syncAppClass();
  }

  /* ── FX ──────────────────────────────────────────────────── */
  function carBaseY() { return (isTouch && (state === 'play' || state === 'countdown' || state === 'paused')) ? 466 : 497; }
  function floater(x, y, text, color, size) {
    floaters.push({ x: x, y: y, text: text, color: color || '#fff', size: size || 26, life: 1.15, max: 1.15 });
    if (floaters.length > 12) floaters.shift();
  }
  function emitDrift(dt, steer) {
    if (particles.length > 220) return;
    var n = Math.random() < dt * 55 ? 1 : 0;
    if (Math.random() < dt * 40) n++;
    for (var i = 0; i < n; i++) {
      var side = steer >= 0 ? -1 : 1;
      particles.push({
        kind: 'smoke', x: 480 + side * (58 + Math.random() * 26), y: carBaseY() - 3 + Math.random() * 6,
        vx: side * (20 + Math.random() * 60) - steer * 20, vy: -10 - Math.random() * 30,
        life: 0.45 + Math.random() * 0.45, max: 0.9, size: 10 + Math.random() * 16,
        col: steer >= 0 ? '190,230,255' : '255,200,230'
      });
    }
  }
  function emitSparks(x, y, n) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * 6.283, sp = 70 + Math.random() * 220;
      particles.push({
        kind: 'spark', x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60,
        life: 0.25 + Math.random() * 0.35, max: 0.6, size: 1.5 + Math.random() * 2, col: Math.random() < 0.5 ? '255,209,102' : '255,120,90'
      });
    }
    if (particles.length > 260) particles.splice(0, particles.length - 260);
  }
  function emitBurst(x, y, tier) {
    var n = 8 + tier * 6;
    var col = tier === 3 ? '255,79,154' : tier === 2 ? '255,180,92' : '95,243,255';
    for (var i = 0; i < n; i++) {
      var a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4, sp = 60 + Math.random() * 150 * tier;
      particles.push({ kind: 'spark', x: x + (Math.random() - 0.5) * 70, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.3 + Math.random() * 0.3, max: 0.6, size: 2 + Math.random() * 2, col: col });
    }
    if (particles.length > 260) particles.splice(0, particles.length - 260);
  }
  function emitOffroad(dt) {
    if (Math.random() < dt * 30 && particles.length < 200) {
      particles.push({ kind: 'spark', x: 480 + (playerX > 0 ? 78 : -78), y: carBaseY() - 1, vx: (Math.random() - 0.5) * 120, vy: -30 - Math.random() * 60, life: 0.25, max: 0.3, size: 1.5 + Math.random() * 1.5, col: '255,209,102' });
    }
  }
  function updateFx(dt) {
    for (var i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.kind === 'smoke') { p.vx *= 0.97; p.vy *= 0.97; p.size += dt * 26; }
      else { p.vy += 320 * dt; }
    }
    for (var j = floaters.length - 1; j >= 0; j--) {
      var f = floaters[j];
      f.life -= dt; f.y -= 34 * dt;
      if (f.life <= 0) floaters.splice(j, 1);
    }
    if (shake > 0) { shake = Math.max(0, shake - dt * 38); }
    if (flash > 0) { flash = Math.max(0, flash - dt); }
    if (driftFlash > 0) driftFlash = Math.max(0, driftFlash - dt);
  }

  /* ── 입력 ────────────────────────────────────────────────── */
  function readKeys() {
    if (botOn) return botControl();
    return {
      left: input.keyL || input.btnL || input.ptrL,
      right: input.keyR || input.btnR || input.ptrR,
      drift: input.keyD || input.btnD
    };
  }

  /* ── 시뮬레이션 ──────────────────────────────────────────── */
  function collide() {
    invuln = 0.9;
    speedPct = Math.min(speedPct, 0.40);
    combo = 0;
    shake = 16; flash = 0.22;
    drifting = false; driftTime = 0;
    Sfx.play('crash');
    emitSparks(480, carBaseY() - 19, 26);
    floater(480, 404, '쿵! 콤보 리셋', '#ff6b7d', 30);
  }
  function hitWall() {
    if (invuln > 0) return;
    invuln = 0.5;
    if (speedPct > 0.55) {
      speedPct = 0.55; combo = 0; shake = 11;
      Sfx.play('crash');
      floater(480, 410, '가드레일!', '#ffd166', 26);
      emitSparks(480 + (playerX > 0 ? 76 : -76), carBaseY() - 13, 14);
    }
  }
  function endDrift() {
    drifting = false;
    var t = driftTime; driftTime = 0;
    if (t < 0.35) return;
    var tier = t >= 1.8 ? 3 : t >= 1.0 ? 2 : 1;
    var mult = comboMult();
    var bonus = Math.round([0, 120, 260, 480][tier] * mult);
    score += bonus;
    combo++; maxCombo = Math.max(maxCombo, combo); driftCount++;
    boostTime = Math.min(2.8, boostTime + [0, 0.85, 1.35, 1.95][tier]);
    boostCount++;
    Sfx.play('tier' + tier);
    floater(480 + (Math.random() * 70 - 35), 356, '드리프트 Lv.' + tier + ' +' + comma(bonus), tier === 3 ? '#ffd166' : tier === 2 ? '#ffb45c' : '#5ff3ff', tier === 3 ? 31 : 27);
    emitBurst(480, carBaseY() - 9, tier);
    driftFlash = 0.45; driftFlashTier = tier;
  }
  function doNearMiss(c, mult) {
    var bonus = Math.round(250 * mult);
    score += bonus;
    combo++; maxCombo = Math.max(maxCombo, combo);
    nearMissCount++;
    boostTime = Math.min(2.8, boostTime + 0.55);
    boostCount++;
    Sfx.play('near');
    floater(480 + clamp((c.x - playerX) * 150, -150, 150), 384, '아슬아슬! +' + comma(bonus), '#9ff7ff', 26);
    emitBurst(480, carBaseY() - 13, 1);
    flash = Math.max(flash, 0.05);
  }

  function simulate(dt) {
    elapsed += dt;
    timeLeft -= dt;
    if (timeLeft <= 0) { timeLeft = 0; finish(); return; }

    var kk = readKeys();
    var left = !!kk.left, right = !!kk.right, drHeld = !!kk.drift;
    var steer = (right ? 1 : 0) - (left ? 1 : 0);
    var segIdx = clamp(Math.floor(z / SEG), 0, track.n - 2);
    var k = track.k[segIdx];

    // 속도
    var target = 1.0 + Math.min(0.10, elapsed / DURATION * 0.10);
    if (boostTime > 0) { boostTime = Math.max(0, boostTime - dt); target *= 1.32; }
    var offroad = Math.abs(playerX) > 1.03;
    if (offroad) target = Math.min(target, 0.58);
    var rate = speedPct < target ? 1.3 : 3.4;
    speedPct += (target - speedPct) * Math.min(1, dt * rate);
    if (elapsed < 0.25 && speedPct < 0.5) speedPct = 0.5;

    // 드리프트
    var active = drHeld && steer !== 0 && speedPct > 0.45 && !offroad;
    if (active) {
      drifting = true; driftTime += dt;
      score += dt * 70 * comboMult() * speedPct;
      emitDrift(dt, steer);
    } else if (drifting) {
      endDrift();
    }

    // 조향 + 원심력
    var power = drifting ? 2.45 : 1.45;
    playerX += steer * power * dt;
    var cent = k * speedPct * speedPct * 5.6 * (drifting ? 0.70 : 1);
    playerX -= cent * dt;

    if (playerX < -1.34) { playerX = -1.34; hitWall(); }
    if (playerX > 1.34) { playerX = 1.34; hitWall(); }

    // 전진
    var pz = z;
    z += speedPct * Z_RATE * dt;
    meters += speedPct * MPS * dt;
    score += speedPct * MPS * dt;         // 주행 1점/m
    if (speedPct * KMH_SCALE > maxKmh) maxKmh = speedPct * KMH_SCALE;

    // 교통 차량
    var mult = comboMult();
    for (var i = 0; i < traffic.length; i++) {
      var c = traffic[i];
      c.z += c.v * Z_RATE * dt;
      c.x = c.lane + Math.sin(elapsed * 0.8 + c.phase) * 0.035;
      if (c.passed || c.z < pz) continue;
      if (c.z > pz + 0.5) continue;
      if (z >= c.z) {
        c.passed = true;
        var gap = Math.abs(playerX - c.x);
        if (gap < 0.30) { if (invuln <= 0) collide(); }
        else if (gap < 0.52) { doNearMiss(c, mult); }
      }
    }

    if (offroad) {
      shake = Math.max(shake, 2.0);
      emitOffroad(dt);
      if (Math.random() < dt * 2.5) Sfx.play('rumble');
    }
    if (invuln > 0) invuln -= dt;

    // 고스트 샘플
    ghostTimer += dt;
    if (ghostTimer >= 0.25) {
      ghostTimer -= 0.25;
      ghostSamples.push([+elapsed.toFixed(2), Math.round(meters), +playerX.toFixed(2)]);
    }

    // 10초 이하 카운트 틱
    if (timeLeft <= 10 && Math.ceil(timeLeft) !== lastSec) { lastSec = Math.ceil(timeLeft); Sfx.play('tick'); }

    // 배경 패럴랙스
    skyOff += k * speedPct * dt * 520;
    updateFx(dt);
  }

  /* ── 디버그 봇 (테스트·캘리브레이션 전용) ─────────────────── */
  function botControl() {
    var segIdx = clamp(Math.floor(z / SEG), 0, track.n - 2);
    var k = track.k[segIdx];
    // 차선별 위험도
    var danger = [0, 0, 0];
    for (var i = 0; i < traffic.length; i++) {
      var c = traffic[i]; var dz = c.z - z;
      if (dz > -0.15 && dz < 2.4) {
        var li = LANES.indexOf(c.lane);
        if (li >= 0) danger[li] += (2.4 - dz) * 2.2;
      }
    }
    var best = 0, bs = 999;
    for (var j = 0; j < 3; j++) { var s = danger[j] + (j === 1 ? 0.02 : 0); if (s < bs) { bs = s; best = j; } }
    var tx = LANES[best];
    var steer = 0;
    if (playerX < tx - 0.05) steer = 1; else if (playerX > tx + 0.05) steer = -1;
    // 곡선에서는 드리프트로 버티기
    var drift = Math.abs(k) > 0.05 && speedPct > 0.6 && steer !== 0;
    return { left: steer < 0, right: steer > 0, drift: drift };
  }

  /* ── 타이틀 어트랙트 ─────────────────────────────────────── */
  function updateAttract(dt) {
    timeAbs += dt;
    var segIdx = clamp(Math.floor(z / SEG), 0, track.n - 2);
    var k = track.k[segIdx];
    var desired = clamp(k * 1.9, -0.55, 0.55);
    playerX += (desired - playerX) * Math.min(1, dt * 2.4);
    speedPct = 0.62;
    z += speedPct * Z_RATE * dt;
    if (z > (track.n - 300) * SEG) z = 1.5;
    skyOff += k * speedPct * dt * 520;
    boostTime = 0;
    updateFx(dt);
  }

  /* ── 렌더 ────────────────────────────────────────────────── */
  function updateCam() {
    var f = z / SEG;
    camX = interp(track.xc, f);
    camTh = interp(track.th, f);
    camY = interp(track.yc, f);
    camYth = interp(track.yth, f);
  }

  function pointAt(zt, extraX) {
    var d = zt - z; if (d < 0.03) d = 0.03;
    var sc = focalCur / d;
    var f = zt / SEG;
    var xw = interp(track.xc, f) - camX - camTh * d;
    var yw = interp(track.yc, f) - camY - camYth * d;
    return { x: DW / 2 + sc * (xw + (extraX || 0) - playerX), y: HORIZON + sc * (CAM_H - yw), hw: sc * RW, sc: sc, d: d };
  }

  function quad(x1, y1, x2, y2, x3, y3, x4, y4, fill) {
    ctx.beginPath();
    ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }
  function roundRect(x, y, w, h, r) {
    r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r); ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h); ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r); ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }

  function drawLayer(img, off, bottomY) {
    if (!img) return;
    var w = img.width;
    var start = -(((off % w) + w) % w);
    for (var x = start; x < DW; x += w) ctx.drawImage(img, x, bottomY - img.height);
  }

  function drawSky() {
    var g = ctx.createLinearGradient(0, 0, 0, HORIZON + 46);
    g.addColorStop(0, '#04061a');
    g.addColorStop(0.42, '#130f46');
    g.addColorStop(0.76, '#4b1c6b');
    g.addColorStop(0.93, '#c0387c');
    g.addColorStop(1, '#ff5f8e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, DW, HORIZON + 48);

    // 별
    ctx.fillStyle = '#eaf4ff';
    for (var i = 0; i < stars.length; i++) {
      var st = stars[i];
      ctx.globalAlpha = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(timeAbs * 1.6 + st.p));
      ctx.fillRect(st.x, st.y, st.s, st.s);
    }
    ctx.globalAlpha = 1;

    // 달
    var mx = 782, my = 84;
    ctx.drawImage(glowWhite, mx - 130, my - 130, 260, 260);
    ctx.fillStyle = '#ffe9f2';
    ctx.beginPath(); ctx.arc(mx, my, 43, 0, 6.283); ctx.fill();
    ctx.fillStyle = 'rgba(255, 200, 225, .35)';
    ctx.beginPath(); ctx.arc(mx - 13, my - 8, 9, 0, 6.283); ctx.arc(mx + 14, my + 12, 12, 0, 6.283); ctx.arc(mx + 4, my - 18, 5, 0, 6.283); ctx.fill();

    // 수평선 안개
    var hg = ctx.createLinearGradient(0, HORIZON - 40, 0, HORIZON + 10);
    hg.addColorStop(0, 'rgba(255, 95, 142, 0)');
    hg.addColorStop(1, 'rgba(255, 95, 142, .38)');
    ctx.fillStyle = hg;
    ctx.fillRect(0, HORIZON - 40, DW, 50);

    // 스카이라인 (패럴랙스)
    drawLayer(skyFar, skyOff * 0.45, HORIZON + 4);
    drawLayer(skyFar2, skyOff * 0.7 + 300, HORIZON + 4);
    drawLayer(skyNear, skyOff, HORIZON + 5);

    // 지면 기본
    var gg = ctx.createLinearGradient(0, HORIZON + 4, 0, DH);
    gg.addColorStop(0, '#0c0b26');
    gg.addColorStop(0.3, '#070818');
    gg.addColorStop(1, '#03040c');
    ctx.fillStyle = gg;
    ctx.fillRect(0, HORIZON + 4, DW, DH - HORIZON);
  }

  function drawRoad() {
    var i0 = Math.floor(z / SEG) + 1;
    var i1 = Math.min(track.n - 2, i0 + 150);
    var count = i1 - i0 + 1;
    var P = new Array(count);
    for (var i = 0; i < count; i++) P[i] = pointAt((i0 + i) * SEG, 0);

    var maxy = DH;
    for (var j = 0; j < count - 1; j++) {
      var a = P[j], b = P[j + 1];
      if (b.y >= maxy) continue;
      if (b.y >= a.y) continue;
      var idx = i0 + j;
      var block = Math.floor(idx / 3);
      var alt = block % 2;
      // 인도(어깨)
      var swc = alt ? '#0b102c' : '#0d1434';
      quad(a.x - 1.9 * a.hw, a.y, a.x - 1.0 * a.hw, a.y, b.x - 1.0 * b.hw, b.y, b.x - 1.9 * b.hw, b.y, swc);
      quad(a.x + 1.0 * a.hw, a.y, a.x + 1.9 * a.hw, a.y, b.x + 1.9 * b.hw, b.y, b.x + 1.0 * b.hw, b.y, swc);
      // 럼블 스트립
      var rc = alt ? '#ff2f86' : '#e9f7ff';
      quad(a.x - 1.085 * a.hw, a.y, a.x - 1.0 * a.hw, a.y, b.x - 1.0 * b.hw, b.y, b.x - 1.085 * b.hw, b.y, rc);
      quad(a.x + 1.0 * a.hw, a.y, a.x + 1.085 * a.hw, a.y, b.x + 1.085 * b.hw, b.y, b.x + 1.0 * b.hw, b.y, rc);
      // 노면
      quad(a.x - a.hw, a.y, a.x + a.hw, a.y, b.x + b.hw, b.y, b.x - b.hw, b.y, alt ? '#141a36' : '#0f142d');
      // 차선 점선
      if (block % 2 === 0 && a.hw > 30) {
        var lc = 'rgba(223,233,255,.82)';
        for (var li = 0; li < 2; li++) {
          var o = li === 0 ? -1 / 3 : 1 / 3;
          quad(a.x + (o - 0.011) * a.hw, a.y, a.x + (o + 0.011) * a.hw, a.y, b.x + (o + 0.011) * b.hw, b.y, b.x + (o - 0.011) * b.hw, b.y, lc);
        }
      }
      maxy = b.y;
    }

    // 도로 옆 오브젝트 (먼 곳 → 가까운 곳)
    for (var q = count - 1; q >= 0; q--) {
      var bi = i0 + q, p = P[q];
      if (p.d > 9) continue;
      if (bi % 18 === 10) {
        drawLamp(p, -1, bi); drawLamp(p, 1, bi);
      }
      if (bi % 90 === 45) drawBillboard(p, bi);
      if (bi % 150 === 80) drawGantry(p, bi);
    }
  }

  function drawLamp(p, side, idx) {
    if (p.d < 0.25) return;
    var bx = p.x + side * 1.52 * p.hw, by = p.y;
    var top = by - p.sc * 0.58;
    var ax = bx - side * p.sc * 0.12, ay = top + p.sc * 0.015;
    ctx.strokeStyle = 'rgba(116,136,214,.78)';
    ctx.lineWidth = Math.max(1, p.sc * 0.022);
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, top); ctx.lineTo(ax, ay); ctx.stroke();
    var gi = (idx % 36 === 10) ? glowCyan : glowPink;
    var gs = Math.max(9, p.sc * 0.44);
    ctx.globalAlpha = 0.9;
    ctx.drawImage(gi, ax - gs / 2, ay - gs / 2, gs, gs);
    ctx.globalAlpha = 1;
    ctx.fillStyle = (idx % 36 === 10) ? '#c9f9ff' : '#ffd1e8';
    ctx.beginPath(); ctx.arc(ax, ay, Math.max(1, p.sc * 0.032), 0, 6.283); ctx.fill();
  }

  function drawBillboard(p, idx) {
    if (p.d < 0.75 || p.d > 7.5) return;
    var side = (Math.floor(idx / 90) % 2) ? 1 : -1;
    var bx = p.x + side * 1.98 * p.hw, by = p.y;
    var w = p.sc * 0.72, h = p.sc * 0.42;
    var bot = by - p.sc * 0.36, top = bot - h;
    ctx.strokeStyle = '#1d2752'; ctx.lineWidth = Math.max(1, p.sc * 0.03);
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, bot); ctx.stroke();
    ctx.fillStyle = '#0a1233';
    roundRect(bx - w / 2, top, w, h, Math.max(1, p.sc * 0.03)); ctx.fill();
    var col = (Math.floor(idx / 90) % 3 === 0) ? '#ffd166' : (Math.floor(idx / 90) % 3 === 1) ? '#5ff3ff' : '#ff4f9a';
    ctx.strokeStyle = col; ctx.lineWidth = Math.max(1, p.sc * 0.014);
    roundRect(bx - w / 2, top, w, h, Math.max(1, p.sc * 0.03)); ctx.stroke();
    ctx.fillStyle = col;
    ctx.font = Math.max(4, p.sc * 0.17) + 'px Jua, "Noto Sans KR", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(BILLBOARDS[Math.floor(idx / 90) % BILLBOARDS.length], bx, top + h * 0.52);
  }

  function drawGantry(p, idx) {
    if (p.d < 0.5 || p.d > 6.5) return;
    var top = p.y - p.sc * 0.76;
    var lx = p.x - 1.30 * p.hw, rx = p.x + 1.30 * p.hw;
    ctx.strokeStyle = '#3b4880';
    ctx.lineWidth = Math.max(1.5, p.sc * 0.032);
    ctx.beginPath(); ctx.moveTo(lx, p.y); ctx.lineTo(lx, top); ctx.lineTo(rx, top); ctx.lineTo(rx, p.y); ctx.stroke();
    var sw = p.sc * 0.54, sh = p.sc * 0.19, sx = p.x - sw / 2, sy = top + p.sc * 0.055;
    ctx.fillStyle = '#0c1540';
    roundRect(sx, sy, sw, sh, Math.max(1, p.sc * 0.02)); ctx.fill();
    ctx.strokeStyle = 'rgba(95,243,255,.9)'; ctx.lineWidth = Math.max(1, p.sc * 0.012); ctx.stroke();
    ctx.fillStyle = '#9ff7ff';
    ctx.font = 'bold ' + Math.max(4, p.sc * 0.105) + 'px "Noto Sans KR", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(GANTRIES[Math.floor(idx / 150) % GANTRIES.length], p.x, sy + sh * 0.54);
  }

  function drawTrafficCar(c) {
    var p = pointAt(c.z, c.x);
    if (p.d < 0.30 || p.d > 8.5) return;
    var fade = p.d < 0.55 ? clamp((p.d - 0.30) / 0.25, 0, 1) : 1;
    ctx.save();
    ctx.globalAlpha = fade;
    var w = Math.max(5, p.sc * 0.36), h = w * 0.66;
    var x = p.x, y = p.y;
    // 그림자·바퀴
    ctx.fillStyle = 'rgba(0,0,0,.5)';
    ctx.beginPath(); ctx.ellipse(x, y, w * 0.56, h * 0.10, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#05070f';
    roundRect(x - w * 0.52, y - h * 0.30, w * 0.12, h * 0.30, w * 0.03); ctx.fill();
    roundRect(x + w * 0.40, y - h * 0.30, w * 0.12, h * 0.30, w * 0.03); ctx.fill();
    // 차체 (뒤에서 본 사다리꼴)
    ctx.fillStyle = TRAFFIC_COLORS[c.color];
    ctx.beginPath();
    ctx.moveTo(x - w * 0.50, y - h * 0.10);
    ctx.lineTo(x - w * 0.49, y - h * 0.60);
    ctx.lineTo(x - w * 0.36, y - h * 0.78);
    ctx.lineTo(x - w * 0.28, y - h * 1.04);
    ctx.lineTo(x + w * 0.28, y - h * 1.04);
    ctx.lineTo(x + w * 0.36, y - h * 0.78);
    ctx.lineTo(x + w * 0.49, y - h * 0.60);
    ctx.lineTo(x + w * 0.50, y - h * 0.10);
    ctx.closePath(); ctx.fill();
    // 하단 그늘
    ctx.fillStyle = 'rgba(0,0,0,.22)';
    ctx.fillRect(x - w * 0.49, y - h * 0.30, w * 0.98, h * 0.20);
    // 뒷유리
    ctx.fillStyle = 'rgba(8,13,36,.92)';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.25, y - h * 0.98); ctx.lineTo(x + w * 0.25, y - h * 0.98);
    ctx.lineTo(x + w * 0.30, y - h * 0.70); ctx.lineTo(x - w * 0.30, y - h * 0.70);
    ctx.closePath(); ctx.fill();
    // 미등
    ctx.fillStyle = '#ff3b48';
    roundRect(x - w * 0.42, y - h * 0.57, w * 0.24, h * 0.11, w * 0.03); ctx.fill();
    roundRect(x + w * 0.18, y - h * 0.57, w * 0.24, h * 0.11, w * 0.03); ctx.fill();
    // 미등 글로우 (작게)
    var lg = w * 0.34;
    ctx.globalAlpha = fade * 0.72;
    ctx.drawImage(glowRed, x - w * 0.30 - lg / 2, y - h * 0.51 - lg / 2, lg, lg);
    ctx.drawImage(glowRed, x + w * 0.30 - lg / 2, y - h * 0.51 - lg / 2, lg, lg);
    ctx.globalAlpha = fade;
    // 번호판·범퍼
    ctx.fillStyle = 'rgba(235,242,255,.78)';
    ctx.fillRect(x - w * 0.10, y - h * 0.31, w * 0.20, h * 0.075);
    ctx.fillStyle = 'rgba(0,0,0,.38)';
    ctx.fillRect(x - w * 0.50, y - h * 0.14, w, h * 0.10);
    ctx.restore();
  }

  function ghostAt(t) {
    if (!ghost || ghost.length < 2) return null;
    var f = t / 0.25;
    var i = Math.floor(f);
    if (i < 0) i = 0;
    if (i > ghost.length - 2) return { m: ghost[ghost.length - 1][1], x: ghost[ghost.length - 1][2] };
    var a = ghost[i], b = ghost[i + 1], u = f - i;
    return { m: a[1] + (b[1] - a[1]) * u, x: a[2] + (b[2] - a[2]) * u };
  }

  function drawGhost() {
    if (state !== 'play' && state !== 'countdown' && state !== 'paused') return;
    var g = ghostAt(elapsed);
    if (!g) return;
    var dz = (g.m - meters) * (Z_RATE / MPS);
    if (dz < 1.0 || dz > 5.5) return;
    var p = pointAt(z + dz, g.x);
    if (p.d < 1.0) return;
    var fade = clamp((dz - 1.0) / 0.7, 0, 1);
    var w = p.sc * 0.28, h = w * 0.66;
    var x = p.x, y = p.y;
    ctx.save();
    ctx.globalAlpha = 0.34 * fade;
    var gs = w * 1.1;
    ctx.drawImage(glowCyan, x - gs / 2, y - h * 0.6 - gs / 2, gs, gs);
    ctx.fillStyle = '#8ff0ff';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.50, y - h * 0.10);
    ctx.lineTo(x - w * 0.49, y - h * 0.60);
    ctx.lineTo(x - w * 0.36, y - h * 0.78);
    ctx.lineTo(x - w * 0.28, y - h * 1.04);
    ctx.lineTo(x + w * 0.28, y - h * 1.04);
    ctx.lineTo(x + w * 0.36, y - h * 0.78);
    ctx.lineTo(x + w * 0.49, y - h * 0.60);
    ctx.lineTo(x + w * 0.50, y - h * 0.10);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(8,20,54,.85)';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.25, y - h * 0.98); ctx.lineTo(x + w * 0.25, y - h * 0.98);
    ctx.lineTo(x + w * 0.30, y - h * 0.70); ctx.lineTo(x - w * 0.30, y - h * 0.70);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function drawPlayerCar() {
    if (state === 'title' || state === 'result') {
      if (state === 'result') return;
    }
    var kk = state === 'play' || state === 'countdown' ? readKeys() : { left: false, right: false, drift: false };
    var steer = state === 'title' ? 0 : ((kk.right ? 1 : 0) - (kk.left ? 1 : 0));
    var cx = 480 + steer * 9;
    var tilt = steer * (drifting ? 0.30 : 0.12);
    if (state === 'paused') tilt = 0;

    ctx.save();
    ctx.translate(cx, carBaseY());
    // 그림자
    ctx.fillStyle = 'rgba(0,0,0,.55)';
    ctx.beginPath(); ctx.ellipse(0, 4, 96, 15, 0, 0, 6.283); ctx.fill();
    // 언더글로우
    ctx.globalAlpha = 0.85;
    ctx.drawImage(boostTime > 0 ? glowPink : glowCyan, -115, -30, 230, 70);
    ctx.globalAlpha = 1;
    ctx.rotate(tilt);

    // 바퀴
    ctx.fillStyle = '#070a18';
    roundRect(-82, -34, 22, 36, 6); ctx.fill();
    roundRect(60, -34, 22, 36, 6); ctx.fill();

    // 차체
    var bg = ctx.createLinearGradient(0, -92, 0, 0);
    bg.addColorStop(0, '#2a3f86');
    bg.addColorStop(0.55, '#16234f');
    bg.addColorStop(1, '#0a1028');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.moveTo(-84, -6); ctx.lineTo(-86, -34); ctx.lineTo(-68, -58);
    ctx.lineTo(-46, -90); ctx.lineTo(46, -90); ctx.lineTo(68, -58);
    ctx.lineTo(86, -34); ctx.lineTo(84, -6); ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = boostTime > 0 ? '#ffd166' : '#5ff3ff';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 리어 윈도우
    ctx.fillStyle = '#081228';
    ctx.beginPath();
    ctx.moveTo(-36, -82); ctx.lineTo(36, -82); ctx.lineTo(44, -58); ctx.lineTo(-44, -58); ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(95,243,255,.5)'; ctx.lineWidth = 1.2; ctx.stroke();

    // 스포일러
    ctx.fillStyle = '#0d1538';
    roundRect(-74, -94, 148, 9, 3); ctx.fill();
    ctx.fillStyle = '#ff4f9a';
    ctx.fillRect(-74, -94, 148, 2.2);

    // 테일램프 바
    var lampAlpha = drifting ? 1 : 0.85;
    ctx.globalAlpha = lampAlpha;
    ctx.drawImage(glowRed, -110, -52, 220, 60);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ff2e5e';
    roundRect(-66, -38, 132, 11, 4); ctx.fill();
    ctx.fillStyle = drifting || boostTime > 0 ? '#fff2b8' : '#ffc2d2';
    roundRect(-62, -35.5, 124, 4, 2); ctx.fill();

    // 번호판
    ctx.fillStyle = '#e8eeff';
    roundRect(-19, -22, 38, 12, 2.5); ctx.fill();
    ctx.fillStyle = '#111a38';
    ctx.font = 'bold 9px "Noto Sans KR", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('ND 41', 0, -15.5);

    // 배기구
    ctx.fillStyle = '#050814';
    ctx.beginPath(); ctx.arc(-34, -5, 6, 0, 6.283); ctx.arc(34, -5, 6, 0, 6.283); ctx.fill();

    // 부스트 화염
    if (boostTime > 0 && state === 'play') {
      for (var e = -1; e <= 1; e += 2) {
        var fl = 22 + Math.random() * 26;
        var grd = ctx.createLinearGradient(0, -4, 0, -4 + fl);
        grd.addColorStop(0, 'rgba(255,255,255,.95)');
        grd.addColorStop(0.35, 'rgba(95,243,255,.9)');
        grd.addColorStop(1, 'rgba(255,79,154,0)');
        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.moveTo(e * 34 - 6, -3); ctx.lineTo(e * 34 + 6, -3); ctx.lineTo(e * 34, -3 + fl); ctx.closePath(); ctx.fill();
      }
    }
    // 하부 네온 라인
    ctx.strokeStyle = drifting ? '#ff4f9a' : 'rgba(95,243,255,.75)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-80, -8); ctx.lineTo(-40, -4); ctx.lineTo(40, -4); ctx.lineTo(80, -8); ctx.stroke();
    ctx.restore();
  }

  function drawFx() {
    // 파티클
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      var a = clamp(p.life / p.max, 0, 1);
      if (p.kind === 'smoke') {
        ctx.fillStyle = 'rgba(' + p.col + ',' + (a * 0.30).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 6.283); ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(' + p.col + ',' + a.toFixed(3) + ')';
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
    }
    // 부유 텍스트
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (var j = 0; j < floaters.length; j++) {
      var f = floaters[j];
      var al = clamp(f.life / 0.4, 0, 1);
      ctx.globalAlpha = al;
      ctx.font = f.size + 'px Jua, "Noto Sans KR", sans-serif';
      ctx.lineWidth = Math.max(3, f.size * 0.16);
      ctx.strokeStyle = 'rgba(8,8,30,.85)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }

  function drawSpeedLines() {
    var b = boostTime > 0 ? 1 : 0;
    if (!b && speedPct < 0.9) return;
    var amt = b ? 1 : clamp((speedPct - 0.9) / 0.1, 0, 1) * 0.35;
    var cx = 480, cy = HORIZON + 30;
    ctx.save();
    ctx.strokeStyle = 'rgba(210,245,255,' + (0.28 * amt).toFixed(3) + ')';
    ctx.lineWidth = 2;
    for (var i = 0; i < 26; i++) {
      var ang = (i / 26) * 6.283 + 0.13;
      var r1 = 330 + ((i * 53) % 90) + (timeAbs * 600 + i * 37) % 140;
      var r2 = r1 + 130 + (i % 4) * 30;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1 * 0.62);
      ctx.lineTo(cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2 * 0.62);
      ctx.stroke();
    }
    ctx.restore();
  }

  function render(dt) {
    timeAbs += dt;
    if (state !== 'paused' && state !== 'result') {
      var segIdx = clamp(Math.floor(z / SEG), 0, track.n - 2);
      var tf = FOCAL0 + speedPct * 22 + (boostTime > 0 ? 38 : 0);
      focalCur += (tf - focalCur) * Math.min(1, dt * 4);
    }
    updateCam();

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#04061a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr * viewS, 0, 0, dpr * viewS, dpr * viewOx, dpr * viewOy);

    ctx.save();
    if (shake > 0 && state !== 'result') {
      ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    }

    drawSky();
    drawRoad();

    // 근경 어둡게(깊이감·HUD 가독성)
    var fg = ctx.createLinearGradient(0, 330, 0, DH);
    fg.addColorStop(0, 'rgba(3,4,14,0)');
    fg.addColorStop(1, 'rgba(3,4,14,.55)');
    ctx.fillStyle = fg;
    ctx.fillRect(0, 330, DW, DH - 330);

    // 교통 차량 (먼 곳부터)
    if (state !== 'title') {
      for (var i = traffic.length - 1; i >= 0; i--) {
        var c = traffic[i];
        if (c.z < z - 0.4) continue;
        if (c.z > z + 9) continue;
        drawTrafficCar(c);
      }
      drawGhost();
    }

    drawSpeedLines();
    drawFx();
    drawPlayerCar();
    ctx.restore();

    // 화면 플래시
    $('flash').style.opacity = flash > 0 ? Math.min(0.5, flash * 1.8).toFixed(2) : '0';
  }

  /* ── HUD ─────────────────────────────────────────────────── */
  var el = {
    score: $('hScore'), timeBar: $('timeBar'), timeNum: $('timeNum'), speed: $('hSpeed'),
    combo: $('hCombo'), pips: $('hPips').children, boost: $('hBoost'), ghost: $('hGhost'),
    btnSound: $('btnSound'), count: $('countMsg'), toast: $('toast')
  };
  var hudCache = {};
  function setText(node, key, val) { if (hudCache[key] !== val) { hudCache[key] = val; node.textContent = val; } }
  function updateHudStatic() {
    el.btnSound.textContent = Sfx.isOn() ? '🔊' : '🔇';
    el.timeBar.classList.remove('danger');
    el.timeBar.style.width = '100%';
    el.timeNum.textContent = DURATION.toFixed(1);
    el.speed.textContent = '0';
    el.combo.textContent = '';
    el.boost.style.width = '0%';
    el.ghost.textContent = '';
    for (var i = 0; i < 3; i++) el.pips[i].className = '';
    hudCache = {};
  }
  function updateHud() {
    if (state !== 'play' && state !== 'countdown' && state !== 'paused') return;
    setText(el.score, 'score', comma(Math.floor(score)));
    var tl = Math.max(0, timeLeft);
    setText(el.timeNum, 'time', tl.toFixed(1));
    var tw = (tl / DURATION * 100).toFixed(1) + '%';
    if (hudCache.tw !== tw) { hudCache.tw = tw; el.timeBar.style.width = tw; }
    var dg = tl <= 10;
    if (hudCache.dg !== dg) { hudCache.dg = dg; el.timeBar.classList.toggle('danger', dg); }
    setText(el.speed, 'speed', String(Math.round(speedPct * KMH_SCALE)));
    var ct = combo >= 1 ? ('콤보 ' + combo + ' · ×' + comboMult().toFixed(1)) : '';
    setText(el.combo, 'combo', ct);
    var tier = 0;
    if (drifting) { tier = driftTime >= 1.8 ? 3 : driftTime >= 1.0 ? 2 : (driftTime >= 0.35 ? 1 : 0); }
    if (hudCache.tier !== tier) {
      hudCache.tier = tier;
      for (var i = 0; i < 3; i++) el.pips[i].className = i < tier ? ('on' + tier) : '';
    }
    var bw = (clamp(boostTime / 2.0, 0, 1) * 100).toFixed(0) + '%';
    if (hudCache.bw !== bw) { hudCache.bw = bw; el.boost.style.width = bw; }
    var gt = '';
    if (state === 'play' && ghost) {
      var g = ghostAt(elapsed);
      if (g) {
        var d = Math.round(g.m - meters);
        gt = '👻 최고 기록 ' + (d >= 0 ? '+' : '') + d + 'm';
      }
    }
    setText(el.ghost, 'ghost', gt);
  }

  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.toast.classList.remove('show'); }, 1900);
  }

  function shareText() {
    var g = gradeOf(Math.floor(score));
    return '🌃 한강 네온 드리프트 · ' + (mode === 'daily' ? '오늘의 코스' : '자유 질주') + '\n' +
      '🏁 ' + comma(Math.floor(score)) + '점 · 등급 ' + g.g + ' ' + g.title + '\n' +
      '📏 ' + (meters / 1000).toFixed(2) + 'km · 🔥 최대 ' + maxCombo + '콤보 · 💨 아슬아슬 추월 ' + nearMissCount + '번\n' +
      '👉 ' + SHARE_URL;
  }
  function copyResult() {
    var text = shareText();
    function ok() { toast('📋 결과를 클립보드에 복사했어요!'); }
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        var done = document.execCommand('copy');
        ta.remove();
        if (done) ok(); else toast('결과를 복사하지 못했어요');
      } catch (e) { toast('결과를 복사하지 못했어요'); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(ok, fallback);
    } else fallback();
  }

  /* ── 메인 루프 ───────────────────────────────────────────── */
  function update(dt) {
    timeAbs += 0;
    if (state === 'title') { updateAttract(dt); return; }
    if (state === 'paused' || state === 'result') return;

    if (state === 'countdown') {
      countdownT -= dt;
      var idx = Math.ceil(countdownT / cdStep);
      var label = idx >= 4 ? '3' : idx === 3 ? '2' : idx === 2 ? '1' : 'GO!';
      if (label !== lastCdLabel) {
        lastCdLabel = label;
        showCount(label);
        Sfx.play(label === 'GO!' ? 'go' : 'beep');
      }
      if (countdownT <= 0) {
        state = 'play';
        goT = 0.5;
        elapsed = 0; lastSec = -1;
        Sfx.updateEngine(speedPct, 0, 0, true);
        syncAppClass();
      }
      return;
    }

    if (state === 'play') {
      if (goT > 0) { goT -= dt; if (goT <= 0) hideCount(); }
      simulate(dt);
      if (state === 'play') {
        Sfx.updateEngine(speedPct, drifting ? 1 : 0, boostTime > 0 ? 1 : 0, true);
      }
    }
  }

  var lastT = 0;
  function frame(now) {
    if (!lastT) lastT = now;
    var dt = (now - lastT) / 1000;
    lastT = now;
    if (dt > 0.05) dt = 0.05;
    if (dt < 0) dt = 0;
    update(dt);
    render(dt);
    updateHud();
    requestAnimationFrame(frame);
  }

  /* ── 입력 바인딩 ─────────────────────────────────────────── */
  function onKey(e, down) {
    var k = e.key;
    if (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown' || k === ' ') {
      e.preventDefault();
    }
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') input.keyL = down;
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') input.keyR = down;
    else if (k === ' ' || k === 'Shift') {
      input.keyD = down;
      if (down && (state === 'play' || state === 'countdown')) Sfx.unlock();
    }
  }
  document.addEventListener('keydown', function (e) {
    if (e.repeat) { onKey(e, true); return; }
    onKey(e, true);
    if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
      if (state === 'play') pauseGame(); else if (state === 'paused') resumeGame();
    } else if (e.key === 'Enter') {
      if (state === 'title') startGame('daily');
      else if (state === 'result') startGame(mode || 'daily');
      else if (state === 'paused') resumeGame();
    }
  });
  document.addEventListener('keyup', function (e) { onKey(e, false); });
  window.addEventListener('blur', function () { input.keyL = input.keyR = input.keyD = false; });

  function pressBtn(elm, key) {
    var pid = null;
    elm.addEventListener('pointerdown', function (e) {
      e.preventDefault(); e.stopPropagation();
      pid = e.pointerId;
      try { elm.setPointerCapture(pid); } catch (x) {}
      input[key] = true; elm.classList.add('down');
      Sfx.unlock();
    });
    function up(e) {
      if (pid !== null && e.pointerId !== pid) return;
      pid = null; input[key] = false; elm.classList.remove('down');
    }
    elm.addEventListener('pointerup', up);
    elm.addEventListener('pointercancel', up);
    elm.addEventListener('lostpointercapture', up);
  }
  pressBtn($('tLeft'), 'btnL');
  pressBtn($('tRight'), 'btnR');
  pressBtn($('tDrift'), 'btnD');

  // 화면 좌우 탭으로 조향
  function syncPointers() {
    var l = false, r = false;
    for (var id in pointers) { if (pointers[id] === 'L') l = true; else r = true; }
    input.ptrL = l; input.ptrR = r;
  }
  canvas.addEventListener('pointerdown', function (e) {
    if (state !== 'play' && state !== 'countdown') return;
    Sfx.unlock();
    var rect = canvas.getBoundingClientRect();
    var side = (e.clientX - rect.left) < rect.width / 2 ? 'L' : 'R';
    pointers[e.pointerId] = side;
    try { canvas.setPointerCapture(e.pointerId); } catch (x) {}
    syncPointers();
  });
  canvas.addEventListener('pointermove', function (e) {
    if (pointers[e.pointerId] === undefined) return;
    var rect = canvas.getBoundingClientRect();
    var side = (e.clientX - rect.left) < rect.width / 2 ? 'L' : 'R';
    if (pointers[e.pointerId] !== side) { pointers[e.pointerId] = side; syncPointers(); }
  });
  function upPtr(e) {
    if (pointers[e.pointerId] === undefined) return;
    delete pointers[e.pointerId]; syncPointers();
  }
  canvas.addEventListener('pointerup', upPtr);
  canvas.addEventListener('pointercancel', upPtr);
  canvas.addEventListener('lostpointercapture', upPtr);

  document.addEventListener('touchstart', function () {
    if (!isTouch) { isTouch = true; syncAppClass(); }
  }, { passive: true });

  $('btnDaily').addEventListener('click', function () { Sfx.play('click'); startGame('daily'); });
  $('btnFree').addEventListener('click', function () { Sfx.play('click'); startGame('free'); });
  $('btnRetry').addEventListener('click', function () { Sfx.play('click'); startGame(mode || 'daily'); });
  $('btnHome').addEventListener('click', function () { Sfx.play('click'); showTitle(); });
  $('btnCopy').addEventListener('click', function () { Sfx.play('click'); copyResult(); });
  $('btnPause').addEventListener('click', function () { Sfx.play('click'); if (state === 'play') pauseGame(); });
  $('btnSound').addEventListener('click', function () {
    var on = Sfx.toggle();
    el.btnSound.textContent = on ? '🔊' : '🔇';
    if (on) { Sfx.play('click'); if (state === 'play' || state === 'countdown') Sfx.bgmStart(); }
  });
  $('btnResume').addEventListener('click', function () { Sfx.play('click'); resumeGame(); });
  $('btnRestart').addEventListener('click', function () { Sfx.play('click'); startGame(mode || 'daily'); });
  $('btnQuit').addEventListener('click', function () { Sfx.play('click'); showTitle(); });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden && state === 'play') pauseGame();
  });

  /* ── 초기화 ──────────────────────────────────────────────── */
  isTouch = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  if (QS.get('touch') === '1') isTouch = true;
  fit();
  refreshBestLabels();
  el.btnSound.textContent = Sfx.isOn() ? '🔊' : '🔇';
  showTitle();
  requestAnimationFrame(frame);

  /* ── 디버그 훅 (?nddebug=1) ───────────────────────────────── */
  if (DEBUG) {
    window.__nd = {
      get: function () {
        return {
          state: state, mode: mode, timeLeft: +timeLeft.toFixed(2), elapsed: +elapsed.toFixed(2),
          score: Math.floor(score), meters: Math.round(meters), speedPct: +speedPct.toFixed(3),
          kmh: Math.round(speedPct * KMH_SCALE), playerX: +playerX.toFixed(3), combo: combo, mult: +comboMult().toFixed(2),
          maxCombo: maxCombo, nearMiss: nearMissCount, drifts: driftCount, boosts: boostCount,
          drifting: drifting, driftTime: +driftTime.toFixed(2), boostTime: +boostTime.toFixed(2),
          maxKmh: Math.round(maxKmh), ghost: !!(ghost && ghost.length), ghostSamples: ghostSamples.length,
          particles: particles.length, floaters: floaters.length, errors: window.__ndErrors.slice(),
          touch: isTouch, tiny: tiny, viewport: [vw, vh, dpr],
          bestDaily: loadBest('daily') ? loadBest('daily').score : null,
          bestFree: loadBest('free') ? loadBest('free').score : null
        };
      },
      start: startGame,
      title: showTitle,
      pause: pauseGame,
      resume: resumeGame,
      bot: function (v) { botOn = !!v; },
      setTime: function (s) { timeLeft = s; },
      collide: function () { collide(); },
      nearTest: function () {
        for (var i = 0; i < traffic.length; i++) {
          var c = traffic[i];
          if (!c.passed && c.z > z + 0.35 && c.z < z + 1.8) {
            playerX = clamp(c.x + 0.40, -0.95, 0.95);
            return +(c.z - z).toFixed(2);
          }
        }
        return -1;
      },
      loc: function () { return location.href; }
    };
  }
})();
