/*!
 * 감각 저울 퀴즈 · 게임 로직
 * © 쉬는시간 오락실 (smile-willow.tistory.com) · 무단 복제·배포 금지
 *
 * 7라운드 × 20초, 슬라이더로 수치를 어림해 0~100점(총점 700점 만점)을 겨루는 퀴즈.
 *  - 오늘의 챌린지: 날짜(KST) 시드로 매일 같은 7문제 (9개 카테고리 중 7개를 골라 1문제씩)
 *  - 자유 연습: 무작위 7문제
 *  - 점수 = round(100 / 오차 배수). 정확히 맞히면 100점, 1.5배 차이 67점, 2배 차이 50점.
 *    (온도처럼 0을 넘나드는 문항은 1 + |정답과의 차이| / |정답| 을 배수로 사용)
 */
(function () {
  'use strict';

  var QS = window.SQ_QUESTIONS || [];
  var CATS = {
    '물가': { name: '생활 물가', emoji: '💰' },
    '길이': { name: '길이·높이', emoji: '📏' },
    '거리': { name: '거리·지구', emoji: '🌍' },
    '무게': { name: '무게·부피', emoji: '⚖️' },
    '인구': { name: '인구', emoji: '👥' },
    '시간': { name: '시간', emoji: '⏱️' },
    '온도': { name: '온도·자연', emoji: '🌡️' },
    '음식': { name: '음식·칼로리', emoji: '🍚' },
    '세계': { name: '세계 상식', emoji: '🌐' }
  };
  var ROUNDS = 7;
  var ROUND_MS = 20000;
  var KEYS = { bestDaily: 'sq_best_daily', bestFree: 'sq_best_free', sound: 'sq_sound' };
  var SHARE_URL = 'https://smile-willow.tistory.com/entry/scale-quiz';

  window.__sqErrors = [];
  window.addEventListener('error', function (e) {
    try { window.__sqErrors.push(String((e && e.message) || e)); } catch (x) {}
  });

  var $ = function (id) { return document.getElementById(id); };
  var app = $('app');
  var screens = { start: $('screenStart'), play: $('screenPlay'), result: $('screenResult') };
  var hudScore = $('hudScore');
  var hudRound = $('hudRound');
  var sliderEl = $('slider');
  var timerRow = document.querySelector('.timerRow');
  var timerBar = $('timerBar');
  var timerNum = $('timerNum');
  var revealEl = $('reveal');
  var toastTimer = null;
  var lastSec = -1;

  /* ── 화면 크기에 맞춘 글자 크기 ────────────────────────── */
  function fit() {
    var w = window.innerWidth || 360, h = window.innerHeight || 640;
    var f = Math.max(7.5, Math.min(20, Math.min(h / 27, w / 30)));
    document.documentElement.style.fontSize = f.toFixed(2) + 'px';
  }
  window.addEventListener('resize', fit);

  /* ── 배경 장식: 떠다니는 숫자들 ────────────────────────── */
  (function decor() {
    var box = $('floatNums');
    if (!box) return;
    var samples = ['4,500원', '330m', '82억', '20초', '12.5kg', '236.7m', '4.5kg', '365일', '930만', '10.05만 km²'];
    for (var i = 0; i < 10; i++) {
      var s = document.createElement('span');
      s.textContent = samples[i % samples.length];
      s.style.left = (4 + Math.random() * 86).toFixed(1) + '%';
      s.style.animationDuration = (14 + Math.random() * 16).toFixed(1) + 's';
      s.style.animationDelay = (-Math.random() * 22).toFixed(1) + 's';
      box.appendChild(s);
    }
  })();

  /* ── 효과음 (Web Audio 합성, ON/OFF 저장) ──────────────── */
  var Sfx = (function () {
    var ctx = null, on = true;
    try { on = localStorage.getItem(KEYS.sound) !== '0'; } catch (e) {}
    function ac() {
      if (!ctx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try { ctx = new AC(); } catch (e) { return null; }
      }
      if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
      return ctx;
    }
    function tone(freq, start, dur, type, vol, slideTo) {
      var c = ac(); if (!c) return;
      try {
        var t0 = c.currentTime + start;
        var o = c.createOscillator(), g = c.createGain();
        o.type = type || 'sine';
        o.frequency.setValueAtTime(freq, t0);
        if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        o.connect(g); g.connect(c.destination);
        o.start(t0); o.stop(t0 + dur + 0.03);
      } catch (e) {}
    }
    function play(name) {
      if (!on) return;
      var c = ac(); if (!c) return;
      if (name === 'tick') { tone(700, 0, 0.04, 'square', 0.035); }
      else if (name === 'confirm') { tone(520, 0, 0.09, 'sine', 0.07, 780); }
      else if (name === 'good') {
        [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) { tone(f, i * 0.075, 0.16, 'sine', 0.08); });
      } else if (name === 'mid') {
        tone(440, 0, 0.12, 'sine', 0.07);
        tone(554.37, 0.09, 0.16, 'sine', 0.07);
      } else if (name === 'bad') {
        tone(220, 0, 0.16, 'sawtooth', 0.05, 130);
      } else if (name === 'timeup') {
        tone(880, 0, 0.07, 'square', 0.05);
        tone(880, 0.11, 0.07, 'square', 0.05);
      } else if (name === 'fanfare') {
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach(function (f, i) { tone(f, i * 0.09, 0.22, 'triangle', 0.07); });
      }
    }
    return {
      play: play,
      toggle: function () { on = !on; try { localStorage.setItem(KEYS.sound, on ? '1' : '0'); } catch (e) {} return on; },
      isOn: function () { return on; }
    };
  })();

  function updateSoundBtn() {
    $('btnSound').textContent = Sfx.isOn() ? '🔊' : '🔇';
  }

  /* ── 날짜·난수·문제 뽑기 ───────────────────────────────── */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function dateKey() {
    var d = new Date(Date.now() + 9 * 3600 * 1000); // KST
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }
  function hashStr(s) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, rng) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }
  var byCat = {};
  QS.forEach(function (q) { (byCat[q.c] = byCat[q.c] || []).push(q); });
  var CAT_KEYS = Object.keys(byCat);

  function pickQuestions(seed) {
    var rng = seed ? mulberry32(hashStr(seed)) : Math.random;
    var cats = shuffle(CAT_KEYS.slice(), rng);
    var picks = [];
    for (var i = 0; i < cats.length && picks.length < ROUNDS; i++) {
      var pool = byCat[cats[i]];
      picks.push(pool[Math.floor(rng() * pool.length)]);
    }
    return shuffle(picks, rng);
  }

  /* ── 수치 변환·표시 ────────────────────────────────────── */
  function roundTo(v, d) { var p = Math.pow(10, d || 0); return Math.round(v * p) / p; }
  function fmtNum(v, d) {
    var n = roundTo(v, d || 0);
    if (d > 0) return n.toLocaleString('ko-KR', { minimumFractionDigits: d, maximumFractionDigits: d });
    return Math.round(n).toLocaleString('ko-KR');
  }
  function fmtValue(q, v) { return fmtNum(v, q.dec) + q.unit; }
  function tToValue(q, t) {
    var v = q.scale === 'log'
      ? q.min * Math.pow(q.max / q.min, t / 1000)
      : q.min + (q.max - q.min) * t / 1000;
    return roundTo(v, q.dec);
  }
  function valueToT(q, v) {
    var r;
    if (q.scale === 'log') r = Math.log(v / q.min) / Math.log(q.max / q.min);
    else r = (v - q.min) / (q.max - q.min);
    return Math.max(0, Math.min(1000, r * 1000));
  }

  /* ── 점수·등급 ─────────────────────────────────────────── */
  function ratioOf(q, guess) {
    var a = q.ans;
    if (a > 0 && q.min > 0) return Math.max(guess / a, a / guess);
    return 1 + Math.abs(guess - a) / Math.abs(a);
  }
  function calcScore(q, guess) {
    if (Math.abs(guess - q.ans) < 1e-9) return 100;
    var r = ratioOf(q, guess);
    if (!(r >= 1)) return 0;
    return Math.max(0, Math.min(100, Math.round(100 / r)));
  }
  function tierOf(score) {
    if (score >= 95) return '🎯';
    if (score >= 80) return '📏';
    if (score >= 60) return '⚖️';
    if (score >= 40) return '🫤';
    return '🌀';
  }
  var GRADES = [
    { min: 630, letter: 'S', emoji: '🏆', title: '저울 장인' },
    { min: 560, letter: 'A', emoji: '📏', title: '감각 달인' },
    { min: 470, letter: 'B', emoji: '⚖️', title: '어림 고수' },
    { min: 350, letter: 'C', emoji: '🧐', title: '어림 초보' },
    { min: 0, letter: 'D', emoji: '🌀', title: '감각 재충전' }
  ];
  function gradeOf(total) {
    for (var i = 0; i < GRADES.length; i++) if (total >= GRADES[i].min) return GRADES[i];
    return GRADES[GRADES.length - 1];
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function noteText(q, guess, timedOut) {
    var a = q.ans;
    var pct = Math.abs(guess - a) / Math.abs(a) * 100;
    var prefix = timedOut ? '⏰ 시간 초과! · ' : '';
    if (pct < 0.5) return prefix + '정확히 맞혔어요! 🎯';
    if (a < 0) return prefix + '차이 ' + fmtValue(q, Math.abs(guess - a)) + ' · 오차 ' + Math.round(pct) + '%';
    if (pct < 10) return prefix + '오차 ' + pct.toFixed(1) + '% · 거의 정답!';
    return prefix + '오차 ' + Math.round(pct) + '% · ' + (guess / a).toFixed(2) + '배';
  }

  /* ── 기록 저장 ─────────────────────────────────────────── */
  function readBest(mode) {
    try {
      var v = parseInt(localStorage.getItem(mode === 'daily' ? KEYS.bestDaily : KEYS.bestFree), 10);
      return isNaN(v) ? 0 : v;
    } catch (e) { return 0; }
  }
  function writeBest(mode, score) {
    try { localStorage.setItem(mode === 'daily' ? KEYS.bestDaily : KEYS.bestFree, String(score)); } catch (e) {}
  }
  function renderStart() {
    var bd = readBest('daily'), bf = readBest('free');
    $('bestDaily').textContent = bd ? bd + '점' : '아직 없음';
    $('bestFree').textContent = bf ? bf + '점' : '아직 없음';
    $('todayLine').textContent = '오늘의 챌린지 · ' + dateKey() + ' · 매일 0시에 새 문제 7개';
  }

  /* ── 상태 ──────────────────────────────────────────────── */
  var state = {
    mode: 'daily', questions: [], idx: 0, results: [], total: 0,
    t: 500, phase: 'start', deadline: 0, paused: false, pausedLeft: 0
  };

  function showScreen(name) {
    Object.keys(screens).forEach(function (k) { screens[k].classList.toggle('hidden', k !== name); });
    app.className = name;
  }

  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }

  /* ── 라운드 진행 ───────────────────────────────────────── */
  function startMode(mode) {
    var seed = mode === 'daily' ? 'sq-daily-' + dateKey() : null;
    state.mode = mode;
    state.questions = pickQuestions(seed);
    state.idx = 0;
    state.results = [];
    state.total = 0;
    hudScore.textContent = '0';
    showScreen('play');
    loadRound();
  }

  function loadRound() {
    var q = state.questions[state.idx];
    state.phase = 'play';
    state.t = 500;
    state.paused = false;
    state.pausedLeft = 0;
    lastSec = -1;
    var cm = CATS[q.c] || { name: q.c, emoji: '❓' };
    $('qCat').textContent = cm.emoji + ' ' + cm.name;
    $('qRound').textContent = '라운드 ' + (state.idx + 1) + ' / ' + ROUNDS;
    hudRound.textContent = (state.idx + 1) + ' / ' + ROUNDS;
    $('qText').textContent = q.q;
    $('guessUnit').textContent = q.unit;
    sliderEl.value = '500';
    sliderEl.classList.remove('locked');
    $('scaleMin').textContent = fmtValue(q, q.min);
    $('scaleMax').textContent = fmtValue(q, q.max);
    timerRow.classList.remove('warn');
    timerNum.textContent = String(Math.ceil(ROUND_MS / 1000));
    timerBar.style.transform = 'scaleX(1)';
    revealEl.classList.add('hidden');
    updateGuess();
    state.deadline = performance.now() + ROUND_MS;
  }

  function updateGuess() {
    var q = state.questions[state.idx];
    var v = tToValue(q, state.t);
    $('guessValue').textContent = fmtNum(v, q.dec);
    sliderEl.style.setProperty('--p', (state.t / 10) + '%');
  }

  function onSliderInput() {
    if (state.phase !== 'play') return;
    state.t = Math.max(0, Math.min(1000, parseInt(sliderEl.value, 10) || 0));
    updateGuess();
  }
  sliderEl.addEventListener('input', onSliderInput);
  sliderEl.addEventListener('change', onSliderInput);

  function stepT(delta) {
    if (state.phase !== 'play') return;
    state.t = Math.max(0, Math.min(1000, state.t + delta));
    sliderEl.value = String(state.t);
    updateGuess();
    Sfx.play('tick');
  }
  $('btnMinus').addEventListener('click', function () { stepT(-5); });
  $('btnPlus').addEventListener('click', function () { stepT(5); });

  function submitGuess(timedOut) {
    if (state.phase !== 'play') return;
    state.phase = 'reveal';
    var q = state.questions[state.idx];
    var guess = tToValue(q, state.t);
    var score = calcScore(q, guess);
    state.results.push({ q: q, guess: guess, score: score, timedOut: !!timedOut });
    state.total += score;
    hudScore.textContent = String(state.total);

    $('rvEmoji').textContent = tierOf(score);
    $('rvScore').textContent = score + '점';
    $('rvNote').textContent = noteText(q, guess, timedOut);
    $('rvGuess').textContent = fmtValue(q, guess);
    $('rvAnswer').textContent = fmtValue(q, q.ans);
    $('rvExp').textContent = q.exp;
    $('cmpAns').style.left = (valueToT(q, q.ans) / 1000 * 100) + '%';
    $('cmpGuess').style.left = (state.t / 10) + '%';
    $('cmpMin').textContent = fmtValue(q, q.min);
    $('cmpMax').textContent = fmtValue(q, q.max);
    $('btnNext').textContent = state.idx < ROUNDS - 1 ? '다음 라운드 →' : '🏁 결과 보기';
    revealEl.classList.remove('hidden');
    try { $('btnNext').focus({ preventScroll: true }); } catch (e) {}

    if (timedOut) Sfx.play('timeup');
    if (score >= 80) Sfx.play('good');
    else if (score >= 50) Sfx.play('mid');
    else Sfx.play('bad');
  }

  function nextRound() {
    if (state.phase !== 'reveal') return;
    if (state.idx < ROUNDS - 1) {
      state.idx += 1;
      revealEl.classList.add('hidden');
      loadRound();
    } else {
      finishGame();
    }
  }

  function finishGame() {
    state.phase = 'result';
    revealEl.classList.add('hidden');
    var total = state.total;
    var g = gradeOf(total);
    var prev = readBest(state.mode);
    var isNew = total > prev;
    if (isNew) writeBest(state.mode, total);
    var best = Math.max(prev, total);

    $('resKicker').textContent = state.mode === 'daily'
      ? '오늘의 챌린지 완료 · ' + dateKey() + ' · 7문제'
      : '자유 연습 완료 · 무작위 7문제';
    $('resGrade').textContent = g.letter;
    $('resGrade').className = 'gradeBadge g' + g.letter;
    $('resTitle').textContent = g.emoji + ' ' + g.title;
    $('resScore').textContent = String(total);
    $('resNew').classList.toggle('hidden', !isNew);
    $('resEmoji').innerHTML = state.results.map(function (r) {
      return '<span title="' + r.score + '점">' + tierOf(r.score) + '</span>';
    }).join('');
    $('resList').innerHTML = state.results.map(function (r, i) {
      var cm = CATS[r.q.c] || { emoji: '❓' };
      return '<div class="resRow">' +
        '<span class="rrNo">' + (i + 1) + '</span>' +
        '<span class="rrCat">' + cm.emoji + '</span>' +
        '<span class="rrQ">' + escapeHtml(r.q.q) + '</span>' +
        '<span class="rrVal">' + fmtValue(r.q, r.guess) + ' → ' + fmtValue(r.q, r.q.ans) + '</span>' +
        '<span class="rrScore">' + r.score + '점</span>' +
        '</div>';
    }).join('');
    $('resBest').textContent = best + '점';
    showScreen('result');
    Sfx.play(g.letter === 'S' || g.letter === 'A' ? 'fanfare' : (total >= 400 ? 'good' : 'mid'));
  }

  /* ── 결과 복사 ─────────────────────────────────────────── */
  function buildShare() {
    var modeName = state.mode === 'daily' ? '오늘의 챌린지 · ' + dateKey() : '자유 연습';
    var g = gradeOf(state.total);
    var em = state.results.map(function (r) { return tierOf(r.score); }).join('');
    return '⚖️ 감각 저울 퀴즈 · ' + modeName + '\n' + em + '\n' +
      state.total + ' / 700점 · ' + g.letter + '등급 「' + g.title + '」\n' + SHARE_URL;
  }
  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.left = '-9999px'; ta.style.top = '0';
      document.body.appendChild(ta);
      ta.select(); ta.setSelectionRange(0, text.length);
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }
  function copyResult() {
    var text = buildShare();
    function done(ok) { toast(ok ? '📋 결과를 클립보드에 복사했어요!' : '복사에 실패했어요. 결과를 길게 눌러 복사해 주세요.'); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(fallbackCopy(text)); });
    } else {
      done(fallbackCopy(text));
    }
  }

  function goHome() {
    state.phase = 'start';
    revealEl.classList.add('hidden');
    renderStart();
    showScreen('start');
  }

  /* ── 타이머 ────────────────────────────────────────────── */
  function frame(now) {
    if (state.phase === 'play' && !state.paused) {
      var rem = state.deadline - now;
      if (rem <= 0) {
        timerBar.style.transform = 'scaleX(0)';
        timerNum.textContent = '0';
        submitGuess(true);
      } else {
        var ratio = Math.max(0, Math.min(1, rem / ROUND_MS));
        timerBar.style.transform = 'scaleX(' + ratio.toFixed(4) + ')';
        var sec = Math.ceil(rem / 1000);
        if (sec !== lastSec) {
          timerNum.textContent = String(sec);
          lastSec = sec;
          if (sec <= 5) timerRow.classList.add('warn'); else timerRow.classList.remove('warn');
        }
      }
    }
    requestAnimationFrame(frame);
  }

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      if (state.phase === 'play') {
        state.pausedLeft = Math.max(0, state.deadline - performance.now());
        state.paused = true;
      }
    } else if (state.phase === 'play' && state.paused) {
      state.deadline = performance.now() + state.pausedLeft;
      state.paused = false;
    }
  });

  /* ── 키보드 ────────────────────────────────────────────── */
  document.addEventListener('keydown', function (e) {
    var tag = (e.target && e.target.tagName) || '';
    if (state.phase === 'play') {
      if (e.key === 'Enter' && tag !== 'BUTTON') { e.preventDefault(); submitGuess(false); }
      else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && tag !== 'INPUT') {
        e.preventDefault(); stepT(e.key === 'ArrowLeft' ? -5 : 5);
      }
    } else if (state.phase === 'reveal') {
      if ((e.key === 'Enter' || e.key === ' ') && tag !== 'BUTTON') { e.preventDefault(); nextRound(); }
    }
  });

  /* ── 버튼 연결 ─────────────────────────────────────────── */
  $('btnDaily').addEventListener('click', function () { Sfx.play('confirm'); startMode('daily'); });
  $('btnFree').addEventListener('click', function () { Sfx.play('confirm'); startMode('free'); });
  $('btnConfirm').addEventListener('click', function () { submitGuess(false); });
  $('btnNext').addEventListener('click', nextRound);
  $('btnRetry').addEventListener('click', function () { Sfx.play('confirm'); startMode(state.mode); });
  $('btnHome').addEventListener('click', goHome);
  $('btnCopy').addEventListener('click', copyResult);
  $('btnSound').addEventListener('click', function () { var on = Sfx.toggle(); updateSoundBtn(); if (on) Sfx.play('tick'); });

  /* ── 검증용 디버그(?sqdebug=1) ─────────────────────────── */
  var DEBUG = /[?&]sqdebug=1/.test(location.search);
  if (DEBUG) {
    window.__sqDebug = {
      state: function () {
        var q = state.questions[state.idx];
        return {
          phase: state.phase, mode: state.mode, idx: state.idx, total: state.total, t: state.t,
          q: q ? { q: q.q, c: q.c, ans: q.ans, unit: q.unit, dec: q.dec, min: q.min, max: q.max, scale: q.scale } : null,
          results: state.results.map(function (r) { return { score: r.score, guess: r.guess, ans: r.q.ans, timedOut: r.timedOut }; }),
          revealShown: !revealEl.classList.contains('hidden'),
          errors: window.__sqErrors.slice()
        };
      },
      answerT: function () { var q = state.questions[state.idx]; return Math.round(valueToT(q, q.ans)); },
      setT: function (t) { sliderEl.value = String(t); onSliderInput(); return tToValue(state.questions[state.idx], state.t); },
      confirm: function () { submitGuess(false); },
      next: function () { nextRound(); },
      finishTimer: function () { state.deadline = performance.now() - 1; }
    };
  }

  /* ── 시작 ──────────────────────────────────────────────── */
  fit();
  updateSoundBtn();
  renderStart();
  showScreen('start');
  state.phase = 'start';
  requestAnimationFrame(frame);
})();
