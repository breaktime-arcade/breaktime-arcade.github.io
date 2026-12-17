/* =========================================================================
   레어 픽 퀴즈 · 게임 로직
   - 7라운드, 라운드당 25초
   - 답을 입력하면 미리 정리한 등급표(플랑크톤 10 / 레어 60 / 딥컷 85 / 원 인 어 크릴리언 100)로 판정
   - 오늘의 챌린지(날짜 시드로 매일 같은 7문제) / 자유 연습(랜덤 7문제)
   ========================================================================= */
(function () {
  'use strict';

  var TOPICS = (window.RPQ_TOPICS || []).slice();
  var ROUNDS = 7;
  var ROUND_SEC = 25;
  var MAX_SCORE = 700;
  var POST_URL = 'https://smile-willow.tistory.com/entry/rare-pick-quiz';
  var BEST_KEY = 'rpq_best_v1';
  var SOUND_KEY = 'rpq_sound_v1';

  var TIERS = {
    p: { key: 'p', name: '플랑크톤', emoji: '🦐', pts: 10, desc: '누구나 떠올리는 뻔한 답! 다음엔 더 깊은 곳을 노려 보세요.' },
    r: { key: 'r', name: '레어', emoji: '🐟', pts: 60, desc: '조금만 생각하면 나오는 꽤 괜찮은 답이에요!' },
    d: { key: 'd', name: '딥컷', emoji: '🦈', pts: 85, desc: '아는 사람만 아는 깊은 답! 멋져요.' },
    k: { key: 'k', name: '원 인 어 크릴리언', emoji: '🐋', pts: 100, desc: '1%만 떠올리는 전설의 답! 완벽해요!' },
    u: { key: 'u', name: '신종 발견', emoji: '🐚', pts: 10, desc: '아직 등급표에 없는 신종 답이에요! 일단 플랑크톤 10점.' },
    x: { key: 'x', name: '무응답', emoji: '🫧', pts: 0, desc: '시간 안에 답하지 못했어요.' }
  };
  var TIER_ORDER = ['k', 'd', 'r', 'p'];
  var RANKS = [
    { min: 700, title: '전설의 크릴리언', emoji: '👑' },
    { min: 580, title: '크릴리언', emoji: '🐋' },
    { min: 450, title: '딥컷 탐험가', emoji: '🦈' },
    { min: 300, title: '레어 헌터', emoji: '🐟' },
    { min: 150, title: '플랑크톤 수집가', emoji: '🦐' },
    { min: 0, title: '심해 입문자', emoji: '🫧' }
  ];

  var $ = function (id) { return document.getElementById(id); };
  var app = $('app');
  var screens = { start: $('screenStart'), play: $('screenPlay'), result: $('screenResult') };

  /* ── 화면 크기에 맞춘 글자 크기 ────────────────────────── */
  function fit() {
    var w = window.innerWidth || 360, h = window.innerHeight || 640;
    var f = Math.max(7.5, Math.min(16, Math.min(h / 27, w / 30)));
    document.documentElement.style.fontSize = f.toFixed(2) + 'px';
  }
  window.addEventListener('resize', fit);
  fit();

  /* ── 배경 물방울 ───────────────────────────────────────── */
  (function bubbles() {
    var box = $('bubbles');
    if (!box) return;
    for (var i = 0; i < 16; i++) {
      var b = document.createElement('span');
      b.className = 'bubble';
      var size = 4 + Math.random() * 18;
      b.style.width = size + 'px';
      b.style.height = size + 'px';
      b.style.left = (Math.random() * 96 + 2) + '%';
      b.style.animationDuration = (10 + Math.random() * 14) + 's';
      b.style.animationDelay = (-Math.random() * 20) + 's';
      b.style.opacity = (0.35 + Math.random() * 0.5).toFixed(2);
      box.appendChild(b);
    }
  })();

  /* ── 효과음 (Web Audio 실시간 합성) ────────────────────── */
  var Sfx = (function () {
    var ctx = null, on = true;
    function get() {
      if (!ctx) {
        var C = window.AudioContext || window.webkitAudioContext;
        if (C) { try { ctx = new C(); } catch (e) { ctx = null; } }
      }
      if (ctx && ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
      return ctx;
    }
    function tone(freq, dur, type, vol, when, slideTo) {
      if (!on) return;
      var c = get(); if (!c) return;
      try {
        var t0 = c.currentTime + (when || 0);
        var o = c.createOscillator(), g = c.createGain();
        o.type = type || 'sine';
        o.frequency.setValueAtTime(freq, t0);
        if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(vol || 0.12, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        o.connect(g); g.connect(c.destination);
        o.start(t0); o.stop(t0 + dur + 0.04);
      } catch (e) {}
    }
    return {
      unlock: get,
      setOn: function (v) { on = !!v; },
      isOn: function () { return on; },
      click: function () { tone(620, 0.06, 'triangle', 0.12); },
      tick: function () { tone(880, 0.05, 'square', 0.05); },
      start: function () { tone(523, 0.09, 'triangle', 0.12); tone(659, 0.09, 'triangle', 0.12, 0.08); tone(784, 0.14, 'triangle', 0.12, 0.16); },
      submit: function () { tone(392, 0.07, 'sine', 0.12); tone(523, 0.07, 'sine', 0.09, 0.05); },
      reveal: function (k) {
        if (k === 'k') {
          [784, 988, 1175, 1568].forEach(function (f, i) { tone(f, 0.17, 'triangle', 0.14, i * 0.07); });
        } else if (k === 'd') {
          [659, 880, 1109].forEach(function (f, i) { tone(f, 0.14, 'triangle', 0.13, i * 0.07); });
        } else if (k === 'r') {
          tone(659, 0.12, 'triangle', 0.13); tone(880, 0.16, 'triangle', 0.12, 0.09);
        } else if (k === 'p') {
          tone(330, 0.15, 'sine', 0.12);
        } else {
          tone(220, 0.18, 'sine', 0.1);
        }
      },
      finish: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, 0.22, 'triangle', 0.13, i * 0.11); }); },
      error: function () { tone(160, 0.15, 'sawtooth', 0.07); }
    };
  })();

  /* ── 문제 은행 인덱스 ──────────────────────────────────── */
  function norm(s) {
    return String(s == null ? '' : s).toLowerCase().replace(/[^0-9a-z가-힣ㄱ-ㅎㅏ-ㅣ]/g, '');
  }
  var BANK = {};
  TOPICS.forEach(function (t) {
    var idx = [];
    TIER_ORDER.forEach(function (tier) {
      (t[tier] || []).forEach(function (a) {
        var nn = norm(a);
        if (nn) idx.push({ n: nn, a: a, tier: tier });
      });
    });
    BANK[t.id] = idx;
  });

  function judge(topic, raw) {
    var inp = norm(raw);
    if (!inp) return { tier: 'x', ans: '' };
    var idx = BANK[topic.id] || [], i, e;
    for (i = 0; i < idx.length; i++) {
      e = idx[i];
      if (e.n === inp) return { tier: e.tier, ans: e.a };
    }
    for (i = 0; i < idx.length; i++) {
      e = idx[i];
      if (e.n.length >= 2 && inp.length >= 2 && inp.indexOf(e.n) >= 0) return { tier: e.tier, ans: e.a };
      if (inp.length >= 3 && e.n.length >= inp.length && e.n.indexOf(inp) === 0) return { tier: e.tier, ans: e.a };
    }
    return { tier: 'u', ans: String(raw).trim().slice(0, 16) };
  }

  /* ── 날짜 시드 (오늘의 챌린지) ─────────────────────────── */
  function kstNow() { return new Date(Date.now() + 9 * 3600 * 1000); }
  function kstDateStr() { return kstNow().toISOString().slice(0, 10); }
  function hashSeed(str) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, rng) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }
  function pickDaily() { return shuffle(TOPICS.slice(), mulberry32(hashSeed('rpq-2026-' + kstDateStr()))).slice(0, ROUNDS); }
  function pickRandom() { return shuffle(TOPICS.slice(), Math.random).slice(0, ROUNDS); }

  /* ── 저장 값 ───────────────────────────────────────────── */
  function loadBest() {
    try { var b = JSON.parse(localStorage.getItem(BEST_KEY) || 'null'); return (b && typeof b.score === 'number') ? b : null; }
    catch (e) { return null; }
  }
  function saveBest(b) { try { localStorage.setItem(BEST_KEY, JSON.stringify(b)); } catch (e) {} }
  function loadSound() { try { return localStorage.getItem(SOUND_KEY) !== '0'; } catch (e) { return true; } }
  function saveSound(v) { try { localStorage.setItem(SOUND_KEY, v ? '1' : '0'); } catch (e) {} }

  /* ── 상태 ──────────────────────────────────────────────── */
  var state = {
    mode: 'free',
    topics: [],
    idx: 0,
    score: 0,
    rounds: [],
    locked: true,
    timerId: null,
    endAt: 0,
    lastSec: ROUND_SEC
  };

  var hudScore = $('hudScore'), hudRound = $('hudRound'), btnSound = $('btnSound');
  var timerBar = $('timerBar'), timerNum = $('timerNum'), timerRow = document.querySelector('.timerRow');
  var qCat = $('qCat'), qText = $('qText'), qRound = $('qRound');
  var answerForm = $('answerForm'), answerInput = $('answerInput'), hintLine = $('hintLine');
  var revealCard = $('revealCard'), rvBadge = $('rvBadge'), rvTier = $('rvTier'), rvAns = $('rvAns'), rvPts = $('rvPts'), rvDesc = $('rvDesc'), rvMore = $('rvMore');
  var btnNext = $('btnNext'), btnCopy = $('btnCopy'), btnRetry = $('btnRetry'), btnNew = $('btnNew');

  /* ── 화면 전환 ─────────────────────────────────────────── */
  function show(name) {
    Object.keys(screens).forEach(function (k) {
      screens[k].classList.toggle('hidden', k !== name);
    });
  }

  function updateScoreHud() { hudScore.textContent = state.score; }

  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }

  /* ── 사운드 버튼 ───────────────────────────────────────── */
  function syncSound() {
    var on = Sfx.isOn();
    btnSound.textContent = on ? '🔊' : '🔇';
    btnSound.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  btnSound.addEventListener('click', function () {
    Sfx.unlock();
    var next = !Sfx.isOn();
    Sfx.setOn(next); saveSound(next); syncSound();
    if (next) Sfx.click();
    toast(next ? '소리를 켰어요 🔊' : '소리를 껐어요 🔇');
  });

  /* ── 타이머 ────────────────────────────────────────────── */
  function stopTimer() {
    if (state.timerId) { cancelAnimationFrame(state.timerId); state.timerId = null; }
  }
  function startTimer() {
    stopTimer();
    state.endAt = performance.now() + ROUND_SEC * 1000;
    state.lastSec = ROUND_SEC;
    timerBar.className = '';
    timerNum.className = '';
    timerNum.textContent = ROUND_SEC;
    timerBar.style.transform = 'scaleX(1)';
    function step(now) {
      if (state.locked) return;
      var left = Math.max(0, state.endAt - now);
      var ratio = left / (ROUND_SEC * 1000);
      timerBar.style.transform = 'scaleX(' + ratio.toFixed(4) + ')';
      if (ratio <= 0.25) { if (timerBar.className !== 'danger') { timerBar.className = 'danger'; timerNum.className = 'danger'; } }
      else if (ratio <= 0.5) { if (timerBar.className !== 'warn') { timerBar.className = 'warn'; } }
      var sec = Math.ceil(left / 1000);
      if (sec !== state.lastSec) {
        state.lastSec = sec;
        timerNum.textContent = sec;
        if (sec <= 5 && sec > 0) Sfx.tick();
      }
      if (left <= 0) { submitRound(true); return; }
      state.timerId = requestAnimationFrame(step);
    }
    state.timerId = requestAnimationFrame(step);
  }

  /* ── 라운드 시작 ───────────────────────────────────────── */
  function startRound() {
    var t = state.topics[state.idx];
    state.locked = false;
    state.current = t;

    show('play');
    screens.play.classList.remove('revealing');

    qCat.textContent = t.cat;
    qText.textContent = t.emoji + ' ' + t.q;
    qRound.textContent = '라운드 ' + (state.idx + 1) + ' / ' + ROUNDS;
    hudRound.textContent = (state.idx + 1) + ' / ' + ROUNDS;

    answerInput.value = '';
    answerInput.disabled = false;
    answerForm.classList.remove('hidden');
    hintLine.classList.remove('hidden');
    revealCard.classList.add('hidden');
    timerRow.classList.remove('hidden');

    updateScoreHud();
    startTimer();

    setTimeout(function () {
      if (state.locked) return;
      try { answerInput.focus({ preventScroll: true }); } catch (e) { try { answerInput.focus(); } catch (e2) {} }
    }, 50);
  }

  /* ── 판정·공개 ─────────────────────────────────────────── */
  function examplesHtml(topic, exclude, tierKey) {
    var picks = [], used = {};
    ['r', 'd', 'k'].forEach(function (tk) {
      if (tk === tierKey) return;
      var arr = (topic[tk] || []).filter(function (a) { return a !== exclude && !used[a]; });
      if (arr.length) {
        var a = arr[Math.floor(Math.random() * arr.length)];
        used[a] = 1;
        picks.push(TIERS[tk].emoji + ' ' + a);
      }
    });
    if (!picks.length) return '';
    return '다른 사람들은 이런 답도! ' + picks.join(' · ');
  }

  function submitRound(timeout) {
    if (state.locked) return;
    state.locked = true;
    stopTimer();
    if (timeout) { timerBar.style.transform = 'scaleX(0)'; timerNum.textContent = '0'; }

    var raw = timeout ? '' : answerInput.value;
    var res = judge(state.current, raw);
    var tier = TIERS[res.tier];
    state.score += tier.pts;
    state.rounds.push({ topic: state.current, answer: res.ans, tier: res.tier, pts: tier.pts, timeout: !!timeout });

    answerInput.blur();
    answerInput.disabled = true;
    answerForm.classList.add('hidden');
    hintLine.classList.add('hidden');
    timerRow.classList.add('hidden');
    screens.play.classList.add('revealing');

    revealCard.className = 'revealCard tier-' + res.tier;
    rvBadge.textContent = tier.emoji;
    rvTier.textContent = tier.name;
    rvAns.textContent = res.tier === 'x' ? '시간 초과!' : '“' + res.ans + '”';
    rvPts.textContent = (tier.pts > 0 ? '+' : '') + tier.pts;
    rvDesc.textContent = tier.desc;
    rvMore.textContent = examplesHtml(state.current, res.ans, res.tier);
    btnNext.textContent = state.idx >= ROUNDS - 1 ? '결과 보기 🏆' : '다음 라운드 →';

    updateScoreHud();
    Sfx.submit();
    Sfx.reveal(res.tier);
    revealCard.classList.remove('hidden');
  }

  function nextRound() {
    Sfx.click();
    if (state.idx >= ROUNDS - 1) { showResult(); return; }
    state.idx++;
    startRound();
  }

  /* ── 결과 ──────────────────────────────────────────────── */
  function rankFor(score) {
    for (var i = 0; i < RANKS.length; i++) if (score >= RANKS[i].min) return RANKS[i];
    return RANKS[RANKS.length - 1];
  }

  function shareText(rank) {
    var emo = state.rounds.map(function (r) { return TIERS[r.tier].emoji; }).join('');
    return [
      '🐋 레어 픽 퀴즈' + (state.mode === 'daily' ? ' · 오늘의 챌린지' : ''),
      emo,
      state.score + '/' + MAX_SCORE + '점 · ' + rank.emoji + ' ' + rank.title,
      POST_URL
    ].join('\n');
  }

  function showResult() {
    stopTimer();
    state.locked = true;
    show('result');
    app.classList.remove('on', 'start');
    app.classList.add('result');

    var rank = rankFor(state.score);
    $('resKicker').textContent = state.mode === 'daily' ? '오늘의 챌린지 완료' : '자유 연습 완료';
    $('resRank').textContent = rank.emoji + ' ' + rank.title;
    $('resScore').textContent = state.score;

    var emoRow = $('resEmoji');
    emoRow.innerHTML = '';
    state.rounds.forEach(function (r) {
      var s = document.createElement('span');
      s.textContent = TIERS[r.tier].emoji;
      s.title = r.topic.short + ' · ' + TIERS[r.tier].name;
      emoRow.appendChild(s);
    });

    var list = $('resList');
    list.innerHTML = '';
    state.rounds.forEach(function (r, i) {
      var row = document.createElement('div');
      row.className = 'resRow';
      var e = document.createElement('span'); e.className = 'rEmoji'; e.textContent = TIERS[r.tier].emoji;
      var t = document.createElement('span'); t.className = 'rTopic'; t.textContent = (i + 1) + '. ' + r.topic.short;
      var a = document.createElement('span'); a.className = 'rAns'; a.textContent = r.tier === 'x' ? '무응답' : r.answer;
      var p = document.createElement('span'); p.className = 'rPts'; p.textContent = r.pts + '점';
      row.appendChild(e); row.appendChild(t); row.appendChild(a); row.appendChild(p);
      list.appendChild(row);
    });

    var prev = loadBest();
    var isNew = !prev || state.score > prev.score;
    var best = isNew ? { score: state.score, date: kstDateStr(), mode: state.mode } : prev;
    if (isNew) saveBest(best);
    $('resNew').classList.toggle('hidden', !isNew || state.score === 0);
    $('resBest').textContent = best.score + '점' + (best.date ? ' (' + best.date.slice(5).replace('-', '.') + ')' : '');
    refreshStartBest();

    Sfx.finish();
  }

  /* ── 복사하기 ──────────────────────────────────────────── */
  function copyText(text) {
    function done(ok) {
      if (ok) toast('결과를 복사했어요! 친구에게 붙여넣어 보세요 📋');
      else toast('복사가 안 됐어요. 화면을 길게 눌러 복사해 주세요.');
    }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.top = '-1000px'; ta.style.left = '0';
      document.body.appendChild(ta);
      ta.focus(); ta.select();
      try { ta.setSelectionRange(0, text.length); } catch (e) {}
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      return ok;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(fallback()); });
    } else {
      done(fallback());
    }
  }
  btnCopy.addEventListener('click', function () {
    Sfx.click();
    copyText(shareText(rankFor(state.score)));
  });

  /* ── 시작 화면 ─────────────────────────────────────────── */
  function refreshStartBest() {
    var b = loadBest();
    $('startBest').textContent = b ? b.score + '점' : '아직 없음';
  }
  function refreshToday() {
    var d = kstNow();
    var days = ['일', '월', '화', '수', '목', '금', '토'];
    $('todayTag').textContent = (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일 ' + days[d.getUTCDay()] + '요일 문제';
  }

  /* ── 게임 시작 ─────────────────────────────────────────── */
  function begin(topics, mode) {
    state.mode = mode;
    state.topics = topics;
    state.idx = 0;
    state.score = 0;
    state.rounds = [];
    state.locked = false;
    screens.play.classList.remove('revealing');
    app.classList.remove('start', 'result');
    app.classList.add('on');
    updateScoreHud();
    startRound();
  }

  function startGame(mode) {
    Sfx.unlock(); Sfx.start();
    begin(mode === 'daily' ? pickDaily() : pickRandom(), mode);
  }

  $('btnDaily').addEventListener('click', function () { startGame('daily'); });
  $('btnFree').addEventListener('click', function () { startGame('free'); });
  btnNext.addEventListener('click', nextRound);
  btnRetry.addEventListener('click', function () {
    Sfx.start();
    begin(state.topics.slice(), state.mode);
  });
  btnNew.addEventListener('click', function () { startGame('free'); });

  answerForm.addEventListener('submit', function (e) {
    e.preventDefault();
    if (state.locked) return;
    submitRound(false);
  });
  answerInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.isComposing) e.preventDefault();
  });
  document.addEventListener('pointerdown', function () { Sfx.unlock(); }, { once: true });

  /* ── 초기화 ────────────────────────────────────────────── */
  (function init() {
    var s = loadSound();
    Sfx.setOn(s);
    syncSound();
    refreshStartBest();
    refreshToday();
    show('start');
    app.className = 'start';
  })();
})();
