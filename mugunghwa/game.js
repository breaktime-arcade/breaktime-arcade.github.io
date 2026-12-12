/* 무궁화꽃이 피었습니다 (Mugunghwa) - 쉬는시간 오락실
   © 2026 쉬는시간 오락실 (smile-willow.tistory.com). All rights reserved. */
(() => {
  'use strict';

  // ===== 설정 =====
  const SYL = ['무', '궁', '화', '꽃', '이', '피', '었', '습', '니', '다'];
  const W = 960, H = 560;                 // 논리 해상도
  const START = 80, GOAL = 790;           // 출발선 / 술래 터치선
  const TIME_LIMIT = 60;
  const KEY_BEST = 'mugunghwa.best', KEY_SOUND = 'mugunghwa.sound', KEY_DIFF = 'mugunghwa.diff';
  const DIFFS = {
    easy:   { label:'쉬움', syl:0.42, grace:0.30, face:[0.7,1.1], ai:0.82, time:75, fake:0 },
    normal: { label:'보통', syl:0.33, grace:0.18, face:[0.85,1.6], ai:1.0, time:60, fake:0.08 },
    hard:   { label:'어려움', syl:0.25, grace:0.10, face:[1.0,1.9], ai:1.14, time:50, fake:0.2 }
  };
  const D = () => DIFFS[diffKey];

  // ===== 저장소 (gonggi 방식) =====
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 무시 */ } }
  };
  let soundOn = store.get(KEY_SOUND, '1') === '1';
  let diffKey = store.get(KEY_DIFF, 'normal'); if (!DIFFS[diffKey]) diffKey = 'normal';
  let best = parseFloat(store.get(KEY_BEST, '')) || null;

  // ===== 요소 =====
  const $ = id => document.getElementById(id);
  const canvas = $('game'), ctx = canvas.getContext('2d');
  const hud = $('hud'), hudTime = $('hudTime'), hudRank = $('hudRank'), hudBest = $('hudBest');
  const chantEl = $('chant'), runBtn = $('runBtn');

  // ===== 화면 배치 (캔버스 비율 유지, DPR 대응) =====
  function layout() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
    canvas.style.width = Math.floor(W * scale) + 'px';
    canvas.style.height = Math.floor(H * scale) + 'px';
    canvas.width = Math.round(W * scale * dpr);
    canvas.height = Math.round(H * scale * dpr);
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
  }
  window.addEventListener('resize', layout);
  layout();

  // ===== 효과음 (Web Audio 합성, 파일 없음) =====
  let ac = null;
  function ensureAudio() {
    if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ac = null; } }
    if (ac && ac.state === 'suspended') ac.resume();
  }
  function beep(freq, dur, type, gain) {
    if (!soundOn) return;
    ensureAudio(); if (!ac) return;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine'; o.frequency.value = freq;
    g.gain.value = gain || 0.05;
    o.connect(g); g.connect(ac.destination); o.start();
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + (dur || 0.08));
    o.stop(ac.currentTime + (dur || 0.08));
  }
  function syncMute() { $('mute').textContent = soundOn ? '소리 켬' : '소리 끔'; }
  $('mute').addEventListener('click', () => {
    soundOn = !soundOn; store.set(KEY_SOUND, soundOn ? '1' : '0'); syncMute();
    if (soundOn) beep(660, 0.08); else stopVoice();
  });
  syncMute();
  // ===== 실제 음성 (브라우저 TTS, 한국어) =====
  let koVoice = null;
  function pickVoice(){ try{ const vs=speechSynthesis.getVoices(); koVoice=vs.find(v=>/ko/i.test(v.lang)&&/female|여성|yuna|seoyeon|sunhi/i.test(v.name))||vs.find(v=>/^ko/i.test(v.lang))||null; }catch(e){} }
  if('speechSynthesis' in window){ pickVoice(); speechSynthesis.onvoiceschanged=pickVoice; }
  function speak(text, rate, pitch){
    if(!soundOn || !('speechSynthesis' in window)) return;
    try{
      speechSynthesis.cancel();
      const u=new SpeechSynthesisUtterance(text);
      u.lang='ko-KR'; if(koVoice) u.voice=koVoice;
      u.rate=rate||1; u.pitch=pitch||1.25; u.volume=1;
      speechSynthesis.speak(u);
    }catch(e){}
  }
  // 실제 녹음된 외침 음성 (파일 없이 코드에 포함). 글자는 음성 재생 위치에 맞춰 표시된다.
  const CHANT_B64 = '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';
  const chantAudio = new Audio('data:audio/mpeg;base64,' + CHANT_B64);
  chantAudio.preload = 'auto';
  let fakeAt = -1;
  function showSyl(){ chantEl.textContent = SYL.slice(0, syl+1).join(' ') + '…'; }
  function startChant(){
    phase='chant'; syl=0; sylTimer=0; chantSeq++;
    sylSpeed = Math.max(0.15, (D().syl - level*0.015) - Math.random()*0.05);
    fakeAt = (Math.random() < D().fake) ? 6 + Math.floor(Math.random()*3) : -1;
    stopVoice(); showSyl();
    if(soundOn){
      try{
        chantAudio.pause(); chantAudio.currentTime=0;
        const dur = chantAudio.duration || 1.89;
        chantAudio.playbackRate = Math.max(0.7, Math.min(1.7, dur/(SYL.length*sylSpeed)));
        chantAudio.preservesPitch = true;
        const seq=chantSeq;
        chantAudio.onended=()=>{ if(seq===chantSeq && state==='play' && phase==='chant') toFace(); };
        chantAudio.play().catch(()=>{});
      }catch(e){}
    }
  }
  function toFace(){
    phase='face'; faceTimer=0;
    faceDur = D().face[0] + Math.random()*(D().face[1]-D().face[0]);
    chantSeq++; stopVoice();
    chantEl.textContent='👀 무궁화꽃이 피었습니다!';
    beep(990,0.16,'square',0.06);
  }
  function advanceSyl(){ // 소리 끔 모드 전용 타이머 진행
    sylTimer=0; syl++;
    if(syl>=SYL.length || syl===fakeAt) toFace(); else showSyl();
  }
  function stopVoice(){ try{ chantAudio.pause(); }catch(e){} try{ if('speechSynthesis' in window) speechSynthesis.cancel(); }catch(e){} }

  // ===== 상태 =====
  let state = 'menu';            // menu | play | over
  let phase = 'chant';           // chant(외치는 중) | face(돌아봄)
  let syl = 0, sylTimer = 0, sylSpeed = 0.32, faceTimer = 0, faceDur = 1.1, chantSeq = 0;
  let elapsed = 0, holding = false, level = 1, caughtFlash = 0, lastT = 0;
  let runners = [];

  function mk(name, y, color, emoji, isPlayer, skill) {
    return { name, y, color, emoji, isPlayer, skill, pos: START, vel: 0,
             caught: 0, aiHold: false, aiThink: 0, finished: false, rank: 0, time: null };
  }
  function reset() {
    runners = [
      mk('나',   430, '#ff5d8f', '🙋', true,  1),
      mk('민준', 330, '#4dabf7', '🧢', false, 0.86),
      mk('서연', 230, '#ffd43b', '🎀', false, 0.92),
      mk('지훈', 140, '#69db7c', '⚽', false, 0.80)
    ];
    elapsed = 0; syl = 0; phase = 'chant'; sylTimer = 0;
    sylSpeed = Math.max(0.16, D().syl - level * 0.015);
    holding = false;
    hudBest.textContent = best ? best.toFixed(1) + '초' : '-';
    $('best').textContent = best ? '🏆 최고 기록 ' + best.toFixed(1) + '초' : '';
  }

  // ===== 그리기 =====
  function person(px, py, color, emoji, running, caught) {
    ctx.save(); ctx.translate(px, py);
    ctx.fillStyle = 'rgba(0,0,0,.18)';
    ctx.beginPath(); ctx.ellipse(0, 36, 24, 7, 0, 0, 7); ctx.fill();
    const bob = running ? Math.sin(performance.now() / 70) * 4 : 0;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.roundRect(-16, -6 + bob, 32, 38, 12); ctx.fill();
    ctx.strokeStyle = '#241a2c'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#ffe0bd';
    ctx.beginPath(); ctx.arc(0, -24 + bob, 17, 0, 7); ctx.fill(); ctx.stroke();
    ctx.font = '20px serif'; ctx.textAlign = 'center';
    ctx.fillText(emoji, 0, -38 + bob);
    ctx.strokeStyle = '#241a2c'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    const sw = running ? Math.sin(performance.now() / 70) * 14 : 4;
    ctx.beginPath();
    ctx.moveTo(-6, 30); ctx.lineTo(-6 + sw, 48);
    ctx.moveTo(8, 30); ctx.lineTo(8 - sw, 48);
    ctx.stroke();
    if (caught > 0) { ctx.font = 'bold 26px sans-serif'; ctx.fillText('💦', 26, -34); }
    ctx.restore();
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    // 해·구름
    ctx.fillStyle = '#fff3bf'; ctx.beginPath(); ctx.arc(886, 60, 34, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    [[150, 66], [340, 44], [610, 72]].forEach(p => {
      ctx.beginPath();
      ctx.ellipse(p[0], p[1], 54, 20, 0, 0, 7);
      ctx.ellipse(p[0] + 38, p[1] + 4, 40, 16, 0, 0, 7);
      ctx.fill();
    });
    // 학교 건물
    ctx.fillStyle = '#f1c6a5'; ctx.fillRect(28, 118, 204, 146);
    ctx.fillStyle = '#c0392b';
    ctx.beginPath(); ctx.moveTo(16, 120); ctx.lineTo(130, 70); ctx.lineTo(244, 120); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#dff4ff';
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) ctx.fillRect(50 + i * 60, 142 + j * 56, 40, 36);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 18px "Jua",sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('쉬는시간 초등학교', 130, 102);
    // 레인
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 4; ctx.setLineDash([14, 12]);
    runners.forEach(r => { ctx.beginPath(); ctx.moveTo(START, r.y + 52); ctx.lineTo(GOAL, r.y + 52); ctx.stroke(); });
    ctx.setLineDash([]);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 16px "Jua",sans-serif';
    ctx.fillText('출발', START, 522); ctx.fillText('술래 터치!', GOAL, 522);
    // 나무 + 술래
    ctx.fillStyle = '#8d5a2b'; ctx.fillRect(862, 220, 26, 220);
    ctx.fillStyle = '#2f9e44';
    ctx.beginPath(); ctx.arc(875, 176, 84, 0, 7); ctx.arc(816, 210, 52, 0, 7); ctx.arc(934, 210, 52, 0, 7); ctx.fill();
    ctx.font = '24px serif';
    for (let i = 0; i < 5; i++) ctx.fillText('🌸', 816 + i * 30, 142 + ((i * 37) % 70));
    const facing = phase === 'face' && state === 'play';
    ctx.save(); ctx.translate(832, 420);
    ctx.fillStyle = '#845ef7';
    ctx.beginPath(); ctx.roundRect(-18, -8, 36, 44, 13); ctx.fill();
    ctx.strokeStyle = '#241a2c'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#ffe0bd'; ctx.beginPath(); ctx.arc(0, -28, 19, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#241a2c';
    if (facing) {
      ctx.beginPath(); ctx.arc(-7, -30, 3, 0, 7); ctx.arc(7, -30, 3, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(0, -18, 6, 0, Math.PI); ctx.stroke();
    } else {
      ctx.font = '17px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('🙈', 0, -22);
    }
    ctx.font = 'bold 16px "Jua",sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('술래', 0, 60); ctx.restore();
    if (facing) { ctx.fillStyle = 'rgba(255,60,60,.10)'; ctx.fillRect(START, 70, GOAL - START, 440); }
    // 주자
    runners.slice().sort((a, b) => a.y - b.y)
      .forEach(r => person(r.pos, r.y, r.color, r.emoji, r.vel > 18, r.caught));
    ctx.fillStyle = '#241a2c'; ctx.font = 'bold 15px "Jua",sans-serif'; ctx.textAlign = 'left';
    runners.forEach(r => ctx.fillText((r.isPlayer ? '⭐ ' : '') + r.name, 12, r.y + 6));
    if (caughtFlash > 0) { ctx.fillStyle = 'rgba(255,0,0,' + (caughtFlash * 0.25) + ')'; ctx.fillRect(0, 0, W, H); }
  }

  // ===== 게임 진행 =====
  function finish(r) {
    r.finished = true; r.time = elapsed;
    r.rank = runners.filter(o => o.finished).length;
    if (r.isPlayer) {
      if (!best || elapsed < best) { best = elapsed; store.set(KEY_BEST, String(best)); }
      beep(880, 0.25, 'sine', 0.08); setTimeout(() => beep(1174, 0.3), 160);
      gameOver(true);
    }
  }
  function caught(r) {
    r.pos = START; r.vel = 0; r.caught = 1.2;
    if (r.isPlayer) {
      caughtFlash = 1;
      chantEl.textContent = '👀 걸렸다!';
      beep(180, 0.25, 'sawtooth', 0.07); speak('걸렸다!', 1.15, 1.35);
    }
  }
  function gameOver(won) {
    state = 'over'; holding = false; chantSeq++; stopVoice();
    hud.classList.add('hide'); chantEl.classList.add('hide'); runBtn.classList.add('hide');
    const me = runners[0];
    $('resTitle').textContent = won ? '🎉 술래 터치! 승리!' : '🔔 쉬는시간 끝!';
    $('resWhy').textContent = won
      ? elapsed.toFixed(1) + '초 만에 도착했어요. 다음 판은 술래가 더 빨리 외쳐요.'
      : '종이 쳤어요. 다음 쉬는시간에 다시 도전해요.';
    const sorted = runners.slice().sort((a, b) =>
      (a.finished ? a.time : 999 - a.pos / 100) - (b.finished ? b.time : 999 - b.pos / 100));
    $('resList').innerHTML = sorted.map((r, i) =>
      '<div class="row' + (r.isPlayer ? ' me' : '') + '"><span>' + (i + 1) + '등 ' + r.emoji + ' ' + r.name +
      '</span><span>' + (r.finished ? r.time.toFixed(1) + '초' : '도착 못 함') + '</span></div>').join('');
    if (won) level++;
    $('result').classList.remove('hide');
  }
  function start() {
    ensureAudio(); reset();
    state = 'play';
    $('title').classList.add('hide'); $('result').classList.add('hide');
    hud.classList.remove('hide'); chantEl.classList.remove('hide'); runBtn.classList.remove('hide');
    startChant();
  }

  function step(ts) {
    requestAnimationFrame(step);
    const dt = Math.min(0.05, (ts - lastT) / 1000 || 0); lastT = ts;
    if (caughtFlash > 0) caughtFlash -= dt * 2;

    if (state === 'play') {
      elapsed += dt;
      hudTime.textContent = Math.max(0, Math.ceil(D().time - elapsed));
      const me = runners[0];
      hudRank.textContent = 1 + runners.filter(r => !r.isPlayer && r.pos > me.pos).length;
      if (elapsed >= D().time) gameOver(false);

      if (phase === 'chant') {
        if (soundOn && !chantAudio.paused) {
          // 글자 타이핑을 음성 재생 위치에 정확히 맞춘다
          const dur = chantAudio.duration || 1.89;
          const idx = Math.min(SYL.length-1, Math.floor(chantAudio.currentTime/dur*SYL.length));
          if (idx !== syl) { syl = idx; showSyl(); }
          if (fakeAt > 0 && syl >= fakeAt) toFace();
        } else {
          sylTimer += dt;
          if (sylTimer >= sylSpeed) advanceSyl();
        }
      } else { // face: 돌아본 상태. 0.16초의 반응 여유 뒤에 움직이면 걸림
        faceTimer += dt;
        if (faceTimer > D().grace) runners.forEach(r => { if (!r.finished && r.vel > 42) caught(r); });
        if (faceTimer >= faceDur) startChant();
      }

      runners.forEach(r => {
        if (r.caught > 0) r.caught -= dt;
        if (r.finished) return;
        let want = false;
        if (r.isPlayer) want = holding;
        else {
          r.aiThink -= dt;
          if (r.aiThink <= 0) {
            r.aiThink = 0.08 + Math.random() * 0.14;
            r.aiHold = phase === 'chant' ? Math.random() < r.skill + 0.18 : Math.random() < 0.05;
          }
          want = r.aiHold;
        }
        const maxVel = want ? (150 * r.skill + 35) * (r.isPlayer ? 1 : D().ai) : 150;
        r.vel = Math.max(0, Math.min(maxVel, r.vel + (want ? 520 : -900) * dt));
        r.pos += r.vel * dt;
        if (r.pos >= GOAL) { r.pos = GOAL; finish(r); }
      });
    }
    draw();
  }

  // ===== 조작 =====
  function hold(v) {
    holding = v;
    runBtn.textContent = v ? '🏃 달리는 중… 떼면 얼음!' : '꾹 눌러 달리기 🏃';
  }
  runBtn.addEventListener('pointerdown', e => { e.preventDefault(); hold(true); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => runBtn.addEventListener(ev, () => hold(false)));
  canvas.addEventListener('pointerdown', () => { if (state === 'play') hold(true); });
  canvas.addEventListener('pointerup', () => hold(false));
  window.addEventListener('keydown', e => {
    if (e.code === 'Space') { e.preventDefault(); if (state === 'play') hold(true); }
  });
  window.addEventListener('keyup', e => { if (e.code === 'Space') hold(false); });

  $('btnStart').addEventListener('click', start);
  $('btnRetry').addEventListener('click', start);
  $('btnHome').addEventListener('click', () => {
    state = 'menu'; level = 1; reset();
    $('result').classList.add('hide'); $('title').classList.remove('hide');
  });

  // 난이도 선택
  function syncDiff(){
    document.querySelectorAll('.diffBtn').forEach(b=>b.classList.toggle('on', b.dataset.diff===diffKey));
    const el=$('diffDesc'); if(el) el.textContent = diffKey==='easy' ? '천천히 외치고, 멈출 여유가 많아요 · 75초' : diffKey==='hard' ? '빠르게 외치고, 가짜로 돌아보기도 해요 · 50초' : '기본 속도예요 · 60초';
  }
  document.querySelectorAll('.diffBtn').forEach(b=>b.addEventListener('click',()=>{
    diffKey=b.dataset.diff; store.set(KEY_DIFF,diffKey); level=1; syncDiff(); reset();
    speak(D().label, 1.1, 1.3);
  }));
  syncDiff();
  reset();
  requestAnimationFrame(step);
})();
