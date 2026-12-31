/*!
 * 어느 쪽이 먼저? · 게임 로직
 * © 쉬는시간 오락실 (smile-willow.tistory.com) · 무단 복제·배포 금지
 *
 * 10라운드 × 12초. 두 사건 카드 중 먼저 일어난 쪽을 탭하는 타임라인 퀴즈.
 *  - 풀: window.WF_EVENTS (분류 kr/world/sci/tech/pop/sport/life)
 *  - 점수: 정답 100 + 속도 보너스(남은 초 × 10, 최대 120) + 콤보 보너스(연속 2회부터 +20, 최대 +100)
 *          → 한 라운드 최대 320점, 10라운드 이론상 최고 2,900점
 *  - 오답·시간 초과: 0점, 콤보 초기화
 *  - 모드: 오늘의 타임라인(KST 날짜 시드, 매일 같은 10문제) / 자유 연습(무작위 10문제)
 */
(function () {
  'use strict';

  var EVENTS = window.WF_EVENTS || [];
  var CATS = {
    kr: { name: '한국사', emoji: '🇰🇷' },
    world: { name: '세계사', emoji: '🌍' },
    sci: { name: '과학·발명', emoji: '🔬' },
    tech: { name: 'IT·테크', emoji: '💻' },
    pop: { name: '대중문화', emoji: '🎬' },
    sport: { name: '스포츠', emoji: '⚽' },
    life: { name: '생활·음식', emoji: '🍜' }
  };
  var ROUNDS = 10;
  var ROUND_MS = 12000;
  var BASE = 100, TIME_MAX = 120, COMBO_STEP = 20, COMBO_MAX = 100;
  var KEYS = { bestDaily: 'wf_best_daily', bestFree: 'wf_best_free', sound: 'wf_sound' };
  var SHARE_URL = 'https://smile-willow.tistory.com/entry/which-first';

  window.__wfErrors = [];
  window.addEventListener('error', function (e) {
    try { window.__wfErrors.push(String((e && e.message) || e)); } catch (x) {}
  });
  window.addEventListener('unhandledrejection', function (e) {
    try { window.__wfErrors.push('rejection: ' + String((e && e.reason) || e)); } catch (x) {}
  });

  var $ = function (id) { return document.getElementById(id); };
  var app = $('app');
  var screens = { start: $('screenStart'), play: $('screenPlay'), result: $('screenResult') };
  var hudScore = $('hudScore');
  var hudRound = $('hudRound');
  var timerRow = document.querySelector('.timerRow');
  var timerBar = $('timerBar');
  var timerNum = $('timerNum');
  var promptText = $('promptText');
  var cardA = $('cardA'), cardB = $('cardB');
  var revealEl = $('reveal');
  var pauseEl = $('pause');
  var btnPause = $('btnPause');
  var toastTimer = null;
  var lastSec = -1;

  /* ── 화면 크기에 맞춘 글자 크기 ────────────────────────── */
  function fit() {
    var w = window.innerWidth || 360, h = window.innerHeight || 640;
    var f = Math.max(7.5, Math.min(20, Math.min(h / 27, w / 30)));
    document.documentElement.style.fontSize = f.toFixed(2) + 'px';
  }
  window.addEventListener('resize', fit);

  /* ── 배경 장식: 떠오르는 연도 ──────────────────────────── */
  (function decor() {
    var box = $('floatYears');
    if (!box) return;
    var samples = ['1446', '1969', '2007', '1988', '1592', '2022', '1976', '1897', '2010', '1251', '1991', '1953'];
    for (var i = 0; i < samples.length; i++) {
      var s = document.createElement('span');
      s.textContent = samples[i];
      s.style.left = (4 + (i * 7.7 + (i * i) % 5) % 88).toFixed(1) + '%';
      s.style.animationDuration = (16 + (i * 3.7) % 14).toFixed(1) + 's';
      s.style.animationDelay = (-(i * 2.3) % 24).toFixed(1) + 's';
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
      if (name === 'tick') { tone(700, 0, 0.04, 'square', 0.03); }
      else if (name === 'tap') { tone(600, 0, 0.05, 'triangle', 0.06, 760); }
      else if (name === 'start') { tone(520, 0, 0.09, 'sine', 0.07, 780); }
      else if (name === 'good') {
        [523.25, 659.25, 783.99].forEach(function (f, i) { tone(f, i * 0.065, 0.15, 'sine', 0.08); });
      } else if (name === 'combo') {
        [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) { tone(f, i * 0.06, 0.16, 'triangle', 0.075); });
      } else if (name === 'bad') {
        tone(220, 0, 0.16, 'sawtooth', 0.05, 130);
        tone(160, 0.09, 0.2, 'sawtooth', 0.04, 100);
      } else if (name === 'mid') {
        tone(440, 0, 0.12, 'sine', 0.07);
        tone(554.37, 0.09, 0.16, 'sine', 0.07);
      } else if (name === 'timeup') {
        tone(880, 0, 0.07, 'square', 0.05);
        tone(660, 0.12, 0.1, 'square', 0.05);
      } else if (name === 'fanfare') {
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach(function (f, i) { tone(f, i * 0.085, 0.22, 'triangle', 0.07); });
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

  // 연도가 같은 사건은 쌍으로 만들지 않는다. 60%는 가까운 연도끼리(헷갈리는 승부), 40%는 무작위.
  function pickPartner(rng, pool, i1) {
    var e1 = EVENTS[pool[i1]];
    var cand = [];
    for (var j = 0; j < pool.length; j++) {
      if (j !== i1 && EVENTS[pool[j]].y !== e1.y) cand.push(j);
    }
    if (!cand.length) return -1;
    if (rng() < 0.6) {
      shuffle(cand, rng);
      var sample = cand.slice(0, 5);
      var best = sample[0];
      for (var k = 1; k < sample.length; k++) {
        if (Math.abs(EVENTS[pool[sample[k]]].y - e1.y) < Math.abs(EVENTS[pool[best]].y - e1.y)) best = sample[k];
      }
      return best;
    }
    return cand[Math.floor(rng() * cand.length)];
  }

  function makePairs(seed) {
    var rng = seed ? mulberry32(hashStr(seed)) : Math.random;
    var pool = [];
    for (var i = 0; i < EVENTS.length; i++) pool.push(i);
    shuffle(pool, rng);
    var pairs = [], guard = 0;
    while (pairs.length < ROUNDS && guard < 400 && pool.length >= 2) {
      guard++;
      var i1 = Math.floor(rng() * pool.length);
      var i2 = pickPartner(rng, pool, i1);
      if (i2 < 0) break;
      var e1 = EVENTS[pool[i1]], e2 = EVENTS[pool[i2]];
      var hi = Math.max(i1, i2), lo = Math.min(i1, i2);
      pool.splice(hi, 1); pool.splice(lo, 1);
      var A = e1, B = e2;
      if (rng() < 0.5) { A = e2; B = e1; }
      pairs.push({ a: A, b: B });
    }
    return pairs;
  }

  /* ── 점수·등급 ─────────────────────────────────────────── */
  var GRADES = [
    { min: 2300, letter: 'S', emoji: '🏆', title: '타임라인 마스터' },
    { min: 1800, letter: 'A', emoji: '🕰️', title: '연표 달인' },
    { min: 1300, letter: 'B', emoji: '📚', title: '역사 수집가' },
    { min: 800, letter: 'C', emoji: '🧭', title: '시간 탐험가' },
    { min: 0, letter: 'D', emoji: '🌱', title: '연표 새싹' }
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
  function roundEmoji(r) {
    if (r.correct) return r.comboAt >= 3 ? '🔥' : (r.timeLeftSec >= 7 ? '🟩' : '🟨');
    return r.timeout ? '⌛' : '🟥';
  }
  function diffLine(diff, sameCat) {
    var tail = sameCat ? ' 둘 다 ' + CATS[sameCat].name + ' 이야기!' : '';
    if (diff >= 500) return '무려 ' + diff + '년 차이! 한 세기를 훌쩍 넘어요.' + tail;
    if (diff >= 100) return diff + '년 차이! 한 세기 가까이 벌어져 있어요.' + tail;
    if (diff >= 30) return diff + '년 차이! 꽤 멀찍이 떨어져 있었죠?' + tail;
    if (diff >= 10) return diff + '년 차이! 살짝 헷갈리는 승부였어요.' + tail;
    return '단 ' + diff + '년 차이! 아슬아슬한 한 수였어요.' + tail;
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
    $('todayLine').textContent = '오늘의 타임라인 · ' + dateKey() + ' · 매일 0시에 새 문제 10개';
  }

  /* ── 상태 ──────────────────────────────────────────────── */
  var state = {
    mode: 'daily', pairs: [], idx: 0, results: [], total: 0,
    streak: 0, bestStreak: 0, correctCount: 0,
    phase: 'start', deadline: 0, paused: false, autoPaused: false, pausedLeft: 0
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

  /* ── 카드 그리기 ───────────────────────────────────────── */
  function fillCard(side, ev) {
    var card = side === 'a' ? cardA : cardB;
    var cm = CATS[ev.c] || { name: ev.c, emoji: '❓' };
    card.dataset.cat = ev.c;
    $('cat' + side.toUpperCase()).textContent = cm.emoji + ' ' + cm.name;
    $('emo' + side.toUpperCase()).textContent = cm.emoji;
    $('name' + side.toUpperCase()).textContent = ev.n;
    card.disabled = false;
    card.setAttribute('aria-label', (side === 'a' ? 'A' : 'B') + ' 카드: ' + ev.n);
  }

  function updatePrompt() {
    if (state.streak >= 2) {
      promptText.textContent = '🔥 ' + state.streak + '연속! 먼저 일어난 쪽은?';
      promptText.classList.add('combo');
    } else {
      promptText.textContent = '먼저 일어난 쪽을 탭하세요!';
      promptText.classList.remove('combo');
    }
  }

  /* ── 모드 시작·라운드 ──────────────────────────────────── */
  function startMode(mode) {
    var seed = mode === 'daily' ? 'wf-daily-' + dateKey() : null;
    state.mode = mode;
    state.pairs = makePairs(seed);
    state.idx = 0;
    state.results = [];
    state.total = 0;
    state.streak = 0;
    state.bestStreak = 0;
    state.correctCount = 0;
    state.paused = false;
    state.autoPaused = false;
    hudScore.textContent = '0';
    revealEl.classList.add('hidden');
    pauseEl.classList.add('hidden');
    showScreen('play');
    loadRound();
  }

  function loadRound() {
    var p = state.pairs[state.idx];
    state.phase = 'play';
    state.paused = false;
    state.autoPaused = false;
    state.pausedLeft = 0;
    lastSec = -1;
    fillCard('a', p.a);
    fillCard('b', p.b);
    hudRound.textContent = (state.idx + 1) + ' / ' + ROUNDS;
    updatePrompt();
    timerRow.classList.remove('warn');
    timerNum.textContent = String(Math.ceil(ROUND_MS / 1000));
    timerBar.style.transform = 'scaleX(1)';
    revealEl.classList.add('hidden');
    pauseEl.classList.add('hidden');
    btnPause.classList.remove('hidden');
    state.deadline = performance.now() + ROUND_MS;
  }

  /* ── 정답 처리 ─────────────────────────────────────────── */
  function choose(side, timedOut) {
    if (state.phase !== 'play' || state.paused) return;
    state.phase = 'reveal';
    btnPause.classList.add('hidden');
    var p = state.pairs[state.idx];
    var earlySide = p.a.y < p.b.y ? 'a' : 'b';
    var laterSide = earlySide === 'a' ? 'b' : 'a';
    var early = earlySide === 'a' ? p.a : p.b;
    var later = laterSide === 'a' ? p.a : p.b;
    var correct = !timedOut && side === earlySide;
    var rem = Math.max(0, state.deadline - performance.now());
    var timeLeftSec = Math.max(0, Math.ceil(rem / 1000));
    var timeBonus = 0, comboBonus = 0, gain = 0;

    if (correct) {
      timeBonus = Math.min(TIME_MAX, timeLeftSec * 10);
      state.streak += 1;
      if (state.streak > state.bestStreak) state.bestStreak = state.streak;
      comboBonus = Math.min(COMBO_MAX, (state.streak - 1) * COMBO_STEP);
      gain = BASE + timeBonus + comboBonus;
      state.total += gain;
      state.correctCount += 1;
    } else {
      state.streak = 0;
    }
    var diff = later.y - early.y;
    var sameCat = early.c === later.c ? early.c : null;
    state.results.push({
      a: p.a, b: p.b, early: early, later: later, earlySide: earlySide,
      chosen: side, correct: correct, timeout: !!timedOut, gain: gain,
      timeLeftSec: timeLeftSec, comboAt: state.streak, diff: diff
    });
    hudScore.textContent = String(state.total);

    // 정답 공개 오버레이
    var head = revealEl.querySelector('.rvHead');
    head.classList.remove('good', 'bad');
    head.classList.add(correct ? 'good' : 'bad');
    $('rvMark').textContent = correct ? '✅' : (timedOut ? '⌛' : '❌');
    $('rvVerdict').textContent = correct
      ? (state.streak >= 2 ? '정답! 🔥' + state.streak + '연속' : '정답!')
      : (timedOut ? '시간 초과!' : '아쉬워요!');
    $('rvGain').textContent = '+' + gain + '점';
    $('rvBreak').textContent = correct
      ? '기본 ' + BASE + ' + 속도 ' + timeBonus + ' + 콤보 ' + comboBonus
      : (timedOut ? '시간 초과는 0점 · 콤보가 초기화돼요' : '오답은 0점 · 콤보가 초기화돼요');

    $('rvWinYear').textContent = early.y + '년';
    $('rvWinName').textContent = early.n;
    $('rvWinDesc').textContent = early.d;
    $('rvLoseYear').textContent = later.y + '년';
    $('rvLoseName').textContent = later.n;
    $('rvLoseDesc').textContent = later.d;

    var winEl = $('rvWin'), loseEl = $('rvLose');
    winEl.classList.toggle('pickedRight', correct);
    loseEl.classList.toggle('pickedWrong', !correct && !timedOut);

    $('rvDiff').textContent = '⏳ ' + diff + '년 차이';
    $('rvExp').textContent = diffLine(diff, sameCat);
    $('btnNext').textContent = state.idx < ROUNDS - 1 ? '다음 라운드 →' : '🏁 결과 보기';
    revealEl.classList.remove('hidden');
    try { $('btnNext').focus({ preventScroll: true }); } catch (e) {}

    if (timedOut) Sfx.play('timeup');
    else if (!correct) Sfx.play('bad');
    else if (state.streak >= 2) Sfx.play('combo');
    else Sfx.play('good');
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
    btnPause.classList.add('hidden');
    var total = state.total;
    var g = gradeOf(total);
    var prev = readBest(state.mode);
    var isNew = total > prev;
    if (isNew) writeBest(state.mode, total);
    var best = Math.max(prev, total);

    $('resKicker').textContent = state.mode === 'daily'
      ? '오늘의 타임라인 완료 · ' + dateKey() + ' · 10라운드'
      : '자유 연습 완료 · 무작위 10라운드';
    $('resGrade').textContent = g.letter;
    $('resGrade').className = 'gradeBadge g' + g.letter;
    $('resTitle').textContent = g.emoji + ' ' + g.title;
    $('resScore').textContent = total.toLocaleString('ko-KR');
    $('resNew').classList.toggle('hidden', !isNew);
    $('resEmoji').innerHTML = state.results.map(function (r) {
      return '<span title="' + (r.gain > 0 ? '+' + r.gain + '점' : '0점') + '">' + roundEmoji(r) + '</span>';
    }).join('');
    $('resList').innerHTML = state.results.map(function (r, i) {
      return '<div class="resRow">' +
        '<span class="rrNo">' + (i + 1) + '</span>' +
        '<span class="rrMark">' + (r.correct ? '✅' : (r.timeout ? '⌛' : '❌')) + '</span>' +
        '<span class="rrEarly">' + escapeHtml(r.early.n) + ' (' + r.early.y + ')</span>' +
        '<span class="rrLate">→ ' + escapeHtml(r.later.n) + ' (' + r.later.y + ')</span>' +
        '<span class="rrGain' + (r.gain ? '' : ' zero') + '">' + (r.gain ? '+' + r.gain : '+0') + '</span>' +
        '</div>';
    }).join('');
    $('resBest').textContent = best.toLocaleString('ko-KR') + '점';
    $('resStreak').textContent = state.bestStreak + '회';
    showScreen('result');
    Sfx.play(g.letter === 'S' || g.letter === 'A' ? 'fanfare' : (total >= 1300 ? 'good' : 'mid'));
  }

  /* ── 결과 복사 ─────────────────────────────────────────── */
  function buildShare() {
    var modeName = state.mode === 'daily' ? '오늘의 타임라인 · ' + dateKey() : '자유 연습';
    var g = gradeOf(state.total);
    var em = state.results.map(roundEmoji).join('');
    return '🕰️ 어느 쪽이 먼저? · ' + modeName + '\n' + em + '\n' +
      state.total.toLocaleString('ko-KR') + ' / 2,900점 · ' + g.letter + '등급 「' + g.title + '」 · ' + state.correctCount + '/10 정답\n' + SHARE_URL;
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
    state.paused = false;
    state.autoPaused = false;
    revealEl.classList.add('hidden');
    pauseEl.classList.add('hidden');
    btnPause.classList.add('hidden');
    renderStart();
    showScreen('start');
  }

  /* ── 일시정지 ──────────────────────────────────────────── */
  function pauseGame() {
    if (state.phase !== 'play' || state.paused) return;
    state.pausedLeft = Math.max(0, state.deadline - performance.now());
    state.paused = true;
    state.autoPaused = false;
    btnPause.classList.add('hidden');
    pauseEl.classList.remove('hidden');
    try { $('btnResume').focus({ preventScroll: true }); } catch (e) {}
  }
  function resumeGame() {
    if (state.phase !== 'play' || !state.paused) return;
    state.deadline = performance.now() + state.pausedLeft;
    state.paused = false;
    state.autoPaused = false;
    pauseEl.classList.add('hidden');
    btnPause.classList.remove('hidden');
  }

  /* ── 타이머 ────────────────────────────────────────────── */
  function frame(now) {
    if (state.phase === 'play' && !state.paused) {
      var rem = state.deadline - now;
      if (rem <= 0) {
        timerBar.style.transform = 'scaleX(0)';
        timerNum.textContent = '0';
        choose(null, true);
      } else {
        var ratio = Math.max(0, Math.min(1, rem / ROUND_MS));
        timerBar.style.transform = 'scaleX(' + ratio.toFixed(4) + ')';
        var sec = Math.ceil(rem / 1000);
        if (sec !== lastSec) {
          timerNum.textContent = String(sec);
          lastSec = sec;
          if (sec <= 5) timerRow.classList.add('warn'); else timerRow.classList.remove('warn');
          if (sec <= 3 && sec >= 1) Sfx.play('tick');
        }
      }
    }
    requestAnimationFrame(frame);
  }

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      if (state.phase === 'play' && !state.paused) {
        state.pausedLeft = Math.max(0, state.deadline - performance.now());
        state.paused = true;
        state.autoPaused = true;
      }
    } else if (state.phase === 'play' && state.paused && state.autoPaused) {
      state.deadline = performance.now() + state.pausedLeft;
      state.paused = false;
      state.autoPaused = false;
    }
  });

  /* ── 키보드 ────────────────────────────────────────────── */
  document.addEventListener('keydown', function (e) {
    var tag = (e.target && e.target.tagName) || '';
    if (e.key === 'Escape') {
      if (state.phase === 'play') {
        if (state.paused && !state.autoPaused) resumeGame(); else pauseGame();
        e.preventDefault();
      }
      return;
    }
    if (state.phase === 'play' && !state.paused) {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A' || e.key === '1') { e.preventDefault(); Sfx.play('tap'); choose('a', false); }
      else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D' || e.key === '2') { e.preventDefault(); Sfx.play('tap'); choose('b', false); }
    } else if (state.phase === 'reveal') {
      if ((e.key === 'Enter' || e.key === ' ') && tag !== 'BUTTON') { e.preventDefault(); nextRound(); }
    }
  });

  /* ── 버튼 연결 ─────────────────────────────────────────── */
  $('btnDaily').addEventListener('click', function () { Sfx.play('start'); startMode('daily'); });
  $('btnFree').addEventListener('click', function () { Sfx.play('start'); startMode('free'); });
  cardA.addEventListener('click', function () { Sfx.play('tap'); choose('a', false); });
  cardB.addEventListener('click', function () { Sfx.play('tap'); choose('b', false); });
  $('btnNext').addEventListener('click', nextRound);
  $('btnRetry').addEventListener('click', function () { Sfx.play('start'); startMode(state.mode); });
  $('btnHome').addEventListener('click', goHome);
  $('btnCopy').addEventListener('click', copyResult);
  $('btnSound').addEventListener('click', function () { var on = Sfx.toggle(); updateSoundBtn(); if (on) Sfx.play('tick'); });
  btnPause.addEventListener('click', pauseGame);
  $('btnResume').addEventListener('click', resumeGame);
  $('btnQuit').addEventListener('click', goHome);

  /* ── 시작 ──────────────────────────────────────────────── */
  fit();
  updateSoundBtn();
  renderStart();
  showScreen('start');
  state.phase = 'start';
  requestAnimationFrame(frame);
})();
