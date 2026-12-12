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
  // 음절 하나를 말하고, 말이 끝나면 다음 음절로 넘어간다 (음성·글자 동기화)
  function speakSyl(){
    if(!soundOn || !('speechSynthesis' in window)) return;
    try{
      const u=new SpeechSynthesisUtterance(SYL[syl]);
      u.lang='ko-KR'; if(koVoice) u.voice=koVoice;
      u.rate=Math.max(0.7, Math.min(2.3, 0.40/sylSpeed));
      u.pitch=1.25 + syl*0.02; u.volume=1;
      const seq=chantSeq;
      u.onend=()=>{ if(seq===chantSeq && state==='play' && phase==='chant') advanceSyl(); };
      u.onerror=()=>{ if(seq===chantSeq && state==='play' && phase==='chant') advanceSyl(); };
      speechSynthesis.speak(u);
    }catch(e){}
  }
  function showSyl(){ chantEl.textContent = SYL.slice(0, syl+1).join(' ') + '…'; }
  function startChant(){
    phase='chant'; syl=0; sylTimer=0; chantSeq++;
    sylSpeed = Math.max(0.15, (D().syl - level*0.015) - Math.random()*0.05);
    stopVoice(); showSyl(); speakSyl();
  }
  function advanceSyl(){
    sylTimer=0; syl++;
    const fakeTurn = syl>=6 && syl<SYL.length && Math.random() < D().fake*0.25;
    if(syl>=SYL.length || fakeTurn){
      phase='face'; faceTimer=0;
      faceDur = D().face[0] + Math.random()*(D().face[1]-D().face[0]);
      chantSeq++; stopVoice();
      chantEl.textContent='👀 무궁화꽃이 피었습니다!';
      beep(990,0.16,'square',0.06);
    } else { showSyl(); speakSyl(); }
  }
  function stopVoice(){ try{ if('speechSynthesis' in window) speechSynthesis.cancel(); }catch(e){} }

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
        // 음성이 켜져 있으면 음절 음성이 끝날 때 넘어가고, 타이머는 안전장치로만 쓴다
        sylTimer += dt;
        const voiceMode = soundOn && ('speechSynthesis' in window);
        if (sylTimer >= (voiceMode ? sylSpeed*2.6 : sylSpeed)) advanceSyl();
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
