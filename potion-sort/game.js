/* ==========================================================================
   물약 연구소 정렬 — Potion Lab Sort
   쉬는시간 오락실 (smile-willow.tistory.com)
   빌드 없는 단일 JS. 워터 소트 퍼즐 + 역산 셔플 생성기 + 솔버 검증.
   ========================================================================== */
(function () {
  'use strict';

  /* ────────────────────────────────────────────────────────────
     0. 기본 상수
     ──────────────────────────────────────────────────────────── */
  var CAP = 4;                               // 시험관 하나에 들어가는 물약 칸 수
  var STORE_KEY = 'potionSort.v1';
  var AVG_GAP = 0.30;                        // 시험관 폭 대비 간격

  var PALETTE = [                            // 서로 잘 구분되는 10색
    { hex: '#ff5470', name: '장미' },
    { hex: '#ffb020', name: '호박' },
    { hex: '#ffe14d', name: '레몬' },
    { hex: '#67e05a', name: '라임' },
    { hex: '#25cfa8', name: '민트' },
    { hex: '#3d8bff', name: '쪽빛' },
    { hex: '#a05cff', name: '보라' },
    { hex: '#ff77c8', name: '분홍' },
    { hex: '#b07a4a', name: '진흙' }
  ];

  /* ────────────────────────────────────────────────────────────
     1. 유틸
     ──────────────────────────────────────────────────────────── */
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function $(id) { return document.getElementById(id); }
  function deep(a) { return a.map(function (t) { return t.slice(); }); }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffleIn(arr, rnd) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  // hex → 밝기 조절 (amt -1..1)
  function shade(hex, amt) {
    var n = parseInt(hex.slice(1), 16);
    var r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    if (amt >= 0) { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
    else { r *= (1 + amt); g *= (1 + amt); b *= (1 + amt); }
    return 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')';
  }
  var gradCache = {};
  function liquidGradient(cid) {
    if (gradCache[cid]) return gradCache[cid];
    var h = PALETTE[cid].hex;
    var g = 'linear-gradient(94deg,' +
      shade(h, -0.36) + ' 0%,' +
      shade(h, -0.05) + ' 15%,' +
      shade(h, 0.26) + ' 33%,' +
      shade(h, 0.04) + ' 56%,' +
      shade(h, -0.14) + ' 82%,' +
      shade(h, -0.34) + ' 100%)';
    gradCache[cid] = g;
    return g;
  }
  function solidGradient(cid) {
    var h = PALETTE[cid].hex;
    return 'linear-gradient(180deg,' + shade(h, 0.34) + ' 0%,' + shade(h, -0.06) + ' 44%,' + shade(h, -0.22) + ' 100%)';
  }

  /* ────────────────────────────────────────────────────────────
     2. 규칙
     ──────────────────────────────────────────────────────────── */
  function topRun(t) {
    if (!t.length) return 0;
    var c = t[t.length - 1], n = 0;
    for (var i = t.length - 1; i >= 0 && t[i] === c; i--) n++;
    return n;
  }
  function isComplete(t) {
    if (t.length !== CAP) return false;
    for (var i = 1; i < t.length; i++) if (t[i] !== t[0]) return false;
    return true;
  }
  // 부을 수 있는 칸 수 (0이면 불가)
  function pourCount(tubes, a, b) {
    if (a === b) return 0;
    var A = tubes[a], B = tubes[b];
    if (!A || !B) return 0;
    if (!A.length || B.length >= CAP) return 0;
    var c = A[A.length - 1];
    if (B.length && B[B.length - 1] !== c) return 0;
    if (isComplete(A)) return 0;
    return Math.min(topRun(A), CAP - B.length);
  }
  function isSolved(tubes) {
    for (var i = 0; i < tubes.length; i++) {
      var t = tubes[i];
      if (!t.length) continue;
      if (!isComplete(t)) return false;
    }
    return true;
  }
  function stateKey(tubes) {
    var arr = [];
    for (var i = 0; i < tubes.length; i++) arr.push(tubes[i].join(','));
    arr.sort();
    return arr.join('|');
  }

  /* ────────────────────────────────────────────────────────────
     3. 스테이지 난이도 · 생성기
     ──────────────────────────────────────────────────────────── */
  function stageConfig(n) {
    var colors;
    if (n <= 2) colors = 3;
    else if (n <= 4) colors = 4;
    else if (n <= 6) colors = 5;
    else if (n <= 8) colors = 6;
    else if (n <= 10) colors = 7;
    else if (n <= 14) colors = 8;
    else colors = 9;
    return { colors: colors };
  }

  /* 같은 색 4칸을 한 시험관에 담아 둔 '완성된 상태'에서 출발해,
     물약을 무작위로 나눠 담고 → 솔버로 실제로 풀리는지 확인한 판만 채택한다.
     씨앗이 스테이지 번호에서 나오므로 같은 스테이지는 언제나 같은 판이 나온다. */
  function dealRandom(colors, rnd, colorIds) {
    var pool = [], c, q, i;
    for (c = 0; c < colors; c++) {
      for (q = 0; q < CAP; q++) pool.push(colorIds[c]);
    }
    shuffleIn(pool, rnd);
    var tubes = [];
    for (i = 0; i < colors; i++) tubes.push(pool.slice(i * CAP, i * CAP + CAP));
    tubes.push([], []);
    return tubes;
  }

  function looksInteresting(tubes, colors) {
    var mixed = 0, boundaries = 0, complete = 0;
    for (var i = 0; i < tubes.length; i++) {
      var t = tubes[i];
      if (!t.length) continue;
      var diff = 0;
      for (var j = 1; j < t.length; j++) if (t[j] !== t[j - 1]) { diff++; boundaries++; }
      if (diff > 0) mixed++;
      if (isComplete(t)) complete++;
    }
    if (complete > 0) return false;          // 이미 완성된 시험관이 있으면 쉽다
    if (mixed < Math.ceil(colors * 0.6)) return false;
    if (boundaries < colors) return false;
    return true;
  }

  function replaySolution(tubes, solution) {
    var t = deep(tubes);
    for (var i = 0; i < solution.length; i++) {
      var a = solution[i][0], b = solution[i][1];
      var n = pourCount(t, a, b);
      if (!n) return false;
      for (var q = 0; q < n; q++) t[b].push(t[a].pop());
    }
    return isSolved(t);
  }

  function makeStage(stage) {
    var cfg = stageConfig(stage);
    var minMoves = clamp(cfg.colors * 2 + 3, 9, 30);
    var seedBase = (stage * 2654435761) >>> 0;
    var fallback = null;

    for (var attempt = 0; attempt < 90; attempt++) {
      var rnd = mulberry32((seedBase ^ Math.imul(attempt + 1, 0x9E3779B1) ^ 0x5BF03635) >>> 0);
      var ids = [], i;
      for (i = 0; i < PALETTE.length; i++) ids.push(i);
      shuffleIn(ids, rnd);
      var colorIds = ids.slice(0, cfg.colors);

      var tubes = dealRandom(cfg.colors, rnd, colorIds);
      if (!looksInteresting(tubes, cfg.colors)) continue;

      var sol = solvePuzzle(tubes, 90000);
      if (!sol || !sol.length) continue;
      if (!replaySolution(tubes, sol)) continue;

      var cand = { tubes: tubes, colors: colorIds, solution: sol, steps: sol.length };
      if (!fallback) fallback = cand;
      if (sol.length >= minMoves) return cand;
    }
    if (fallback) return fallback;

    // 마지막 안전망: 아주 작은 판을 반드시 풀리는 것으로
    var simple = [[0, 1, 2, 0], [1, 2, 0, 1], [2, 0, 1, 2], [], []];
    var s2 = solvePuzzle(simple, 40000) || [];
    return { tubes: simple, colors: [0, 1, 2], solution: s2, steps: s2.length };
  }

  /* 깊이 우선 탐색 솔버 — 생성된 판의 검증과 테스트용 */
  function solvePuzzle(tubes, nodeLimit) {
    nodeLimit = nodeLimit || 200000;
    if (isSolved(tubes)) return [];
    var seen = new Set();
    var nodes = 0;
    var best = null;

    function movesOf(ts) {
      var list = [];
      for (var a = 0; a < ts.length; a++) {
        if (!ts[a].length) continue;
        for (var b = 0; b < ts.length; b++) {
          if (a === b) continue;
          var n = pourCount(ts, a, b);
          if (!n) continue;
          if (!ts[b].length && n === ts[a].length) continue; // 빈 곳으로 통째 이동은 무의미
          var score = 0;
          if (ts[b].length) score += 4;
          if (ts[b].length + n === CAP) score += 7;
          if (n === ts[a].length) score += 4;
          if (!ts[b].length) score -= 3;
          list.push({ a: a, b: b, n: n, s: score });
        }
      }
      list.sort(function (x, y) { return y.s - x.s; });
      return list;
    }

    function apply(ts, m) {
      var nt = ts.map(function (t) { return t.slice(); });
      for (var q = 0; q < m.n; q++) nt[m.b].push(nt[m.a].pop());
      return nt;
    }

    var stack = [{ t: tubes, path: [] }];
    while (stack.length) {
      var node = stack.pop();
      if (++nodes > nodeLimit) break;
      var ms = movesOf(node.t);
      for (var i = 0; i < ms.length; i++) {
        var m = ms[i];
        var nt = apply(node.t, m);
        var k = stateKey(nt);
        if (seen.has(k)) continue;
        seen.add(k);
        var path = node.path.concat([[m.a, m.b]]);
        if (isSolved(nt)) return path;
        if (path.length > 260) continue;
        stack.push({ t: nt, path: path });
      }
    }
    return best;
  }

  /* ────────────────────────────────────────────────────────────
     4. 사운드 (Web Audio 합성)
     ──────────────────────────────────────────────────────────── */
  var Sfx = (function () {
    var ctx = null, master = null, muted = false, unlocked = false;

    function ensure() {
      if (ctx) return ctx;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = muted ? 0 : 0.42;
        master.connect(ctx.destination);
      } catch (e) { ctx = null; }
      return ctx;
    }
    function unlock() {
      var c = ensure();
      if (!c) return;
      if (c.state === 'suspended') { try { c.resume(); } catch (e) {} }
      unlocked = true;
    }
    function tone(o) {
      var c = ensure(); if (!c || muted) return;
      var t0 = c.currentTime + (o.delay || 0);
      var osc = c.createOscillator();
      var g = c.createGain();
      osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(o.freq, t0);
      if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t0 + o.dur);
      var v = o.gain == null ? 0.16 : o.gain;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(v, t0 + Math.min(0.02, o.dur * 0.25));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
      osc.connect(g); g.connect(master);
      osc.start(t0); osc.stop(t0 + o.dur + 0.03);
    }
    function noise(o) {
      var c = ensure(); if (!c || muted) return;
      var dur = o.dur || 0.3;
      var t0 = c.currentTime + (o.delay || 0);
      var len = Math.max(1, Math.floor(c.sampleRate * dur));
      var buf = c.createBuffer(1, len, c.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      var src = c.createBufferSource(); src.buffer = buf;
      var flt = c.createBiquadFilter();
      flt.type = o.type || 'bandpass';
      flt.frequency.setValueAtTime(o.freq || 1200, t0);
      if (o.to) flt.frequency.exponentialRampToValueAtTime(Math.max(60, o.to), t0 + dur);
      flt.Q.value = o.q || 1.2;
      var g = c.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(o.gain || 0.1, t0 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(flt); flt.connect(g); g.connect(master);
      src.start(t0); src.stop(t0 + dur + 0.02);
    }

    return {
      unlock: unlock,
      isMuted: function () { return muted; },
      setMuted: function (m) {
        muted = !!m;
        if (master) master.gain.value = muted ? 0 : 0.42;
      },
      pick: function () { tone({ freq: 620, to: 880, dur: 0.10, type: 'triangle', gain: 0.10 }); },
      deselect: function () { tone({ freq: 520, to: 360, dur: 0.09, type: 'triangle', gain: 0.07 }); },
      pour: function (dur) {
        var d = clamp(dur || 0.4, 0.2, 0.9);
        noise({ dur: d, freq: 1500, to: 420, gain: 0.075, q: 0.9 });
        tone({ freq: 300, to: 180, dur: d * 0.8, type: 'sine', gain: 0.05 });
      },
      bubble: function () {
        tone({ freq: 240, to: 520, dur: 0.14, type: 'sine', gain: 0.06, delay: 0.02 });
      },
      invalid: function () {
        tone({ freq: 190, to: 130, dur: 0.16, type: 'square', gain: 0.05 });
      },
      complete: function () {
        var notes = [784, 988, 1319];
        for (var i = 0; i < notes.length; i++) {
          tone({ freq: notes[i], dur: 0.24, type: 'triangle', gain: 0.10, delay: i * 0.07 });
        }
      },
      undo: function () { tone({ freq: 520, to: 300, dur: 0.16, type: 'sine', gain: 0.08 }); },
      click: function () { tone({ freq: 440, to: 520, dur: 0.05, type: 'sine', gain: 0.05 }); },
      clear: function () {
        var notes = [523, 659, 784, 1046, 1318];
        for (var i = 0; i < notes.length; i++) {
          tone({ freq: notes[i], dur: 0.42, type: 'triangle', gain: 0.09, delay: i * 0.085 });
        }
        noise({ dur: 0.7, freq: 2600, to: 700, gain: 0.04, delay: 0.12, type: 'highpass' });
      }
    };
  })();

  /* ────────────────────────────────────────────────────────────
     5. 게임 상태
     ──────────────────────────────────────────────────────────── */
  var G = {
    stage: 1,
    maxStage: 1,
    best: {},          // stage → 최소 이동 수
    muted: false,
    tubes: [],
    colors: [],
    puzzle: null,      // 이번 스테이지의 시작 배치(다시하기용)
    solution: [],
    moves: 0,
    history: [],
    extraUsed: false,
    selected: -1,
    busy: false,
    cleared: false,
    started: false
  };

  var els = {
    board: null, boardWrap: null, hudStage: null, hudMoves: null, hudBest: null,
    hudColorCount: null, hudColors: null, toast: null, fly: null, fx: null,
    titleScreen: null, clearScreen: null, stageScreen: null, stageGrid: null
  };
  var tubeEls = [];
  var toastTimer = null;

  /* 저장 */
  function loadSave() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return;
      var s = JSON.parse(raw);
      if (typeof s.stage === 'number' && s.stage >= 1) G.stage = Math.floor(s.stage);
      if (typeof s.maxStage === 'number' && s.maxStage >= 1) G.maxStage = Math.floor(s.maxStage);
      if (s.best && typeof s.best === 'object') G.best = s.best;
      if (typeof s.muted === 'boolean') G.muted = s.muted;
    } catch (e) {}
  }
  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        stage: G.stage, maxStage: G.maxStage, best: G.best, muted: G.muted
      }));
    } catch (e) {}
  }

  /* ────────────────────────────────────────────────────────────
     6. 시험관 렌더링
     ──────────────────────────────────────────────────────────── */
  function createTubeEl(i) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'tube';
    b.dataset.i = String(i);
    b.setAttribute('aria-label', '시험관 ' + (i + 1));
    b.innerHTML =
      '<div class="glass">' +
        '<div class="liquidWrap"></div>' +
        '<i class="shine"></i><i class="shineR"></i>' +
      '</div>' +
      '<div class="rim"></div><div class="cork"></div>';
    b.addEventListener('pointerdown', onTubeDown);
    return b;
  }

  // levels: [{c, a}] 아래에서 위로, a = 0..1
  function setLiquid(el, levels) {
    var wrap = el.querySelector('.liquidWrap');
    if (!wrap) return;
    var kids = wrap.children;
    while (kids.length > levels.length) wrap.removeChild(wrap.lastElementChild);
    for (var i = 0; i < levels.length; i++) {
      var lv = levels[i];
      var d = kids[i];
      if (!d) {
        d = document.createElement('div');
        d.className = 'layer';
        wrap.appendChild(d);
      }
      if (d._c !== lv.c) {
        d.style.background = liquidGradient(lv.c);
        d._c = lv.c;
      }
      d.style.bottom = (i * 25) + '%';
      var h = lv.a > 0.02 ? (lv.a * 25 + 0.45) : 0;
      d.style.height = h + '%';
      if (i === levels.length - 1) d.classList.add('top');
      else d.classList.remove('top');
    }
  }
  function paintTubeFromState(el, units) {
    var levels = [];
    for (var i = 0; i < units.length; i++) levels.push({ c: units[i], a: 1 });
    setLiquid(el, levels);
    el.classList.toggle('done', isComplete(units));
  }

  function buildBoard() {
    els.board.innerHTML = '';
    tubeEls = [];
    for (var i = 0; i < G.tubes.length; i++) {
      var el = createTubeEl(i);
      tubeEls.push(el);
      els.board.appendChild(el);
    }
    paintAll();
  }
  function paintAll() {
    for (var i = 0; i < tubeEls.length; i++) {
      if (G.tubes[i]) paintTubeFromState(tubeEls[i], G.tubes[i]);
    }
  }
  function refreshSelection() {
    for (var i = 0; i < tubeEls.length; i++) {
      tubeEls[i].classList.toggle('selected', i === G.selected);
    }
  }

  /* ────────────────────────────────────────────────────────────
     7. 레이아웃 (뷰포트에 맞춰 시험관 크기 결정)
     ──────────────────────────────────────────────────────────── */
  function layout() {
    if (!els.boardWrap) return;
    var W = els.boardWrap.clientWidth - 6;
    var H = els.boardWrap.clientHeight - 6;
    var n = Math.max(1, G.tubes.length);
    if (W <= 0 || H <= 0) return;

    var best = null;
    for (var rows = 1; rows <= Math.min(4, n); rows++) {
      var cols = Math.ceil(n / rows);
      var gapX = 18, gapY = 26;
      var hRoom = H - rows * 18;                  // 시험관 입구 돌출 · 바닥 그림자 여유
      var twW = (W - (cols - 1) * gapX) / cols;
      var twH = (hRoom - (rows - 1) * gapY) / rows / 3.45;
      var tw = Math.min(twW, twH, 106);
      if (tw > 18 && (!best || tw > best.tw)) best = { tw: tw, rows: rows };
    }
    if (!best) best = { tw: 30, rows: 1 };

    var gx = clamp(best.tw * AVG_GAP, 7, 24);
    var gy = clamp(best.tw * 0.42, 14, 34);
    var cols2 = Math.ceil(n / best.rows);
    var hRoom2 = H - best.rows * 18;
    var tw2 = Math.min(best.tw, (W - (cols2 - 1) * gx) / cols2, (hRoom2 - (best.rows - 1) * gy) / best.rows / 3.45, 106);
    if (!(tw2 > 18)) tw2 = 18;
    gx = clamp(tw2 * AVG_GAP, 6, 24);
    gy = clamp(tw2 * 0.42, 12, 34);
    var root = document.documentElement;
    root.style.setProperty('--tw', tw2.toFixed(1) + 'px');
    root.style.setProperty('--th', (tw2 * 3.45).toFixed(1) + 'px');
    root.style.setProperty('--gapx', gx.toFixed(1) + 'px');
    root.style.setProperty('--gapy', gy.toFixed(1) + 'px');
    // 한 줄에 정확히 cols2 개만 놓이게 폭을 묶어 줄을 고르게 나눈다
    els.board.style.maxWidth = (cols2 * tw2 + (cols2 - 1) * gx + 2).toFixed(1) + 'px';

    // 선반(작업대) 선을 시험관 바닥에 맞춘다
    var maxBottom = 0;
    for (var k = 0; k < tubeEls.length; k++) {
      var rb = tubeEls[k].getBoundingClientRect();
      if (rb.bottom > maxBottom) maxBottom = rb.bottom;
    }
    if (maxBottom > 0) {
      var shelf = window.innerHeight - maxBottom - 2;
      root.style.setProperty('--shelf', Math.max(4, shelf).toFixed(0) + 'px');
    }
  }

  /* ────────────────────────────────────────────────────────────
     8. HUD · 토스트 · 파티클
     ──────────────────────────────────────────────────────────── */
  function updateHud(pop) {
    els.hudStage.textContent = G.stage;
    els.hudMoves.textContent = G.moves;
    if (G.best[G.stage] != null) els.hudBest.textContent = G.best[G.stage];
    else els.hudBest.textContent = '-';
    if (els.hudColorCount) els.hudColorCount.textContent = G.colors.length;
    if (pop) {
      var chip = els.hudMoves.parentNode;
      chip.classList.remove('pop');
      void chip.offsetWidth;
      chip.classList.add('pop');
    }
    var undoBtn = $('btnUndo');
    if (undoBtn) undoBtn.disabled = G.history.length === 0 || G.busy || G.cleared;
    var addBtn = $('btnAddTube');
    if (addBtn) {
      addBtn.disabled = G.extraUsed || G.busy || G.cleared;
      addBtn.classList.toggle('used', G.extraUsed);
    }
  }

  function toast(msg) {
    if (!els.toast) return;
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.classList.remove('show'); }, 1600);
  }

  function burst(x, y, count, color) {
    for (var i = 0; i < count; i++) {
      var s = document.createElement('i');
      s.className = 'spark';
      var size = 4 + Math.random() * 7;
      s.style.width = size + 'px';
      s.style.height = size + 'px';
      s.style.left = x + 'px';
      s.style.top = y + 'px';
      s.style.background = 'radial-gradient(circle,#fffbe8 0%,' + (color || '#ffd76a') + ' 45%,rgba(255,180,60,0) 72%)';
      els.fx.appendChild(s);
      var ang = Math.random() * Math.PI * 2;
      var dist = 26 + Math.random() * 74;
      var dx = Math.cos(ang) * dist;
      var dy = Math.sin(ang) * dist - 22;
      var dur = 520 + Math.random() * 520;
      try {
        var a = s.animate([
          { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
          { transform: 'translate(calc(-50% + ' + dx + 'px),calc(-50% + ' + dy + 'px)) scale(.2)', opacity: 0 }
        ], { duration: dur, easing: 'cubic-bezier(.2,.7,.4,1)' });
        a.onfinish = (function (node) { return function () { if (node.parentNode) node.parentNode.removeChild(node); }; })(s);
      } catch (e) {
        setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, dur);
      }
    }
  }

  function tubeCenter(el) {
    var r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top, r: r };
  }

  /* ────────────────────────────────────────────────────────────
     9. 입력 · 이동
     ──────────────────────────────────────────────────────────── */
  function onTubeDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    var el = e.currentTarget;
    var i = parseInt(el.dataset.i, 10);
    if (isNaN(i)) return;
    e.preventDefault();
    Sfx.unlock();
    tapTube(i);
  }

  function tapTube(i) {
    if (G.busy || G.cleared || !G.started) return;
    var t = G.tubes[i];
    if (!t) return;

    if (G.selected === -1) {
      if (!t.length) { shake(i); Sfx.invalid(); return; }
      if (isComplete(t)) { shake(i); toast('이미 완성된 물약이에요'); Sfx.invalid(); return; }
      G.selected = i;
      refreshSelection();
      Sfx.pick();
      return;
    }
    if (G.selected === i) {
      G.selected = -1;
      refreshSelection();
      Sfx.deselect();
      return;
    }
    var from = G.selected, to = i;
    var n = pourCount(G.tubes, from, to);
    if (n > 0) {
      refreshSelection();
      doPour(from, to, n);
      return;
    }
    // 부을 수 없음
    shake(to);
    Sfx.invalid();
    if (G.tubes[to].length && !isComplete(G.tubes[to])) {
      G.selected = to;
      refreshSelection();
    }
  }

  function shake(i) {
    var el = tubeEls[i];
    if (!el) return;
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
    setTimeout(function () { el.classList.remove('shake'); }, 420);
  }

  function pushHistory() {
    G.history.push({ tubes: deep(G.tubes), moves: G.moves, extraUsed: G.extraUsed });
    if (G.history.length > 200) G.history.shift();
  }

  function doPour(a, b, count) {
    G.busy = true;
    var color = G.tubes[a][G.tubes[a].length - 1];
    pushHistory();
    updateHud();
    animatePour(a, b, count, color).then(function () {
      for (var k = 0; k < count; k++) G.tubes[b].push(G.tubes[a].pop());
      G.moves++;
      G.selected = -1;
      G.busy = false;
      paintAll();
      refreshSelection();
      updateHud(true);
      checkProgress();
    }).catch(function (err) {
      G.busy = false;
      paintAll();
      updateHud();
      if (window.console && console.warn) console.warn('pour animation', err);
    });
  }

  /* ────────────────────────────────────────────────────────────
     10. 붓기 애니메이션
     ──────────────────────────────────────────────────────────── */
  function animatePour(a, b, count, color) {
    var elA = tubeEls[a], elB = tubeEls[b];
    if (!elA || !elB) return Promise.resolve();

    var rA = elA.getBoundingClientRect();
    var rB = elB.getBoundingClientRect();
    var w = rA.width, h = rA.height;

    // 목적지가 화면 왼쪽에 있으면 몸통은 오른쪽으로 뉘어 화면 밖으로 나가지 않게 한다
    var targetRight = (rB.left + rB.width / 2) >= (window.innerWidth * 0.5);
    var lipX = targetRight ? w * 0.90 : w * 0.10;
    var lipY = h * 0.012;
    var angle = targetRight ? 100 : -100;

    // 물줄기는 목적지 입구 바로 위에서 시작한다
    var sx = rB.left + rB.width / 2;
    var sy = rB.top - Math.max(5, h * 0.018);

    // 회전 후 가장 낮은 입구 지점을 물줄기 시작점에 맞춘다
    var rad = angle * Math.PI / 180, cs = Math.cos(rad), sn = Math.sin(rad);
    var lowest = null;
    [[0, 0], [w, 0], [w, 7], [0, 7]].forEach(function (pt) {
      var ox = pt[0] - lipX, oy = pt[1] - lipY;
      var wy = ox * sn + oy * cs;
      if (!lowest || wy > lowest.y) lowest = { x: ox * cs - oy * sn, y: wy };
    });
    var px = sx - lowest.x;
    var py = sy - lowest.y;

    var clone = elA.cloneNode(true);
    clone.removeAttribute('data-i');
    clone.classList.remove('selected');
    clone.classList.add('flying');
    clone.style.position = 'fixed';
    clone.style.left = rA.left + 'px';
    clone.style.top = rA.top + 'px';
    clone.style.width = w + 'px';
    clone.style.height = h + 'px';
    clone.style.margin = '0';
    clone.style.transformOrigin = lipX + 'px ' + lipY + 'px';
    clone.style.zIndex = '46';
    clone.style.transition = 'none';
    els.fly.appendChild(clone);

    elA.classList.add('ghost');
    elA.classList.remove('selected');

    var dx = px - (rA.left + lipX);
    var dy = py - (rA.top + lipY);

    // 1) 목적지 위로 이동 + 기울이기
    var moveAnim = clone.animate([
      { transform: 'translate(0px,0px) rotate(0deg)' },
      { transform: 'translate(' + (dx * 0.55) + 'px,' + (dy * 0.55 - Math.min(46, h * 0.14)) + 'px) rotate(' + (angle * 0.42) + 'deg)', offset: 0.62 },
      { transform: 'translate(' + dx + 'px,' + dy + 'px) rotate(' + angle + 'deg)' }
    ], { duration: 265, easing: 'cubic-bezier(.32,.86,.36,1)', fill: 'forwards' });

    // 2) 물줄기
    var srcLevels = G.tubes[a].map(function (c) { return { c: c, a: 1 }; });
    var dstBase = G.tubes[b].map(function (c) { return { c: c, a: 1 }; });

    function surfaceY() {
      var innerTop = rB.top + h * 0.045;
      var innerBottom = rB.bottom - h * 0.02;
      var total = G.tubes[b].length;
      for (var i = 0; i < dstLevels.length; i++) total += dstLevels[i].a;
      var f = clamp(total / CAP, 0, 1);
      return innerBottom - (innerBottom - innerTop) * f;
    }
    var dstLevels = [];

    var sw = Math.max(7, w * 0.20);
    var stream = document.createElement('div');
    stream.className = 'stream';
    stream.style.left = (sx - sw / 2) + 'px';
    stream.style.top = sy + 'px';
    stream.style.width = sw + 'px';
    stream.style.height = '12px';
    stream.style.background = solidGradient(color);
    stream.style.opacity = '0';
    els.fly.appendChild(stream);

    var splash = document.createElement('div');
    splash.className = 'splash';
    splash.style.width = (w * 0.5) + 'px';
    splash.style.height = (w * 0.18) + 'px';
    splash.style.opacity = '0';
    els.fly.appendChild(splash);

    var pourMs = 140 + count * 135;

    return moveAnim.finished.then(function () {
      Sfx.pour(pourMs / 1000);
      stream.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 90, fill: 'forwards' });

      var t0 = performance.now();
      return new Promise(function (resolve) {
        function frame(now) {
          var t = clamp((now - t0) / pourMs, 0, 1);
          var ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

          // 근원: 위에서부터 빠져나간다
          var remain = count * (1 - ease);
          var src2 = srcLevels.map(function (o) { return { c: o.c, a: o.a }; });
          for (var j = 0; j < count; j++) {
            var idx = src2.length - count + j;
            src2[idx].a = clamp(remain - j, 0, 1);
          }
          setLiquid(clone, src2);

          // 목적지: 아래부터 찬다
          var add = count * ease;
          dstLevels = dstBase.slice();
          for (var q = 0; q < count; q++) dstLevels.push({ c: color, a: clamp(add - q, 0, 1) });
          setLiquid(elB, dstLevels);

          var sy2 = surfaceY();
          var sh = Math.max(0, sy2 - sy);
          stream.style.height = sh + 'px';
          splash.style.left = (sx - w * 0.25) + 'px';
          splash.style.top = (sy2 - w * 0.09) + 'px';
          splash.style.opacity = String(0.35 + Math.sin(now / 60) * 0.15);

          if (t < 1) requestAnimationFrame(frame);
          else resolve();
        }
        requestAnimationFrame(frame);
      });
    }).then(function () {
      // 3) 마무리: 물줄기 사라지고 시험관 복귀
      stream.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 130, fill: 'forwards' });
      splash.animate([{ opacity: 0.5, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.9)' }], { duration: 260 });
      elB.classList.remove('slosh');
      void elB.offsetWidth;
      elB.classList.add('slosh');

      var back = clone.animate([
        { transform: 'translate(' + dx + 'px,' + dy + 'px) rotate(' + angle + 'deg)', opacity: 1 },
        { transform: 'translate(' + (dx * 0.35) + 'px,' + (dy * 0.35) + 'px) rotate(' + (angle * 0.5) + 'deg)', opacity: 1, offset: 0.55 },
        { transform: 'translate(0px,0px) rotate(0deg)', opacity: 0.15 }
      ], { duration: 200, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' });

      return back.finished.then(function () {
        if (stream.parentNode) stream.parentNode.removeChild(stream);
        if (splash.parentNode) splash.parentNode.removeChild(splash);
        if (clone.parentNode) clone.parentNode.removeChild(clone);
        elA.classList.remove('ghost');
        setTimeout(function () { elB.classList.remove('slosh'); }, 420);
      });
    });
  }

  /* ────────────────────────────────────────────────────────────
     11. 진행 · 클리어
     ──────────────────────────────────────────────────────────── */
  function checkProgress() {
    var i, newlyDone = [];
    for (i = 0; i < G.tubes.length; i++) {
      var el = tubeEls[i];
      if (!el) continue;
      var done = isComplete(G.tubes[i]);
      if (done && !el.classList.contains('done')) newlyDone.push(i);
      el.classList.toggle('done', done);
    }
    if (newlyDone.length) {
      for (i = 0; i < newlyDone.length; i++) {
        var c = tubeCenter(tubeEls[newlyDone[i]]);
        burst(c.x, c.y + 12, 16, PALETTE[G.tubes[newlyDone[i]][0]].hex);
      }
      Sfx.complete();
    }
    if (isSolved(G.tubes)) {
      G.cleared = true;
      setTimeout(showClear, 480);
    }
  }

  function showClear() {
    var stage = G.stage;
    var prev = G.best[stage];
    var isRecord = prev == null || G.moves < prev;
    if (isRecord) G.best[stage] = G.moves;

    G.maxStage = Math.max(G.maxStage, stage + 1);
    G.stage = stage + 1;
    save();

    $('clearStage').textContent = stage;
    $('clearMoves').textContent = G.moves;
    $('clearBest').textContent = G.best[stage] + '수';

    var note = $('clearRecordNote');
    if (prev == null) { note.textContent = '🏆 첫 클리어!'; note.classList.remove('hidden'); }
    else if (isRecord) { note.textContent = '🏆 최고 기록을 세웠어요! (-' + (prev - G.moves) + ')'; note.classList.remove('hidden'); }
    else note.classList.add('hidden');

    Sfx.clear();
    var cx = window.innerWidth / 2, cy = window.innerHeight * 0.34;
    burst(cx, cy, 26, '#ffd76a');
    setTimeout(function () { burst(cx, cy + 30, 20, '#ff77c8'); }, 160);
    setTimeout(function () { burst(cx, cy + 60, 20, '#4be0c4'); }, 320);

    openScreen(els.clearScreen);
  }

  /* ────────────────────────────────────────────────────────────
     12. 스테이지 시작 · 조작 버튼
     ──────────────────────────────────────────────────────────── */
  function startStage(n, opts) {
    opts = opts || {};
    G.stage = Math.max(1, n | 0);
    var p = opts.reusePuzzle ? G.puzzle : null;
    if (!p) p = makeStage(G.stage);
    G.puzzle = { tubes: deep(p.tubes), colors: p.colors.slice(), solution: p.solution.map(function (m) { return m.slice(); }) };
    G.colors = p.colors.slice();
    G.solution = p.solution.map(function (m) { return m.slice(); });
    G.tubes = deep(p.tubes);
    G.moves = 0;
    G.history = [];
    G.extraUsed = false;
    G.selected = -1;
    G.busy = false;
    G.cleared = false;
    G.started = true;

    buildBoard();
    layout();
    updateHud();
    refreshSelection();
    closeScreens();
    save();
  }

  function restartStage() {
    if (G.busy) return;
    Sfx.click();
    startStage(G.stage, { reusePuzzle: true });
    toast('같은 판으로 다시 시작합니다');
  }

  function undo() {
    if (G.busy || G.cleared || !G.history.length) return;
    var h = G.history.pop();
    G.tubes = deep(h.tubes);
    G.moves = h.moves;
    G.extraUsed = h.extraUsed;
    G.selected = -1;
    if (tubeEls.length !== G.tubes.length) buildBoard();
    else paintAll();
    layout();
    refreshSelection();
    updateHud();
    Sfx.undo();
  }

  function addTube() {
    if (G.busy || G.cleared || G.extraUsed) return;
    pushHistory();
    G.extraUsed = true;
    G.tubes.push([]);
    buildBoard();
    layout();
    updateHud();
    Sfx.bubble();
    toast('빈 시험관을 하나 더 놓았어요');
  }

  /* ────────────────────────────────────────────────────────────
     13. 화면 전환
     ──────────────────────────────────────────────────────────── */
  function openScreen(el) {
    var list = [els.titleScreen, els.clearScreen, els.stageScreen];
    for (var i = 0; i < list.length; i++) if (list[i]) list[i].classList.toggle('show', list[i] === el);
  }
  function closeScreens() {
    openScreen(null);
  }

  function openStageSelect() {
    buildStageGrid();
    openScreen(els.stageScreen);
    Sfx.click();
  }

  function buildStageGrid() {
    var grid = els.stageGrid;
    grid.innerHTML = '';
    var top = Math.max(G.maxStage, G.stage);
    var limit = Math.min(top + 2, 200);
    for (var n = 1; n <= limit; n++) {
      var cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'stageCell';
      var locked = n > G.maxStage;
      if (locked) {
        cell.classList.add('locked');
        cell.textContent = '🔒';
        cell.disabled = true;
      } else {
        cell.innerHTML = '<span>' + n + '</span>' + (G.best[n] != null ? '<small>' + G.best[n] + '수</small>' : '<small>미도전</small>');
        if (G.best[n] != null) {
          var tick = document.createElement('i');
          tick.className = 'cleared';
          tick.textContent = '✓';
          cell.appendChild(tick);
        }
        if (n === G.stage) cell.classList.add('now');
      }
      (function (num) {
        cell.addEventListener('click', function () {
          Sfx.click();
          startStage(num);
        });
      })(n);
      grid.appendChild(cell);
    }
  }

  /* ────────────────────────────────────────────────────────────
     14. 초기화
     ──────────────────────────────────────────────────────────── */
  function bindUI() {
    $('btnMute').addEventListener('click', function () {
      G.muted = !G.muted;
      Sfx.setMuted(G.muted);
      this.textContent = G.muted ? '🔇' : '🔊';
      this.classList.toggle('off', G.muted);
      save();
      if (!G.muted) { Sfx.unlock(); Sfx.click(); }
    });

    $('btnContinue').addEventListener('click', function () {
      Sfx.unlock(); Sfx.click();
      startStage(G.stage);
    });
    $('btnNewStart').addEventListener('click', function () {
      Sfx.unlock(); Sfx.click();
      startStage(1);
    });
    $('btnTitleStages').addEventListener('click', function () {
      Sfx.unlock();
      openStageSelect();
    });

    $('btnUndo').addEventListener('click', function () { undo(); });
    $('btnAddTube').addEventListener('click', function () { addTube(); });
    $('btnRestart').addEventListener('click', function () { restartStage(); });
    $('btnStageSelect').addEventListener('click', function () { openStageSelect(); });

    $('btnNext').addEventListener('click', function () {
      Sfx.click();
      startStage(G.stage);
    });
    $('btnClearReplay').addEventListener('click', function () {
      Sfx.click();
      // 클리어한 스테이지를 같은 판으로 다시
      var prev = Math.max(1, G.stage - 1);
      G.puzzle = null;
      startStage(prev);
    });
    $('btnClearSelect').addEventListener('click', function () { openStageSelect(); });
    $('btnStageClose').addEventListener('click', function () { closeScreens(); Sfx.click(); });
    els.stageScreen.addEventListener('click', function (e) {
      if (e.target === els.stageScreen) { closeScreens(); }
    });

    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (els.stageScreen.classList.contains('show')) closeScreens();
        else if (G.selected !== -1) { G.selected = -1; refreshSelection(); }
      }
      if (e.key === 'Backspace' || (e.key === 'z' && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        undo();
      }
    });

    var rt = null;
    function relayout() {
      clearTimeout(rt);
      rt = setTimeout(function () { layout(); }, 80);
    }
    window.addEventListener('resize', relayout);
    window.addEventListener('orientationchange', relayout);
    document.addEventListener('pointerdown', function once() {
      Sfx.unlock();
      document.removeEventListener('pointerdown', once);
    });
  }

  function buildDust() {
    var host = $('dust');
    if (!host) return;
    var n = window.innerWidth < 600 ? 14 : 22;
    var frag = document.createDocumentFragment();
    for (var i = 0; i < n; i++) {
      var s = document.createElement('i');
      var size = 2 + Math.random() * 3;
      s.style.width = size + 'px';
      s.style.height = size + 'px';
      s.style.left = (Math.random() * 100) + '%';
      s.style.top = (40 + Math.random() * 60) + '%';
      s.style.animationDuration = (11 + Math.random() * 14) + 's';
      s.style.animationDelay = (-Math.random() * 18) + 's';
      s.style.setProperty('--dx', (Math.random() * 60 - 30) + 'px');
      s.style.opacity = String(0.25 + Math.random() * 0.4);
      frag.appendChild(s);
    }
    host.appendChild(frag);
  }

  function init() {
    els.board = $('board');
    els.boardWrap = $('boardWrap');
    els.hudStage = $('hudStage');
    els.hudMoves = $('hudMoves');
    els.hudBest = $('hudBest');
    els.hudColorCount = $('hudColorCount');
    els.hudColors = $('hudColors');
    els.toast = $('toast');
    els.fly = $('flyLayer');
    els.fx = $('fxLayer');
    els.titleScreen = $('titleScreen');
    els.clearScreen = $('clearScreen');
    els.stageScreen = $('stageScreen');
    els.stageGrid = $('stageGrid');

    loadSave();
    Sfx.setMuted(G.muted);
    $('btnMute').textContent = G.muted ? '🔇' : '🔊';
    if (G.muted) $('btnMute').classList.add('off');

    $('titleBestStage').textContent = G.maxStage;
    $('btnContinue').textContent = G.stage > 1 ? '계속하기 · 스테이지 ' + G.stage : '계속하기';

    bindUI();
    buildDust();

    // 타이틀 배경에도 살아있는 연구소 느낌을 주기 위해 미리 한 판을 그려 둔다
    var preview = makeStage(Math.max(1, G.stage));
    G.puzzle = null;
    G.tubes = deep(preview.tubes);
    G.colors = preview.colors.slice();
    G.solution = preview.solution.map(function (m) { return m.slice(); });
    G.started = false;
    buildBoard();
    layout();
    updateHud();

    // CSS 변수 초기화 후 재계산
    requestAnimationFrame(function () { layout(); });
  }

  /* 테스트·디버그용 */
  window.PS = {
    info: function () {
      return {
        stage: G.stage, moves: G.moves, colors: G.colors.slice(),
        tubes: deep(G.tubes), busy: G.busy, cleared: G.cleared,
        started: G.started, best: G.best, maxStage: G.maxStage,
        history: G.history.length, extraUsed: G.extraUsed,
        selected: G.selected
      };
    },
    solution: function () { return G.solution.map(function (m) { return m.slice(); }); },
    startStage: startStage,
    undo: undo,
    addTube: addTube,
    restart: restartStage,
    pourCount: function (a, b) { return pourCount(G.tubes, a, b); },
    solve: function () { return solvePuzzle(G.tubes, 250000); },
    solveTubes: function (t, lim) { return solvePuzzle(deep(t), lim || 80000); },
    makeStage: makeStage,
    stageConfig: stageConfig,
    selfTest: function (from, to) {
      var bad = [], noSolution = [], report = [];
      for (var n = from; n <= to; n++) {
        var p = makeStage(n);
        var t = deep(p.tubes);
        var ok = true, steps = 0;
        for (var i = 0; i < p.solution.length; i++) {
          var m = p.solution[i];
          var cnt = pourCount(t, m[0], m[1]);
          if (!cnt) { ok = false; break; }
          for (var q = 0; q < cnt; q++) t[m[1]].push(t[m[0]].pop());
          steps++;
        }
        if (!ok || !isSolved(t)) bad.push(n);
        var sol = solvePuzzle(deep(p.tubes), 60000);
        if (!sol) noSolution.push(n);
        report.push({ stage: n, colors: stageConfig(n).colors, tubes: p.tubes.length, solution: p.solution.length, solver: sol ? sol.length : -1 });
      }
      return { bad: bad, noSolution: noSolution, report: report };
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
