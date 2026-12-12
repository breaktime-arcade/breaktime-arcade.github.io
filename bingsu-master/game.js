/* =========================================================================
   빙수 마스터 (Bingsu Master)
   · Three.js r160 / WebGL2 · ACES 톤매핑 · PCFSoft 그림자 · 블룸 포스트프로세싱
   · 절차적 캔버스 텍스처로 만든 빙수 토핑 디오라마
   · 타이밍 쌓기: 좌우로 왕복하는 토핑을 떨어뜨려 겹치는 만큼만 남긴다
   ========================================================================= */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as BGU from 'three/addons/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/* ── 상수 ─────────────────────────────────────────────────────────────── */
const CAPTURE = new URLSearchParams(location.search).has('capture');
const IS_TOUCH = matchMedia('(hover: none)').matches || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
const START_W = 2.60;          // 첫 토핑 폭
const BASE_HALF = 1.32;        // 베이스 우유얼음 반폭
const BASE_TOP = 1.74;         // 베이스 윗면 높이
const MIN_HALF = 0.27;         // 이보다 좁아지면 붕괴
const GRAV = 32;               // 낙하 가속
const SCOOP_Y = 1.55;          // 집게가 층 위로 떠 있는 높이
const SAVE_L = 'bingsu_best_layers_v1';
const SAVE_S = 'bingsu_best_score_v1';
const SAVE_M = 'bingsu_mute_v1';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const rnd = (a = 0, b = 1) => a + Math.random() * (b - a);
const easeOut = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);

/* ── DOM ──────────────────────────────────────────────────────────────── */
const $ = id => document.getElementById(id);
const el = {
  canvas: $('gl'),
  hudLayers: $('hudLayers'), hudScore: $('hudScore'), hudBest: $('hudBest'),
  chipBest: $('chipBest'),
  btnSound: $('btnSound'),
  combo: $('combo'), comboNum: $('comboNum'),
  toast: $('toast'),
  title: $('titleScreen'), over: $('overScreen'),
  btnStart: $('btnStart'), btnRetry: $('btnRetry'), btnHome: $('btnHome'),
  titleBest: $('titleBest'),
  goLayers: $('goLayers'), goScore: $('goScore'), goRank: $('goRank'),
  goBestLayers: $('goBestLayers'), goBestScore: $('goBestScore'), goNew: $('goNew'),
  dropHint: $('dropHint'),
  loading: $('loading'), glFail: $('glFail'), ctxLost: $('ctxLost')
};

/* ── 저장값 ───────────────────────────────────────────────────────────── */
const best = { layers: 0, score: 0 };
try { best.layers = parseInt(localStorage.getItem(SAVE_L) || '0', 10) || 0; } catch (e) {}
try { best.score = parseInt(localStorage.getItem(SAVE_S) || '0', 10) || 0; } catch (e) {}
let muted = false;
try { muted = localStorage.getItem(SAVE_M) === '1'; } catch (e) {}

/* =========================================================================
   사운드 (Web Audio 실시간 합성)
   ========================================================================= */
const SFX = {
  ctx: null, master: null, noiseBuf: null,
  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = muted ? 0 : 0.55;
    this.master.connect(this.ctx.destination);
    const len = Math.floor(this.ctx.sampleRate * 0.8);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
  },
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); },
  setMuted(m) { muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.55; },
  tone(freq, dur, { type = 'sine', vol = 0.2, slide = 0, delay = 0, atk = 0.006 } = {}) {
    if (!this.ctx || muted) return;
    const t0 = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.master);
    o.start(t0); o.stop(t0 + dur + 0.03);
  },
  noise(dur, { vol = 0.12, freq = 1200, q = 0.9, type = 'bandpass', delay = 0 } = {}) {
    if (!this.ctx || muted) return;
    const t0 = this.ctx.currentTime + delay;
    const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(t0); s.stop(t0 + dur + 0.02);
  },
  drop() { this.tone(880, 0.07, { type: 'sine', vol: 0.07, slide: -420 }); this.noise(0.06, { vol: 0.05, freq: 2400 }); },
  land(power = 1) {
    this.tone(150 * (0.9 + power * 0.15), 0.2, { type: 'sine', vol: 0.16 * power, slide: -70 });
    this.noise(0.14, { vol: 0.09 * power, freq: 620, q: 0.7 });
  },
  cut() { this.noise(0.16, { vol: 0.075, freq: 2800, q: 0.8, type: 'highpass' }); },
  perfect(combo) {
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const n = scale[Math.min(combo - 1, scale.length - 1)] || 0;
    const f = 659.25 * Math.pow(2, n / 12);
    this.tone(f, 0.22, { type: 'triangle', vol: 0.13 });
    this.tone(f * 1.5, 0.26, { type: 'sine', vol: 0.09, delay: 0.055 });
    this.tone(f * 2, 0.3, { type: 'sine', vol: 0.05, delay: 0.1 });
  },
  fever() {
    [0, 4, 7, 12, 16, 19].forEach((n, i) => {
      this.tone(523.25 * Math.pow(2, n / 12), 0.24, { type: 'triangle', vol: 0.1, delay: i * 0.07 });
    });
  },
  start() {
    [0, 5, 9].forEach((n, i) => this.tone(523.25 * Math.pow(2, n / 12), 0.18, { type: 'triangle', vol: 0.1, delay: i * 0.08 }));
  },
  over() {
    [0, -3, -7, -12].forEach((n, i) => this.tone(523.25 * Math.pow(2, n / 12), 0.45, { type: 'sine', vol: 0.14, delay: i * 0.13 }));
    this.noise(0.6, { vol: 0.05, freq: 900, q: 0.6, delay: 0.1 });
  }
};

/* =========================================================================
   절차적 캔버스 텍스처
   ========================================================================= */
function cv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

function dotField(ctx, w, h, n, color, r0, r1, alpha = 1) {
  ctx.save();
  ctx.fillStyle = color; ctx.globalAlpha = alpha;
  for (let i = 0; i < n; i++) {
    ctx.beginPath();
    ctx.arc(Math.random() * w, Math.random() * h, r0 + Math.random() * (r1 - r0), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function star(ctx, x, y, r, color, alpha = 1) {
  ctx.save();
  ctx.translate(x, y); ctx.strokeStyle = color; ctx.globalAlpha = alpha;
  ctx.lineWidth = Math.max(0.8, r * 0.28); ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(r, 0); ctx.stroke();
  }
  ctx.restore();
}

function texSnow() {
  const s = 512, c = cv(s, s), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, s, s);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, '#f2fbff'); g.addColorStop(1, '#dff1ff');
  x.fillStyle = g; x.fillRect(0, 0, s, s);
  for (let i = 0; i < 90; i++) {
    const r = 12 + Math.random() * 60;
    const rg = x.createRadialGradient(Math.random() * s, Math.random() * s, 0, 0, 0, r);
    rg.addColorStop(0, 'rgba(150,205,255,.14)'); rg.addColorStop(1, 'rgba(150,205,255,0)');
    x.save(); x.translate(0, 0); x.fillStyle = rg;
    x.beginPath(); x.arc(Math.random() * s, Math.random() * s, r, 0, 6.28); x.fill(); x.restore();
  }
  for (let i = 0; i < 220; i++) star(x, Math.random() * s, Math.random() * s, 1.5 + Math.random() * 4, 'rgba(255,255,255,.9)', 0.35 + Math.random() * 0.5);
  dotField(x, s, s, 900, 'rgba(255,255,255,.85)', 0.4, 1.5, 0.7);
  dotField(x, s, s, 300, 'rgba(160,210,255,.45)', 0.6, 2.2, 0.7);
  return c;
}

function texBean() {
  const s = 512, c = cv(s, s), x = c.getContext('2d');
  x.fillStyle = '#58292b'; x.fillRect(0, 0, s, s);
  for (let i = 0; i < 260; i++) {
    const px = Math.random() * s, py = Math.random() * s;
    const rx = 10 + Math.random() * 16, ry = rx * (0.55 + Math.random() * 0.3);
    x.translate(px, py); x.rotate(Math.random() * Math.PI);
    const rg = x.createRadialGradient(-rx * 0.3, -ry * 0.3, 1, 0, 0, rx);
    rg.addColorStop(0, '#9a5548'); rg.addColorStop(0.6, '#7c3a33'); rg.addColorStop(1, '#4a2324');
    x.fillStyle = rg;
    x.beginPath(); x.ellipse(0, 0, rx, ry, 0, 0, 6.28); x.fill();
    x.strokeStyle = 'rgba(40,16,16,.35)'; x.lineWidth = 1.4; x.stroke();
    x.restore();
  }
  dotField(x, s, s, 1200, 'rgba(30,10,10,.35)', 0.5, 1.8, 0.5);
  dotField(x, s, s, 260, 'rgba(255,190,170,.28)', 0.5, 1.4, 0.6);
  return c;
}

function texPowder() {
  const s = 512, c = cv(s, s), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, s, s);
  g.addColorStop(0, '#e8cba2'); g.addColorStop(0.5, '#dcb98b'); g.addColorStop(1, '#cfab7c');
  x.fillStyle = g; x.fillRect(0, 0, s, s);
  dotField(x, s, s, 2600, 'rgba(168,120,66,.55)', 0.5, 2.2, 0.65);
  dotField(x, s, s, 1400, 'rgba(255,244,220,.65)', 0.4, 1.6, 0.7);
  dotField(x, s, s, 320, 'rgba(120,80,40,.35)', 1.5, 4, 0.4);
  return c;
}

function texMango() {
  const s = 512, c = cv(s, s), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, s, s);
  g.addColorStop(0, '#ffd757'); g.addColorStop(0.45, '#ffbf2f'); g.addColorStop(1, '#ffa41b');
  x.fillStyle = g; x.fillRect(0, 0, s, s);
  for (let i = 0; i < 140; i++) {
    x.strokeStyle = `rgba(255,${200 + Math.random() * 40 | 0},${90 + Math.random() * 60 | 0},${0.12 + Math.random() * 0.18})`;
    x.lineWidth = 1 + Math.random() * 3;
    const y = Math.random() * s;
    x.beginPath(); x.moveTo(0, y);
    for (let px = 0; px <= s; px += 40) x.lineTo(px, y + Math.sin(px * 0.02 + i) * 5);
    x.stroke();
  }
  dotField(x, s, s, 500, 'rgba(255,255,220,.5)', 0.6, 2.4, 0.6);
  dotField(x, s, s, 220, 'rgba(214,124,10,.35)', 1, 3.5, 0.5);
  return c;
}

function texStrawberry() {
  const s = 512, c = cv(s, s), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, s, s);
  g.addColorStop(0, '#ff8a9c'); g.addColorStop(0.5, '#f7526f'); g.addColorStop(1, '#dc2f52');
  x.fillStyle = g; x.fillRect(0, 0, s, s);
  for (let i = 0; i < 260; i++) {
    const px = Math.random() * s, py = Math.random() * s;
    x.save(); x.translate(px, py); x.rotate(rnd(-0.6, 0.6));
    x.fillStyle = 'rgba(255,232,150,.85)';
    x.beginPath(); x.ellipse(0, 0, 1.6 + Math.random() * 1.8, 3 + Math.random() * 2.4, 0, 0, 6.28); x.fill();
    x.restore();
  }
  dotField(x, s, s, 120, 'rgba(255,255,255,.35)', 3, 9, 0.4);
  dotField(x, s, s, 200, 'rgba(160,20,45,.28)', 2, 6, 0.4);
  return c;
}

function texCheese() {
  const s = 512, c = cv(s, s), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, s, s);
  g.addColorStop(0, '#ffeaa0'); g.addColorStop(0.6, '#ffdc7a'); g.addColorStop(1, '#f7c95c');
  x.fillStyle = g; x.fillRect(0, 0, s, s);
  for (let i = 0; i < 70; i++) {
    const px = Math.random() * s, py = Math.random() * s, r = 4 + Math.random() * 22;
    const rg = x.createRadialGradient(px - r * 0.2, py - r * 0.2, 1, px, py, r);
    rg.addColorStop(0, 'rgba(214,164,60,.55)'); rg.addColorStop(1, 'rgba(214,164,60,0)');
    x.fillStyle = rg; x.beginPath(); x.arc(px, py, r, 0, 6.28); x.fill();
  }
  dotField(x, s, s, 700, 'rgba(255,255,235,.35)', 0.5, 2, 0.6);
  return c;
}

function texBlueberry() {
  const s = 512, c = cv(s, s), x = c.getContext('2d');
  x.fillStyle = '#3a3170'; x.fillRect(0, 0, s, s);
  for (let i = 0; i < 200; i++) {
    const px = Math.random() * s, py = Math.random() * s, r = 8 + Math.random() * 20;
    const rg = x.createRadialGradient(px - r * 0.3, py - r * 0.3, 1, px, py, r);
    rg.addColorStop(0, 'rgba(120,104,196,.5)'); rg.addColorStop(1, 'rgba(120,104,196,0)');
    x.fillStyle = rg; x.beginPath(); x.arc(px, py, r, 0, 6.28); x.fill();
  }
  dotField(x, s, s, 900, 'rgba(180,170,255,.35)', 0.5, 2, 0.6);
  dotField(x, s, s, 300, 'rgba(20,12,50,.4)', 0.8, 2.6, 0.5);
  return c;
}

function texBrownie() {
  const s = 512, c = cv(s, s), x = c.getContext('2d');
  x.fillStyle = '#3d261a'; x.fillRect(0, 0, s, s);
  dotField(x, s, s, 2200, 'rgba(90,58,38,.55)', 0.8, 3.4, 0.6);
  dotField(x, s, s, 1200, 'rgba(28,16,10,.55)', 1, 4.5, 0.6);
  dotField(x, s, s, 420, 'rgba(150,110,80,.3)', 0.6, 2, 0.5);
  return c;
}

function texVanilla() {
  const s = 512, c = cv(s, s), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, s, s);
  g.addColorStop(0, '#fffdf4'); g.addColorStop(0.5, '#fff6e2'); g.addColorStop(1, '#f7e8cb');
  x.fillStyle = g; x.fillRect(0, 0, s, s);
  for (let i = 0; i < 34; i++) {
    x.strokeStyle = 'rgba(226,200,150,.35)'; x.lineWidth = 3 + Math.random() * 6;
    x.beginPath();
    x.arc(Math.random() * s, Math.random() * s, 20 + Math.random() * 60, 0, Math.PI * (0.5 + Math.random()));
    x.stroke();
  }
  dotField(x, s, s, 700, 'rgba(90,62,34,.5)', 0.4, 1.5, 0.55);
  return c;
}

function texCeramic() {
  const s = 512, c = cv(s, s), x = c.getContext('2d');
  x.fillStyle = '#fffdf8'; x.fillRect(0, 0, s, s);
  for (let i = 0; i < 60; i++) {
    const r = 20 + Math.random() * 70;
    const rg = x.createRadialGradient(Math.random() * s, Math.random() * s, 1, 0, 0, r);
    rg.addColorStop(0, 'rgba(186,214,235,.14)'); rg.addColorStop(1, 'rgba(186,214,235,0)');
    x.fillStyle = rg; x.beginPath(); x.arc(Math.random() * s, Math.random() * s, r, 0, 6.28); x.fill();
  }
  for (let i = 0; i < 26; i++) {
    x.fillStyle = `rgba(110,160,205,${0.10 + Math.random() * 0.12})`;
    x.beginPath(); x.arc(Math.random() * s, Math.random() * s, 2 + Math.random() * 5, 0, 6.28); x.fill();
  }
  return c;
}

function texWood() {
  const w = 1024, h = 1024, c = cv(w, h), x = c.getContext('2d');
  const plank = h / 4;
  const base = ['#c1905f', '#b8865a', '#c99a68', '#b07c50'];
  for (let i = 0; i < 4; i++) {
    x.fillStyle = base[i % 4]; x.fillRect(0, i * plank, w, plank);
    for (let k = 0; k < 130; k++) {
      const yy = i * plank + Math.random() * plank;
      x.strokeStyle = `rgba(${92 + Math.random() * 45 | 0},${56 + Math.random() * 30 | 0},${28 + Math.random() * 22 | 0},${0.05 + Math.random() * 0.1})`;
      x.lineWidth = 1 + Math.random() * 3.2;
      x.beginPath(); x.moveTo(0, yy);
      for (let px = 0; px <= w; px += 40) x.lineTo(px, yy + Math.sin(px * 0.011 + k) * 7 + Math.sin(px * 0.037 + k * 2) * 2.2);
      x.stroke();
    }
    // 나뭇결 매듭
    for (let k = 0; k < 2; k++) {
      const kx = Math.random() * w, ky = i * plank + plank * (0.3 + Math.random() * 0.4);
      for (let r = 3; r < 26; r += 3) {
        x.strokeStyle = `rgba(96,58,30,${0.16 - r * 0.004})`;
        x.lineWidth = 2;
        x.beginPath(); x.ellipse(kx, ky, r * 1.7, r * 0.8, 0, 0, 6.28); x.stroke();
      }
    }
    x.fillStyle = 'rgba(70,42,22,.30)'; x.fillRect(0, i * plank, w, 2.5);
    x.fillStyle = 'rgba(255,236,205,.16)'; x.fillRect(0, i * plank + 3, w, 2);
  }
  return c;
}

function texWall() {
  const s = 512, c = cv(s, s), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, s);
  g.addColorStop(0, '#fdf3e4'); g.addColorStop(0.55, '#f8ecda'); g.addColorStop(1, '#f0e0c9');
  x.fillStyle = g; x.fillRect(0, 0, s, s);
  for (let i = 0; i < 1200; i++) {
    x.fillStyle = `rgba(${205 + Math.random() * 40 | 0},${188 + Math.random() * 40 | 0},${166 + Math.random() * 40 | 0},${0.05 + Math.random() * 0.08})`;
    x.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 3, 1 + Math.random() * 3);
  }
  for (let i = 0; i < 18; i++) {
    x.strokeStyle = `rgba(214,196,172,${0.05 + Math.random() * 0.04})`;
    x.lineWidth = 10 + Math.random() * 26;
    const px = Math.random() * s;
    x.beginPath(); x.moveTo(px, 0); x.lineTo(px + rnd(-18, 18), s); x.stroke();
  }
  return c;
}

function texCity() {
  const w = 1024, h = 256, c = cv(w, h), x = c.getContext('2d');
  x.clearRect(0, 0, w, h);
  let px = 0;
  while (px < w) {
    const bw = 26 + Math.random() * 70;
    const bh = 40 + Math.random() * 170;
    x.fillStyle = `rgba(${38 + Math.random() * 26 | 0},${48 + Math.random() * 34 | 0},${76 + Math.random() * 40 | 0},1)`;
    x.fillRect(px, h - bh, bw, bh);
    // 지붕 디테일
    if (Math.random() < 0.4) { x.fillStyle = 'rgba(28,36,58,1)'; x.fillRect(px + bw * 0.3, h - bh - 12, bw * 0.4, 12); }
    // 창문
    for (let wy = h - bh + 10; wy < h - 8; wy += 14) {
      for (let wx = px + 5; wx < px + bw - 5; wx += 11) {
        if (Math.random() < 0.36) {
          x.fillStyle = Math.random() < 0.72 ? 'rgba(255,214,140,.85)' : 'rgba(180,230,255,.7)';
          x.fillRect(wx, wy, 4, 6);
        }
      }
    }
    px += bw + 6 + Math.random() * 16;
  }
  return c;
}

function texNeon() {
  const w = 512, h = 220, c = cv(w, h), x = c.getContext('2d');
  x.clearRect(0, 0, w, h);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = '700 92px "Noto Sans KR", sans-serif';
  const grd = x.createLinearGradient(70, 0, 440, 0);
  grd.addColorStop(0, '#8ff7ff'); grd.addColorStop(0.5, '#ff9ad5'); grd.addColorStop(1, '#ffd76a');
  x.shadowColor = '#ff6fbf'; x.shadowBlur = 40;
  x.fillStyle = grd;
  x.fillText('BINGSU', w / 2, h / 2 - 4);
  x.shadowBlur = 12;
  x.fillText('BINGSU', w / 2, h / 2 - 4);
  x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = 1.4;
  x.strokeText('BINGSU', w / 2, h / 2 - 4);
  return c;
}

function texSpark() {
  const s = 128, c = cv(s, s), x = c.getContext('2d');
  const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.14, 'rgba(255,245,200,.95)');
  g.addColorStop(0.34, 'rgba(255,206,110,.45)');
  g.addColorStop(1, 'rgba(255,190,90,0)');
  x.fillStyle = g; x.fillRect(0, 0, s, s);
  x.globalCompositeOperation = 'lighter';
  x.strokeStyle = 'rgba(255,255,255,.9)'; x.lineWidth = 3;
  x.beginPath(); x.moveTo(s / 2, 6); x.lineTo(s / 2, s - 6); x.moveTo(6, s / 2); x.lineTo(s - 6, s / 2); x.stroke();
  return c;
}

function texRing() {
  const s = 256, c = cv(s, s), x = c.getContext('2d');
  const g = x.createRadialGradient(s / 2, s / 2, s * 0.30, s / 2, s / 2, s * 0.5);
  g.addColorStop(0, 'rgba(255,240,190,0)');
  g.addColorStop(0.55, 'rgba(255,235,170,.35)');
  g.addColorStop(0.82, 'rgba(255,250,220,.95)');
  g.addColorStop(1, 'rgba(255,220,140,0)');
  x.fillStyle = g; x.fillRect(0, 0, s, s);
  return c;
}

function texCloud() {
  const s = 256, c = cv(s, s), x = c.getContext('2d');
  const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,255,255,.95)');
  g.addColorStop(0.45, 'rgba(255,255,255,.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, s, s);
  return c;
}

const TEX = {};
function makeTex(canvas, repeat) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 4;
  return t;
}

/* =========================================================================
   렌더러 · 씬 · 카메라
   ========================================================================= */
let renderer, scene, camera, composer, bloomPass, pmrem, envTex;
let W = innerWidth, H = innerHeight;
let camDist = 11, camBase = 11;

try {
  renderer = new THREE.WebGLRenderer({ canvas: el.canvas, antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: CAPTURE });
} catch (e) {
  renderer = null;
}
if (!renderer) {
  el.loading.classList.add('hidden');
  el.glFail.classList.remove('hidden');
  throw new Error('WebGL unavailable');
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(W, H, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fd0ee);

camera = new THREE.PerspectiveCamera(42, W / H, 0.1, 240);
camera.position.set(0, 5, 11);

pmrem = new THREE.PMREMGenerator(renderer);
envTex = pmrem.fromScene(new RoomEnvironment(), 0.02).texture;
scene.environment = envTex;

composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
bloomPass = new UnrealBloomPass(new THREE.Vector2(W, H), 0.34, 0.62, 0.82);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

/* ── 조명 ─────────────────────────────────────────────────────────────── */
const hemi = new THREE.HemisphereLight(0xdff1ff, 0xffd9b5, 0.55);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff3da, 1.75);
sun.position.set(7, 13, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(IS_TOUCH ? 1024 : 2048, IS_TOUCH ? 1024 : 2048);
sun.shadow.camera.left = -8; sun.shadow.camera.right = 8;
sun.shadow.camera.top = 11; sun.shadow.camera.bottom = -8;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 48;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.02;
scene.add(sun);
scene.add(sun.target);

const amb = new THREE.AmbientLight(0xbcd8f0, 0.16);
scene.add(amb);

// 카메라 쪽 부드러운 채움광
const fill = new THREE.DirectionalLight(0xfff0e0, 0.55);
fill.position.set(-5, 6, 12);
scene.add(fill);

const lamp1 = new THREE.PointLight(0xffca8a, 26, 16, 2);
lamp1.position.set(-2.75, 5.5, -3.2);
scene.add(lamp1);
const lamp2 = new THREE.PointLight(0xffc07a, 20, 15, 2);
lamp2.position.set(3.55, 5.2, -3.3);
scene.add(lamp2);

scene.fog = new THREE.Fog(0xe6f2ff, 26, 92);

/* =========================================================================
   월드 (카페 디오라마)
   ========================================================================= */
const world = new THREE.Group();
scene.add(world);

const M = {
  wood: new THREE.MeshPhysicalMaterial({ map: makeTex(texWood(), [2.4, 3.0]), roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.5, envMapIntensity: 0.32 }),
  ceramic: new THREE.MeshPhysicalMaterial({ map: makeTex(texCeramic()), roughness: 0.2, clearcoat: 0.9, clearcoatRoughness: 0.14, side: THREE.DoubleSide, envMapIntensity: 0.55 }),
  metal: new THREE.MeshStandardMaterial({ color: 0xd8dee8, roughness: 0.26, metalness: 0.92, envMapIntensity: 0.9 }),
  metalDark: new THREE.MeshStandardMaterial({ color: 0x8d97a6, roughness: 0.36, metalness: 0.85, envMapIntensity: 0.7 }),
  wall: new THREE.MeshStandardMaterial({ map: makeTex(texWall(), [1.6, 1]), roughness: 0.92, envMapIntensity: 0.14 }),
  frame: new THREE.MeshStandardMaterial({ color: 0xf6efe6, roughness: 0.55, envMapIntensity: 0.3 }),
  glass: new THREE.MeshPhysicalMaterial({
    color: 0xdff0ff, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.12,
    clearcoat: 1, envMapIntensity: 0.8, side: THREE.DoubleSide
  }),
  water: new THREE.MeshPhysicalMaterial({ color: 0xbfe6f5, roughness: 0.1, transparent: true, opacity: 0.5, transmission: 0.4, thickness: 0.4, ior: 1.33, envMapIntensity: 0.6 }),
  leaf: new THREE.MeshStandardMaterial({ color: 0x4f8a5b, roughness: 0.72, side: THREE.DoubleSide, envMapIntensity: 0.2 }),
  leafDark: new THREE.MeshStandardMaterial({ color: 0x376b45, roughness: 0.75, side: THREE.DoubleSide, envMapIntensity: 0.2 }),
  terracotta: new THREE.MeshStandardMaterial({ color: 0xc4704e, roughness: 0.82, envMapIntensity: 0.2 }),
  cream: new THREE.MeshStandardMaterial({ color: 0xfff6e8, roughness: 0.7, envMapIntensity: 0.25 })
};

/* ── 테이블 ───────────────────────────────────────────────────────────── */
const table = new THREE.Mesh(new RoundedBoxGeometry(12.4, 0.5, 9.8, 3, 0.09), M.wood);
table.position.set(0, -0.25, -1.4);
table.receiveShadow = true;
table.castShadow = true;
world.add(table);

// 테이블 아래 그림자 바닥
const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: 0x8a6247, roughness: 0.95 }));
floor.rotation.x = -Math.PI / 2;
floor.position.y = -1.35;
floor.receiveShadow = true;
world.add(floor);

/* ── 빙수 그릇 ─────────────────────────────────────────────────────────── */
const bowlPts = [
  [0.00, 0.03], [0.55, 0.02], [0.72, 0.05], [0.95, 0.15], [1.20, 0.33],
  [1.42, 0.58], [1.58, 0.83], [1.66, 0.98], [1.63, 1.02], [1.55, 0.99],
  [1.38, 0.72], [1.12, 0.42], [0.80, 0.24], [0.40, 0.19], [0.00, 0.18]
].map(p => new THREE.Vector2(p[0], p[1]));
const bowlGeo = new THREE.LatheGeometry(bowlPts, 72);
const bowl = new THREE.Mesh(bowlGeo, M.ceramic);
bowl.castShadow = true; bowl.receiveShadow = true;
world.add(bowl);

// 그릇 받침
const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.72, 0.1, 32), M.ceramic);
foot.position.y = 0.02; foot.castShadow = true;
world.add(foot);

// 그릇 안쪽 우유얼음 베이스(눈꽃 산)
const BASE_H = 1.58;
const basePts = [
  [0.0, 0.0], [0.95, 0.0], [1.22, 0.05], [1.38, 0.16], [1.44, 0.42],
  [1.44, 0.75], [1.40, 1.02], [1.34, 1.28], [1.30, 1.50], [1.10, 1.57], [0.0, BASE_H]
].map(p => new THREE.Vector2(p[0], p[1]));
const baseIce = new THREE.Mesh(new THREE.LatheGeometry(basePts, 72), null);
{
  const g = baseIce.geometry;
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const a = Math.atan2(v.z, v.x);
    const n = 0.35 * Math.sin(a * 6 + 1.4) + 0.22 * Math.sin(a * 11 + 0.2) + 0.12 * Math.sin(v.y * 21);
    const r = Math.hypot(v.x, v.z);
    if (r > 0.01) {
      const k = 1 + 0.035 * n;
      p.setX(i, v.x * k); p.setZ(i, v.z * k * 1.0);
    }
    p.setY(i, v.y + 0.035 * Math.sin(a * 3 + v.y * 9));
  }
  g.computeVertexNormals();
}
const milkMat = new THREE.MeshPhysicalMaterial({
  map: makeTex(texSnow(), [2.4, 2.4]), color: 0xeef8ff, roughness: 0.33, clearcoat: 0.5,
  clearcoatRoughness: 0.35, envMapIntensity: 0.45, sheen: 0.4, sheenColor: new THREE.Color(0xcfeeff)
});
baseIce.material = milkMat;
baseIce.position.y = BASE_TOP - BASE_H;
baseIce.castShadow = true; baseIce.receiveShadow = true;
world.add(baseIce);

/* ── 숟가락 / 소품 ─────────────────────────────────────────────────────── */
{
  const g = new THREE.Group();
  const handle = new THREE.Mesh(new RoundedBoxGeometry(0.12, 0.045, 1.5, 2, 0.02), M.metal);
  handle.position.set(0, 0.02, 0.62);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.6), M.metal);
  head.scale.set(1.15, 0.5, 1.4);
  head.position.set(0, 0.03, -0.18);
  g.add(handle, head);
  g.position.set(2.35, 0.03, 1.35);
  g.rotation.y = -0.55;
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  world.add(g);
}

// 작은 디저트 접시 + 마카롱
{
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.5, 0.08, 36), M.ceramic);
  plate.position.set(-2.55, 0.04, 1.75);
  plate.receiveShadow = true; plate.castShadow = true;
  world.add(plate);
  const macMat1 = new THREE.MeshStandardMaterial({ color: 0xffb6c8, roughness: 0.75 });
  const macMat2 = new THREE.MeshStandardMaterial({ color: 0xfff0d2, roughness: 0.78 });
  for (let i = 0; i < 2; i++) {
    const m = new THREE.Group();
    const a = new THREE.Mesh(new THREE.SphereGeometry(0.16, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), i ? macMat2 : macMat1);
    const b = a.clone(); b.rotation.x = Math.PI;
    a.position.y = 0.05; b.position.y = 0.05;
    const fill = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.045, 20), M.cream);
    fill.position.y = 0.05;
    a.scale.set(1, 0.55, 1); b.scale.set(1, 0.55, 1);
    m.add(a, b, fill);
    m.position.set(-2.55 + (i ? 0.2 : -0.18), 0.08, 1.75 + (i ? 0.14 : -0.12));
    m.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    world.add(m);
  }
}

// 물컵
{
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.26, 0.72, 28, 1, true), M.glass);
  cup.position.set(-3.15, 0.4, 0.55);
  cup.castShadow = true;
  world.add(cup);
  const water = new THREE.Mesh(new THREE.CylinderGeometry(0.275, 0.245, 0.5, 28), M.water);
  water.position.set(-3.15, 0.34, 0.55);
  world.add(water);
  const bottom = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.04, 28), M.glass);
  bottom.position.set(-3.15, 0.06, 0.55);
  world.add(bottom);
}

/* ── 벽 · 창문 ─────────────────────────────────────────────────────────── */
const WALL_Z = -5.6;
function wallPanel(w, h, x, y) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), M.wall);
  m.position.set(x, y, WALL_Z);
  m.receiveShadow = true;
  world.add(m);
  return m;
}
// 창문 개구부: x -7.0 ~ -2.4, y 2.55 ~ 6.35
const WIN = { x0: -7.0, x1: -2.4, y0: 2.55, y1: 6.35 };
wallPanel(5.2, 9.4, -9.6, 4.7);                        // 왼쪽
wallPanel(12.4, 9.4, 3.8, 4.7);                        // 오른쪽
wallPanel(4.6, 2.55, -4.7, 1.275);                     // 창 아래
wallPanel(4.6, 3.05, -4.7, 7.875);                     // 창 위
// 벽 상단 마감(옥상 난간 느낌)
{
  const cap = new THREE.Mesh(new RoundedBoxGeometry(17.2, 0.26, 0.5, 2, 0.05), M.frame);
  cap.position.set(0, 9.4, WALL_Z + 0.14);
  cap.castShadow = true; cap.receiveShadow = true;
  world.add(cap);
  const rail = new THREE.Mesh(new THREE.BoxGeometry(17.2, 0.06, 0.06), M.metalDark);
  rail.position.set(0, 10.05, WALL_Z + 0.3);
  world.add(rail);
  for (let i = 0; i < 9; i++) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.62, 0.05), M.metalDark);
    post.position.set(-8 + i * 2, 9.72, WALL_Z + 0.3);
    world.add(post);
  }
}
// 창틀
{
  const fw = 0.13;
  const cx = (WIN.x0 + WIN.x1) / 2, cy = (WIN.y0 + WIN.y1) / 2;
  const ww = WIN.x1 - WIN.x0, wh = WIN.y1 - WIN.y0;
  const bar = (w, h, x, y, d = 0.16) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M.frame);
    b.position.set(x, y, WALL_Z + 0.06);
    b.castShadow = true; b.receiveShadow = true;
    world.add(b);
  };
  bar(ww + fw * 2, fw, cx, WIN.y1); bar(ww + fw * 2, fw, cx, WIN.y0);
  bar(fw, wh, WIN.x0, cy); bar(fw, wh, WIN.x1, cy);
  bar(fw * 0.8, wh, cx + 0.6, cy); bar(ww, fw * 0.8, cx, cy + 0.35);
  // 창턱
  const sill = new THREE.Mesh(new RoundedBoxGeometry(ww + 0.5, 0.16, 0.62, 2, 0.04), M.frame);
  sill.position.set(cx, WIN.y0 - 0.02, WALL_Z + 0.3);
  sill.castShadow = true; sill.receiveShadow = true;
  world.add(sill);
  // 유리
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(cx - WIN.x0 > 0 ? ww : ww, wh), M.glass);
  glass.position.set(cx, cy, WALL_Z - 0.02);
  world.add(glass);
}

/* ── 선반 · 항아리 · 화분 ──────────────────────────────────────────────── */
{
  const shelf = new THREE.Mesh(new RoundedBoxGeometry(3.5, 0.12, 0.72, 2, 0.03), M.wood);
  shelf.position.set(3.6, 3.5, WALL_Z + 0.5);
  shelf.castShadow = true; shelf.receiveShadow = true;
  world.add(shelf);
  const shelf2 = shelf.clone();
  shelf2.position.y = 4.62; shelf2.scale.set(0.78, 1, 1);
  world.add(shelf2);

  const jarColors = [0xd8e7c8, 0xf3d6a8, 0xe8b7b0, 0xbfd8e8];
  for (let i = 0; i < 4; i++) {
    const jarMat = new THREE.MeshPhysicalMaterial({ color: jarColors[i], roughness: 0.18, transparent: true, opacity: 0.72, transmission: 0.35, thickness: 0.3, ior: 1.4 });
    const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 0.32 + (i % 2) * 0.1, 20), jarMat);
    jar.position.set(2.55 + i * 0.42, 3.5 + 0.06 + (0.16 + (i % 2) * 0.05), WALL_Z + 0.5);
    jar.castShadow = true;
    world.add(jar);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.05, 20), M.wood);
    lid.position.copy(jar.position); lid.position.y += (0.32 + (i % 2) * 0.1) / 2 + 0.02;
    world.add(lid);
  }
  // 선반 위 화분
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.26, 18), M.terracotta);
  pot.position.set(4.3, 4.75, WALL_Z + 0.5); pot.castShadow = true;
  world.add(pot);
  const leafGeo = new THREE.SphereGeometry(0.16, 12, 8);
  for (let i = 0; i < 7; i++) {
    const lf = new THREE.Mesh(leafGeo, i % 2 ? M.leaf : M.leafDark);
    const a = (i / 7) * Math.PI * 2;
    lf.position.set(4.3 + Math.cos(a) * 0.16, 4.94 + Math.sin(i * 1.7) * 0.1, WALL_Z + 0.5 + Math.sin(a) * 0.16);
    lf.scale.set(0.9, 0.5, 1.5);
    lf.rotation.y = a;
    world.add(lf);
  }
}

/* ── 매달린 화분 (오른쪽) ──────────────────────────────────────────────── */
{
  const grp = new THREE.Group();
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 2.4, 6), new THREE.MeshStandardMaterial({ color: 0xbfae92, roughness: 0.9 }));
  cord.position.y = 1.2;
  grp.add(cord);
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.18, 0.34, 20), M.terracotta);
  pot.castShadow = true;
  grp.add(pot);
  const leafGeo = new THREE.SphereGeometry(0.18, 12, 8);
  for (let i = 0; i < 9; i++) {
    const lf = new THREE.Mesh(leafGeo, i % 2 ? M.leaf : M.leafDark);
    const a = (i / 9) * Math.PI * 2 + 0.3;
    lf.position.set(Math.cos(a) * 0.24, 0.14 + Math.sin(i) * 0.1, Math.sin(a) * 0.24);
    lf.scale.set(1.6, 0.4, 0.7);
    lf.rotation.set(0.5, a, 0);
    grp.add(lf);
  }
  grp.position.set(4.55, 5.5, -3.6);
  world.add(grp);
}

/* ── 벽시계 · 액자 ─────────────────────────────────────────────────────── */
{
  const clock = new THREE.Group();
  const face = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.07, 40), M.frame);
  face.rotation.x = Math.PI / 2;
  face.castShadow = true;
  clock.add(face);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.045, 8, 40), M.wood);
  clock.add(rim);
  const handMat = new THREE.MeshStandardMaterial({ color: 0x3a2c22, roughness: 0.7 });
  const h1 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.24, 0.02), handMat);
  h1.position.set(0, 0.1, 0.05);
  const h2 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.32, 0.02), handMat);
  h2.position.set(0.1, 0.14, 0.06); h2.rotation.z = -1.1;
  clock.add(h1, h2);
  clock.position.set(4.1, 7.5, WALL_Z + 0.1);
  world.add(clock);

  const fr = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.4, 0.08), M.wood);
  fr.position.set(-4.6, 7.4, WALL_Z + 0.02);
  fr.castShadow = true;
  world.add(fr);
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 1.22), new THREE.MeshStandardMaterial({ color: 0xcfe3ee, roughness: 0.9 }));
  pic.position.set(-4.6, 7.4, WALL_Z + 0.07);
  world.add(pic);
  const pic2 = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.6), new THREE.MeshStandardMaterial({ color: 0xf2d9c4, roughness: 0.9 }));
  pic2.position.set(-4.6, 7.28, WALL_Z + 0.075);
  world.add(pic2);
}

/* ── 카페 메뉴 보드 ────────────────────────────────────────────────────── */
{
  const c = document.createElement('canvas'); c.width = 512; c.height = 640;
  const x = c.getContext('2d');
  x.fillStyle = '#2f4438'; x.fillRect(0, 0, 512, 640);
  x.fillStyle = 'rgba(255,255,255,.06)';
  for (let i = 0; i < 400; i++) x.fillRect(Math.random() * 512, Math.random() * 640, 2, 2);
  x.fillStyle = '#fff6e6';
  x.textAlign = 'center';
  x.font = '700 58px "Noto Sans KR", sans-serif';
  x.fillText('빙수', 256, 96);
  x.font = '500 30px "Noto Sans KR", sans-serif';
  x.fillStyle = 'rgba(255,246,230,.82)';
  ['팥빙수  8,000', '망고빙수  11,000', '딸기빙수  10,000', '인절미빙수  9,000', '체리연유  12,000']
    .forEach((t, i) => x.fillText(t, 256, 220 + i * 70));
  x.strokeStyle = 'rgba(255,246,230,.5)'; x.lineWidth = 3;
  x.beginPath(); x.moveTo(90, 270); x.lineTo(422, 270); x.stroke();
  const board = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 1.8), new THREE.MeshStandardMaterial({ map: makeTex(c), roughness: 0.8 }));
  board.position.set(1.55, 4.85, WALL_Z + 0.03);
  world.add(board);
  const bf = new THREE.Mesh(new THREE.BoxGeometry(1.62, 1.97, 0.09), M.wood);
  bf.position.set(1.55, 4.85, WALL_Z - 0.03);
  bf.castShadow = true;
  world.add(bf);
}

/* ── 팬던트 조명 ───────────────────────────────────────────────────────── */
const lampBulbs = [];
{
  const positions = [[-2.75, 5.95, -3.6], [3.55, 5.65, -3.7]];
  positions.forEach((p, i) => {
    const g = new THREE.Group();
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 2.6, 6), new THREE.MeshStandardMaterial({ color: 0x3c3a38, roughness: 0.8 }));
    cord.position.y = 1.3;
    g.add(cord);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.5, 28, 1, true), new THREE.MeshStandardMaterial({ color: 0x2f3b46, roughness: 0.45, metalness: 0.4, side: THREE.DoubleSide }));
    shade.position.y = -0.05;
    shade.rotation.x = Math.PI;
    shade.castShadow = true;
    g.add(shade);
    const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff0cf, emissive: 0xffc47a, emissiveIntensity: 3.4, roughness: 0.4 });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), bulbMat);
    bulb.position.y = -0.24;
    g.add(bulb);
    g.position.set(p[0], p[1], p[2]);
    world.add(g);
    lampBulbs.push(bulb);
  });
}

/* ── 네온 사인 ─────────────────────────────────────────────────────────── */
const neonMat = new THREE.MeshBasicMaterial({
  map: makeTex(texNeon()), transparent: true, blending: THREE.AdditiveBlending,
  depthWrite: false, opacity: 0, toneMapped: false
});
const neon = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.0), neonMat);
neon.position.set(3.7, 5.62, WALL_Z + 0.08);
world.add(neon);

/* ── 하늘 · 별 · 구름 · 도시 ───────────────────────────────────────────── */
const skyUniforms = {
  uTop: { value: new THREE.Color('#6fbdf0').convertSRGBToLinear() },
  uMid: { value: new THREE.Color('#bfe6ff').convertSRGBToLinear() },
  uBottom: { value: new THREE.Color('#f6fbff').convertSRGBToLinear() },
  uSunColor: { value: new THREE.Color('#fff4d6').convertSRGBToLinear() },
  uSunDir: { value: new THREE.Vector3(0.35, 0.62, -0.7).normalize() },
  uSunI: { value: 1.0 }
};
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(120, 32, 20),
  new THREE.ShaderMaterial({
    uniforms: skyUniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform vec3 uTop, uMid, uBottom, uSunColor, uSunDir; uniform float uSunI; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uBottom, uMid, smoothstep(-0.06, 0.30, h));
        col = mix(col, uTop, smoothstep(0.22, 0.86, h));
        float s = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSunColor * (pow(s, 420.0) * 3.2 + pow(s, 16.0) * 0.16) * uSunI;
        gl_FragColor = vec4(col, 1.0);
      }`
  })
);
sky.frustumCulled = false;
scene.add(sky);

// 해 / 달
const sunSpriteMat = new THREE.SpriteMaterial({ map: makeTex(texSpark()), color: 0xfff6dc, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
const sunSprite = new THREE.Sprite(sunSpriteMat);
sunSprite.scale.set(16, 16, 1);
scene.add(sunSprite);

// 별
const starGeo = new THREE.BufferGeometry();
{
  const N = 460, arr = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const u = Math.random() * Math.PI * 2;
    const v = Math.random() * 0.75 + 0.02;
    const r = 100;
    const y = Math.sin(v * Math.PI * 0.5);
    const rr = Math.cos(v * Math.PI * 0.5);
    arr[i * 3] = Math.cos(u) * rr * r;
    arr[i * 3 + 1] = y * r * 0.9 + 6;
    arr[i * 3 + 2] = Math.sin(u) * rr * r;
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
}
const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.5, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false, map: makeTex(texSpark()), blending: THREE.AdditiveBlending, toneMapped: false });
const stars = new THREE.Points(starGeo, starMat);
scene.add(stars);

// 구름
const cloudMat = new THREE.SpriteMaterial({ map: makeTex(texCloud()), color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false });
const clouds = [];
for (let i = 0; i < 7; i++) {
  const sp = new THREE.Sprite(cloudMat.clone());
  const a = rnd(0, Math.PI * 2);
  sp.position.set(Math.cos(a) * rnd(20, 55), rnd(12, 34), -rnd(30, 75));
  const s = rnd(14, 30);
  sp.scale.set(s, s * 0.55, 1);
  sp.userData.sp = rnd(0.2, 0.6);
  scene.add(sp);
  clouds.push(sp);
}

// 도시 실루엣
const cityMat = new THREE.MeshBasicMaterial({ map: makeTex(texCity()), transparent: true, opacity: 0.3, depthWrite: false, toneMapped: false });
const city = new THREE.Mesh(new THREE.PlaneGeometry(80, 19), cityMat);
city.position.set(-2, 4.2, -30);
scene.add(city);

/* =========================================================================
   토핑 지오메트리
   ========================================================================= */
function tint(g, hex) {
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

function mergeParts(parts) {
  const list = parts.map(g => {
    const x = g.index ? g.toNonIndexed() : g;
    if (!x.attributes.color) tint(x, '#ffffff');
    x.deleteAttribute('tangent');
    return x;
  });
  const merged = BGU.mergeGeometries(list, false);
  list.forEach(x => x.dispose());
  parts.forEach(g => { if (list.indexOf(g) < 0) g.dispose(); });
  merged.computeBoundingBox();
  return merged;
}

function normalizeY(g) {
  g.computeBoundingBox();
  const bb = g.boundingBox;
  const h = Math.max(0.0001, bb.max.y - bb.min.y);
  g.translate(0, -bb.min.y, 0);
  g.scale(1, 1 / h, 1);
  return g;
}

/* 폭 1 기준으로 짓고, 메시는 균등 배율(w)로 키운다 → 토핑이 찌그러지지 않음 */
function puck(rx, hh, wob = 1) {
  const pts = [
    [0, 0], [rx * 0.80, 0], [rx * 0.92, hh * 0.07], [rx, hh * 0.24],
    [rx, hh * 0.78], [rx * 0.94, hh * 0.93], [rx * 0.62, hh], [0, hh]
  ].map(p => new THREE.Vector2(p[0], p[1]));
  const g = new THREE.LatheGeometry(pts, 46);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    if (Math.abs(x) + Math.abs(z) < 1e-5) continue;
    const a = Math.atan2(z, x);
    const k = 1 + (0.05 * Math.sin(a * 5 + 1.3) + 0.028 * Math.sin(a * 9 + 0.4)) * wob;
    p.setX(i, x * k); p.setZ(i, z * k * 0.86);
  }
  g.computeVertexNormals();
  return g;
}

function domeGeo(rx, hh, bump = 0.06) {
  const g = new THREE.SphereGeometry(1, 40, 24, 0, Math.PI * 2, 0, Math.PI * 0.56);
  g.scale(rx, hh * 1.4, rx * 0.86);
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * 41) * Math.sin(v.z * 37) * Math.sin(v.y * 29 + 1.2) + 0.5 * Math.sin(v.x * 86 + v.z * 71);
    const k = 1 + bump * n;
    p.setXYZ(i, v.x * k, v.y * (1 + bump * 0.6 * n), v.z * k);
  }
  g.computeVertexNormals();
  g.computeBoundingBox();
  const bb = g.boundingBox;
  g.translate(0, -bb.min.y, 0);
  g.scale(1, hh / Math.max(0.0001, bb.max.y - bb.min.y), 1);
  return g;
}

function addBall(parts, x, y, z, r, color, sq = 0.82) {
  const g = new THREE.SphereGeometry(r, 14, 10);
  g.scale(1.2, sq, 1);
  g.translate(x, y, z);
  parts.push(tint(g, color));
}
function addCube(parts, x, y, z, size, color, rot = 0) {
  const g = new RoundedBoxGeometry(size, size * 0.92, size, 2, size * 0.16);
  if (rot) g.rotateY(rot);
  g.translate(x, y, z);
  parts.push(tint(g, color));
}

function buildMilk(H) {
  const g = domeGeo(0.495, H * 1.02, 0.09);
  const extra = [];
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2 + 0.5;
    const r = 0.30 + (i % 3) * 0.06;
    const b = new THREE.SphereGeometry(0.05 + (i % 3) * 0.012, 12, 9);
    b.scale(1.2, 0.7, 1.1);
    b.translate(Math.cos(a) * r, H * 0.86 + (i % 2) * 0.02, Math.sin(a) * r * 0.8);
    extra.push(tint(b, '#f2fbff'));
  }
  return mergeParts([tint(g, '#f4fbff'), ...extra]);
}

function buildCream(H) {
  return tint(domeGeo(0.495, H * 1.0, 0.04), '#fffaf0');
}

function buildBeans(H) {
  const parts = [tint(puck(0.47, H * 0.94, 1.2), '#8f4d45')];
  const y = H * 0.9;
  [[-0.25, 0.03], [-0.09, -0.13], [0.09, 0.05], [0.25, -0.07], [-0.02, 0.17], [0.15, -0.24], [-0.29, -0.19]]
    .forEach(([x, z], i) => addBall(parts, x, y, z, 0.043 + (i % 3) * 0.004, i % 2 ? '#743a33' : '#87473c', 0.8));
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2 + 0.3;
    addBall(parts, Math.cos(a) * 0.45, H * 0.72, Math.sin(a) * 0.39, 0.036, i % 2 ? '#743a33' : '#87473c', 0.8);
  }
  return mergeParts(parts);
}

function buildInjeolmi(H) {
  const parts = [tint(puck(0.47, H * 0.94, 1), '#e3c296')];
  const y = H * 0.86;
  [[-0.24, 0.1, 0.15], [0.0, -0.08, 0.16], [0.22, 0.11, 0.14], [0.32, -0.16, 0.12], [0.02, 0.24, 0.13]]
    .forEach(([x, z, sz], i) => addCube(parts, x, y + sz * 0.2, z, sz, i % 2 ? '#ead0a8' : '#d9b78a', i * 0.9));
  for (let i = 0; i < 30; i++) {
    const s = new THREE.BoxGeometry(0.016, 0.012, 0.016);
    s.translate(rnd(-0.4, 0.4), y + rnd(0, 0.06), rnd(-0.32, 0.32));
    parts.push(tint(s, i % 3 ? '#a97b45' : '#8c5f30'));
  }
  return mergeParts(parts);
}

function buildMango(H) {
  const parts = [tint(puck(0.47, H * 0.94, 1.1), '#ffc23c')];
  const y = H * 0.88;
  [[-0.26, 0.16, 0.16], [-0.02, -0.14, 0.15], [0.22, 0.13, 0.17], [0.34, -0.14, 0.13], [0.05, 0.02, 0.14]]
    .forEach(([x, z, sz], i) => addCube(parts, x, y, z, sz, i % 2 ? '#ffd35e' : '#ffb024', i * 0.9));
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * Math.PI * 2 + 0.8;
    addCube(parts, Math.cos(a) * 0.43, H * 0.7, Math.sin(a) * 0.37, 0.11, i % 2 ? '#ffd35e' : '#ffb024', a);
  }
  return mergeParts(parts);
}

function buildStrawberry(H) {
  const parts = [tint(puck(0.47, H * 0.94, 1.1), '#f8556f')];
  const y = H * 0.9;
  [[-0.27, 0.14], [-0.03, -0.11], [0.2, 0.12], [0.33, -0.15], [0.03, 0.22]]
    .forEach(([x, z], i) => {
      const c = new THREE.SphereGeometry(0.075, 12, 9);
      c.scale(1, 0.85, 1);
      c.translate(x, y + 0.02, z);
      parts.push(tint(c, i % 2 ? '#ff6f88' : '#e83a5c'));
    });
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2 + 0.2;
    const c = new THREE.SphereGeometry(0.055, 10, 8);
    c.scale(1.1, 0.95, 1.1);
    c.translate(Math.cos(a) * 0.445, H * 0.76, Math.sin(a) * 0.385);
    parts.push(tint(c, i % 2 ? '#ff6f88' : '#e83a5c'));
  }
  for (let i = 0; i < 16; i++) {
    addBall(parts, rnd(-0.4, 0.4), y + rnd(-0.02, 0.06), rnd(-0.3, 0.3), 0.011, '#ffe9a0', 1);
  }
  return mergeParts(parts);
}

function buildCheese(H) {
  const parts = [tint(puck(0.47, H * 0.94, 1), '#ffdf87')];
  const y = H * 0.88;
  for (let i = 0; i < 6; i++) {
    addCube(parts, -0.26 + (i % 3) * 0.26, y, -0.14 + Math.floor(i / 3) * 0.26, 0.155, i % 2 ? '#ffe89e' : '#ffd269', i * 0.4);
  }
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    addCube(parts, Math.cos(a) * 0.42, H * 0.72, Math.sin(a) * 0.36, 0.13, i % 2 ? '#ffe89e' : '#ffd269', a);
  }
  return mergeParts(parts);
}

function buildBlueberry(H) {
  const parts = [tint(puck(0.47, H * 0.94, 1.1), '#453a7d')];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const r = 0.06 + (i % 4) * 0.085;
    addBall(parts, Math.cos(a) * r, H * 0.9 + (i % 2) * 0.015, Math.sin(a) * r * 0.8, 0.036 + (i % 3) * 0.005, i % 3 === 0 ? '#5b4fa0' : '#372e6b');
  }
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2 + 0.5;
    addBall(parts, Math.cos(a) * 0.44, H * 0.72, Math.sin(a) * 0.38, 0.034, i % 3 === 0 ? '#5b4fa0' : '#372e6b');
  }
  return mergeParts(parts);
}

function buildBrownie(H) {
  const parts = [tint(puck(0.47, H * 0.94, 1.2), '#6b4630')];
  const y = H * 0.88;
  for (let i = 0; i < 7; i++) {
    addCube(parts, rnd(-0.28, 0.28), y, rnd(-0.22, 0.22), 0.12 + (i % 2) * 0.05, i % 2 ? '#6d4630' : '#4a2f21', i * 0.8);
  }
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2 + 0.2;
    addCube(parts, Math.cos(a) * 0.43, H * 0.74, Math.sin(a) * 0.37, 0.1, '#5f3a24', a);
  }
  return mergeParts(parts);
}

function buildVanilla(H) {
  const parts = [tint(domeGeo(0.495, H * 1.0, 0.05), '#fff7e6')];
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + 0.6;
    addBall(parts, Math.cos(a) * 0.26, H * 0.92, Math.sin(a) * 0.22, 0.075, '#fffdf2', 0.8);
  }
  return mergeParts(parts);
}

function buildCherry(H) {
  const parts = [tint(puck(0.47, H * 0.9, 1), '#fff2de')];
  for (let i = 0; i < 3; i++) {
    const x = -0.2 + i * 0.2, z = (i % 2 ? 0.14 : -0.12);
    addBall(parts, x, H * 0.98, z, 0.07, i === 1 ? '#a80f28' : '#c1122f', 0.95);
    const stem = new THREE.CylinderGeometry(0.011, 0.011, 0.09, 6);
    stem.rotateZ(0.35 * (i - 1));
    stem.translate(x + 0.02 * (i - 1), H * 1.06, z);
    parts.push(tint(stem, '#4a3a22'));
  }
  for (let i = 0; i < 3; i++) {
    const d = new THREE.TorusGeometry(0.3 - i * 0.055, 0.014, 6, 26, Math.PI * 1.15);
    d.rotateX(Math.PI / 2);
    d.translate(0, H * 0.9 + i * 0.012, 0);
    parts.push(tint(d, '#fffaf0'));
  }
  return mergeParts(parts);
}

/* ── 토핑 정의 ────────────────────────────────────────────────────────── */
const TOPPINGS = [
  { key: 'milk', name: '우유얼음', h: 0.52, tex: 'snow', rough: 0.34, clear: 0.6, build: buildMilk },
  { key: 'bean', name: '통팥', h: 0.44, tex: 'bean', rough: 0.72, clear: 0.25, build: buildBeans },
  { key: 'injeolmi', name: '인절미', h: 0.44, tex: 'powder', rough: 0.8, clear: 0.15, build: buildInjeolmi },
  { key: 'mango', name: '생망고', h: 0.44, tex: 'mango', rough: 0.42, clear: 0.45, build: buildMango },
  { key: 'strawberry', name: '딸기', h: 0.44, tex: 'strawberry', rough: 0.4, clear: 0.5, build: buildStrawberry },
  { key: 'cheese', name: '치즈큐브', h: 0.42, tex: 'cheese', rough: 0.5, clear: 0.3, build: buildCheese },
  { key: 'blueberry', name: '블루베리', h: 0.42, tex: 'blueberry', rough: 0.38, clear: 0.55, build: buildBlueberry },
  { key: 'brownie', name: '브라우니', h: 0.46, tex: 'brownie', rough: 0.85, clear: 0.1, build: buildBrownie },
  { key: 'vanilla', name: '바닐라 아이스크림', h: 0.5, tex: 'vanilla', rough: 0.55, clear: 0.3, build: buildVanilla }
];
const CHERRY = { key: 'cherry', name: '체리 & 연유', h: 0.56, tex: 'vanilla', rough: 0.42, clear: 0.55, build: buildCherry };

const CUT_COLORS = {
  milk: 0xeaf6ff, bean: 0x6b332f, injeolmi: 0xd9b78a, mango: 0xffb024,
  strawberry: 0xf8556f, cheese: 0xffd269, blueberry: 0x453a7d,
  brownie: 0x4a2f21, vanilla: 0xfff6e4, cherry: 0xc1122f
};

const geoCache = new Map();
const matCache = new Map();

function toppingAsset(t) {
  if (!geoCache.has(t.key)) {
    geoCache.set(t.key, t.build(t.h / START_W));
    if (!TEX[t.tex]) TEX[t.tex] = makeTex({
      snow: texSnow, bean: texBean, powder: texPowder, mango: texMango, strawberry: texStrawberry,
      cheese: texCheese, blueberry: texBlueberry, brownie: texBrownie, vanilla: texVanilla
    }[t.tex]());
    matCache.set(t.key, new THREE.MeshPhysicalMaterial({
      map: TEX[t.tex], vertexColors: true, roughness: t.rough, metalness: 0,
      clearcoat: t.clear, clearcoatRoughness: 0.42, envMapIntensity: 0.38,
      sheen: t.key === 'milk' ? 0.5 : 0, sheenColor: new THREE.Color(0xd8f0ff)
    }));
  }
  return { geo: geoCache.get(t.key), mat: matCache.get(t.key) };
}

/* =========================================================================
   게임 상태
   ========================================================================= */
const S = {
  phase: 'title',
  stack: [],
  piece: null,
  falling: null,
  debris: [],
  score: 0,
  combo: 0,
  perfectStreak: 0,
  fever: false,
  feverPiece: false,
  layerCount: 0,
  topY: BASE_TOP,
  topHalf: BASE_HALF,
  topCenter: 0,
  pendingSpawn: 0,
  overAt: 0,
  typeIndex: 0,
  theta: 0,
  spawnSign: 1,
  time: 0,
  hintShown: false
};

const layerGroup = new THREE.Group();
world.add(layerGroup);
const debrisGroup = new THREE.Group();
world.add(debrisGroup);

function nextToppingDef() {
  const n = S.layerCount;      // 다음에 놓일 층의 인덱스(0부터)
  if (n > 0 && n % 9 === 8) return CHERRY;
  return TOPPINGS[n % TOPPINGS.length];
}

function layerHeight(def, w) { return def.h * (w / START_W); }

function makeLayerMesh(def, w, y) {
  const { geo, mat } = toppingAsset(def);
  const m = new THREE.Mesh(geo, mat);
  m.scale.setScalar(w);
  m.position.set(0, y, 0);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

/* ── 그리퍼(스쿱) ──────────────────────────────────────────────────────── */
const gripper = new THREE.Group();
{
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.2, 16), M.metal);
  hub.position.y = 0.42; hub.castShadow = true;
  gripper.add(hub);
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 32, 8), M.metalDark);
  cable.position.y = 16.5;
  gripper.add(cable);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(1, 0.075, 0.11), M.metal);
  bar.position.y = 0.3; bar.castShadow = true;
  gripper.userData.bar = bar;
  gripper.add(bar);
  [-1, 1].forEach(sgn => {
    const prong = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.52, 0.075), M.metalDark);
    prong.position.set(sgn * 0.5, -0.03, 0);
    prong.userData.sgn = sgn;
    prong.castShadow = true;
    gripper.add(prong);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.07, 0.17), M.metal);
    tip.position.set(sgn * 0.5, -0.3, 0);
    tip.userData.sgn = sgn;
    gripper.add(tip);
  });
  gripper.visible = false;
  scene.add(gripper);
}

/* =========================================================================
   이펙트
   ========================================================================= */
const sparkTex = makeTex(texSpark());
const ringTex = makeTex(texRing());

// 반짝이
const SPARK_N = 140;
const sparkGeo = new THREE.BufferGeometry();
const sparkPos = new Float32Array(SPARK_N * 3);
const sparkCol = new Float32Array(SPARK_N * 3);
sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
sparkGeo.setAttribute('color', new THREE.BufferAttribute(sparkCol, 3));
const sparkMat = new THREE.PointsMaterial({
  size: 0.42, map: sparkTex, vertexColors: true, transparent: true,
  blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true, toneMapped: false
});
const sparks = new THREE.Points(sparkGeo, sparkMat);
sparks.frustumCulled = false;
scene.add(sparks);
const sparkData = [];
for (let i = 0; i < SPARK_N; i++) {
  sparkData.push({ life: 0, vx: 0, vy: 0, vz: 0, x: 0, y: -999, z: 0, r: 1, g: 1, b: 1, spr: 0 });
  sparkPos[i * 3 + 1] = -999;
}

function spawnSparks(x, y, z, n, color = [1, 0.86, 0.5], power = 1) {
  let made = 0;
  for (let i = 0; i < SPARK_N && made < n; i++) {
    const s = sparkData[i];
    if (s.life > 0) continue;
    made++;
    s.life = rnd(0.5, 0.95);
    s.max = s.life;
    s.x = x + rnd(-0.25, 0.25); s.y = y + rnd(0, 0.3); s.z = z + rnd(-0.3, 0.3);
    const a = rnd(0, Math.PI * 2), sp = rnd(0.6, 2.4) * power;
    s.vx = Math.cos(a) * sp; s.vz = Math.sin(a) * sp * 0.7; s.vy = rnd(1.4, 4.2) * power;
    s.r = color[0]; s.g = color[1]; s.b = color[2];
  }
}

function updateSparks(dt) {
  for (let i = 0; i < SPARK_N; i++) {
    const s = sparkData[i];
    if (s.life > 0) {
      s.life -= dt;
      s.vy -= 9 * dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      const k = clamp(s.life / s.max, 0, 1);
      sparkPos[i * 3] = s.x; sparkPos[i * 3 + 1] = s.y; sparkPos[i * 3 + 2] = s.z;
      sparkCol[i * 3] = s.r * k; sparkCol[i * 3 + 1] = s.g * k; sparkCol[i * 3 + 2] = s.b * k;
    } else if (sparkPos[i * 3 + 1] > -900) {
      sparkPos[i * 3 + 1] = -999;
      sparkCol[i * 3] = sparkCol[i * 3 + 1] = sparkCol[i * 3 + 2] = 0;
    }
  }
  sparkGeo.attributes.position.needsUpdate = true;
  sparkGeo.attributes.color.needsUpdate = true;
}

// 확장 링
const rings = [];
for (let i = 0; i < 4; i++) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
    map: ringTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    opacity: 0, toneMapped: false, side: THREE.DoubleSide
  }));
  m.rotation.x = -Math.PI / 2;
  m.visible = false;
  scene.add(m);
  rings.push({ mesh: m, t: 0, dur: 0.7, size: 3 });
}
function spawnRing(x, y, z, size = 3) {
  const r = rings.find(q => !q.mesh.visible) || rings[0];
  r.mesh.visible = true;
  r.mesh.position.set(x, y + 0.05, z);
  r.mesh.scale.setScalar(0.4);
  r.t = 0; r.size = size;
  r.mesh.material.opacity = 1;
}
function updateRings(dt) {
  rings.forEach(r => {
    if (!r.mesh.visible) return;
    r.t += dt;
    const k = clamp(r.t / r.dur, 0, 1);
    r.mesh.scale.setScalar(lerp(0.4, r.size, easeOut(k)));
    r.mesh.material.opacity = (1 - k) * 0.95;
    if (k >= 1) r.mesh.visible = false;
  });
}

// 부스러기 (인스턴스)
const CRUMB_N = 90;
const crumbGeo = new THREE.BoxGeometry(0.12, 0.12, 0.12);
const crumbMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, vertexColors: false });
const crumbs = new THREE.InstancedMesh(crumbGeo, crumbMat, CRUMB_N);
crumbs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
crumbs.castShadow = true;
crumbs.frustumCulled = false;
for (let i = 0; i < CRUMB_N; i++) crumbs.setColorAt(i, new THREE.Color(0xffffff));
scene.add(crumbs);
const crumbData = [];
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v3 = new THREE.Vector3(), _s3 = new THREE.Vector3();
for (let i = 0; i < CRUMB_N; i++) {
  crumbData.push({ life: 0, x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, s: 1 });
}

function spawnCrumbs(x, y, z, n, color, scale = 1) {
  const c = new THREE.Color(color);
  let made = 0;
  for (let i = 0; i < CRUMB_N && made < n; i++) {
    const d = crumbData[i];
    if (d.life > 0) continue;
    made++;
    d.life = rnd(0.8, 1.4);
    d.x = x + rnd(-0.2, 0.2); d.y = y + rnd(-0.05, 0.15); d.z = z + rnd(-0.25, 0.25);
    d.vx = rnd(-1.8, 1.8); d.vy = rnd(0.4, 2.6); d.vz = rnd(-1.2, 1.2);
    d.rx = rnd(-8, 8); d.ry = rnd(-8, 8); d.rz = rnd(-8, 8);
    d.s = rnd(0.5, 1.3) * scale;
    crumbs.setColorAt(i, c);
  }
  if (crumbs.instanceColor) crumbs.instanceColor.needsUpdate = true;
}

function updateCrumbs(dt) {
  for (let i = 0; i < CRUMB_N; i++) {
    const d = crumbData[i];
    if (d.life > 0) {
      d.life -= dt;
      d.vy -= 22 * dt;
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      if (d.y < -2.6) d.life = 0;
      const k = d.life > 0 ? d.s : 0;
      _e.set(d.rx * (1.6 - d.life), d.ry * (1.6 - d.life), d.rz * (1.6 - d.life));
      _q.setFromEuler(_e);
      _v3.set(d.x, d.y, d.z);
      _s3.set(k, k, k);
      _m4.compose(_v3, _q, _s3);
    } else {
      _s3.set(0, 0, 0);
      _v3.set(0, -999, 0);
      _q.identity();
      _m4.compose(_v3, _q, _s3);
    }
    crumbs.setMatrixAt(i, _m4);
  }
  crumbs.instanceMatrix.needsUpdate = true;
}

/* =========================================================================
   타이틀 쇼케이스 (떠 있는 토핑)
   ========================================================================= */
const showcase = new THREE.Group();
world.add(showcase);
{
  const rows = [
    [TOPPINGS[1], 2.02], [TOPPINGS[3], 1.88], [TOPPINGS[4], 1.74], [TOPPINGS[0], 1.60]
  ];
  let yy = 0;
  rows.forEach(([d, w], i) => {
    const m = makeLayerMesh(d, w, yy);
    yy += layerHeight(d, w);
    m.userData.ph = i * 1.3;
    showcase.add(m);
  });
  const ch = makeLayerMesh(CHERRY, 1.26, yy - 0.02);
  ch.userData.ph = 5;
  ch.userData.by = ch.position.y;
  showcase.add(ch);
  showcase.position.y = BASE_TOP;
}

/* =========================================================================
   하늘 단계 (낮 → 노을 → 밤)
   ========================================================================= */
const SKY_KEYS = [
  {
    top: '#3f9de4', mid: '#8ecdf8', bottom: '#c6e6fa', sun: '#fff6d8', sunI: 1.0,
    hemiS: '#dff1ff', hemiG: '#ffdcb8', hemi: 0.58,
    dir: '#fff3da', dirI: 1.85, dirPos: new THREE.Vector3(7, 13, 8),
    amb: '#bcd8f0', ambI: 0.14, fog: '#e6f2ff', expo: 1.0, bloom: 0.3,
    star: 0, neonO: 0, cityO: 0.22, bulb: 3.2
  },
  {
    top: '#4f63a8', mid: '#ffb079', bottom: '#ffd9a8', sun: '#ffa964', sunI: 1.35,
    hemiS: '#ffcfa8', hemiG: '#7a5a68', hemi: 0.7,
    dir: '#ff9f63', dirI: 1.95, dirPos: new THREE.Vector3(-10, 6.0, 6),
    amb: '#a893b4', ambI: 0.2, fog: '#ffd6b4', expo: 1.06, bloom: 0.42,
    star: 0.15, neonO: 0.4, cityO: 0.45, bulb: 5.6
  },
  {
    top: '#060d24', mid: '#1d2a52', bottom: '#3a4270', sun: '#d6e4ff', sunI: 0.6,
    hemiS: '#3d5290', hemiG: '#221f38', hemi: 0.4,
    dir: '#8aa6ff', dirI: 0.62, dirPos: new THREE.Vector3(-6, 9, -4),
    amb: '#5b6ba8', ambI: 0.17, fog: '#1e2a4c', expo: 1.12, bloom: 0.58,
    star: 1, neonO: 1, cityO: 0.85, bulb: 8
  }
];
const skyState = {
  top: new THREE.Color(), mid: new THREE.Color(), bottom: new THREE.Color(),
  sun: new THREE.Color(), hemiS: new THREE.Color(), hemiG: new THREE.Color(),
  dir: new THREE.Color(), amb: new THREE.Color(), fog: new THREE.Color(),
  dirPos: new THREE.Vector3()
};
const _c1 = new THREE.Color(), _c2 = new THREE.Color();

function updateSky() {
  const p = clamp(S.layerCount / 34, 0, 1) * 2;   // 0=낮, 1=노을, 2=밤
  const i = Math.min(1, Math.floor(p));
  const t = smooth(0, 1, p - i);
  const A = SKY_KEYS[i], B = SKY_KEYS[i + 1];

  const mixCol = (dst, ka, kb) => { dst.set(ka).convertSRGBToLinear().lerp(_c1.set(kb).convertSRGBToLinear(), t); };
  mixCol(skyState.top, A.top, B.top);
  mixCol(skyState.mid, A.mid, B.mid);
  mixCol(skyState.bottom, A.bottom, B.bottom);
  mixCol(skyState.sun, A.sun, B.sun);
  mixCol(skyState.hemiS, A.hemiS, B.hemiS);
  mixCol(skyState.hemiG, A.hemiG, B.hemiG);
  mixCol(skyState.dir, A.dir, B.dir);
  mixCol(skyState.amb, A.amb, B.amb);
  mixCol(skyState.fog, A.fog, B.fog);

  skyUniforms.uTop.value.copy(skyState.top);
  skyUniforms.uMid.value.copy(skyState.mid);
  skyUniforms.uBottom.value.copy(skyState.bottom);
  skyUniforms.uSunColor.value.copy(skyState.sun);
  skyUniforms.uSunI.value = lerp(A.sunI, B.sunI, t);

  hemi.color.copy(skyState.hemiS);
  hemi.groundColor.copy(skyState.hemiG);
  hemi.intensity = lerp(A.hemi, B.hemi, t);
  sun.color.copy(skyState.dir);
  sun.intensity = lerp(A.dirI, B.dirI, t);
  amb.color.copy(skyState.amb);
  amb.intensity = lerp(A.ambI, B.ambI, t);
  scene.fog.color.copy(skyState.fog);
  renderer.toneMappingExposure = lerp(A.expo, B.expo, t);
  bloomPass.strength = lerp(A.bloom, B.bloom, t);

  // 해 위치/색
  skyState.dirPos.copy(A.dirPos).lerp(B.dirPos, t);
  const focusY = S.topY;
  sun.position.set(skyState.dirPos.x * 1.7, focusY + skyState.dirPos.y * 1.7, skyState.dirPos.z * 1.7);
  sun.target.position.set(0, focusY, 0);
  sun.target.updateMatrixWorld();
  sun.shadow.camera.updateProjectionMatrix();

  const sunDir = _v3.copy(skyState.dirPos).normalize();
  skyUniforms.uSunDir.value.copy(sunDir);
  sunSprite.position.copy(sunDir).multiplyScalar(78).add(new THREE.Vector3(0, focusY * 0.5, 0));
  sunSpriteMat.color.copy(skyState.sun);
  sunSpriteMat.opacity = Math.max(0, lerp(A.sunI, B.sunI, t) * 0.9 - smooth(1.55, 2, p) * 0.62);
  const sSize = lerp(14, 20, smooth(0.7, 1.4, p)) * lerp(1, 0.7, smooth(1.6, 2, p));
  sunSprite.scale.set(sSize, sSize, 1);

  starMat.opacity = lerp(A.star, B.star, t);
  cityMat.opacity = lerp(A.cityO, B.cityO, t);
  neonMat.opacity = lerp(A.neonO, B.neonO, t);
  lampBulbs.forEach((b, idx) => { b.material.emissiveIntensity = lerp(A.bulb, B.bulb, t) + (idx ? 0 : 0.3); });
  lamp1.intensity = lerp(A.bulb, B.bulb, t) * 3.4;
  lamp2.intensity = lerp(A.bulb, B.bulb, t) * 2.8;
}

/* =========================================================================
   게임 로직
   ========================================================================= */
function resetGame() {
  S.stack.forEach(l => layerGroup.remove(l.mesh));
  S.stack.length = 0;
  S.debris.forEach(d => debrisGroup.remove(d.mesh));
  S.debris.length = 0;
  if (S.piece) { layerGroup.remove(S.piece.mesh); S.piece = null; }
  S.falling = null;
  S.score = 0; S.combo = 0; S.perfectStreak = 0; S.fever = false; S.feverPiece = false;
  S.layerCount = 0; S.topY = BASE_TOP; S.topHalf = BASE_HALF; S.topCenter = 0;
  S.pendingSpawn = 0.05; S.overAt = 0; S.theta = Math.PI / 2 * (Math.random() < 0.5 ? 1 : -1);
  S.spawnSign = Math.random() < 0.5 ? 1 : -1;
  updateHud();
  comboHide();
  showcase.visible = false;
}

function spawnPiece() {
  if (S.phase !== 'playing') return;
  const def = nextToppingDef();
  const baseW = S.topHalf * 2;
  const w = S.feverPiece ? Math.min(START_W, baseW * 1.12) : baseW;
  const halfW = w / 2;
  const h = layerHeight(def, w);
  const mesh = makeLayerMesh(def, w, 0);
  layerGroup.add(mesh);
  const range = Math.max(S.topHalf + halfW * 0.9, 0.8);
  S.piece = {
    def, h, halfW, fullHalf: halfW, mesh, x: 0, range,
    omega: 1.12 + Math.min(S.layerCount, 30) * 0.052,
    sx: S.spawnSign
  };
  // 화면 끝에서 시작하되, 즉시 탭해도 곧바로 떨어지지 않도록 안쪽에서 출발
  const startFrac = rnd(0.92, 0.99) * (S.spawnSign > 0 ? 1 : -1);
  S.theta = Math.asin(startFrac);
  S.spawnSign *= -1;
  S.piece.x = range * Math.sin(S.theta);
  S.piece.armAt = performance.now() + 320;
  mesh.position.set(S.piece.x, S.topY + SCOOP_Y, 0);
  gripper.visible = true;
  if (!S.hintShown) { S.hintShown = true; el.dropHint.classList.add('show'); }
}

function updatePiece(dt) {
  const p = S.piece;
  if (!p) return;
  S.theta += p.omega * dt;
  p.x = p.range * Math.sin(S.theta);
  p.mesh.position.x = p.x;
  p.mesh.position.y = S.topY + SCOOP_Y;
  p.mesh.rotation.y = Math.sin(S.theta * 0.5) * 0.03;
}

function tryDrop() {
  if (S.phase !== 'playing' || !S.piece || S.falling) return;
  if (S.piece.armAt && performance.now() < S.piece.armAt) return;
  el.dropHint.classList.remove('show');
  const p = S.piece;
  S.piece = null;
  gripper.visible = false;
  S.falling = {
    mesh: p.mesh, def: p.def, h: p.h, halfW: p.halfW,
    x: p.x, y: p.mesh.position.y, vy: 0, missed: false, spin: 0
  };
  SFX.drop();
}

function landPiece(f) {
  const p = f.mesh;
  const d = f.x - S.topCenter;
  const pieceL = f.x - f.halfW, pieceR = f.x + f.halfW;
  const topL = S.topCenter - S.topHalf, topR = S.topCenter + S.topHalf;
  const L = Math.max(pieceL, topL), R = Math.min(pieceR, topR);
  const overlapHalf = (R - L) / 2;

  // 완전히 빗나감 / 붕괴
  if (overlapHalf <= 0 || overlapHalf < MIN_HALF) {
    f.missed = true;
    f.vy = -1.2;
    f.spin = (d >= 0 ? 1 : -1) * 3.2;
    SFX.cut();
    return true;
  }

  const tol = Math.max(0.085, S.topHalf * 2 * 0.078);
  const perfect = Math.abs(d) <= tol;

  let newHalf, newCenter;
  if (perfect) {
    newCenter = S.topCenter;
    newHalf = S.feverPiece ? Math.max(f.halfW, S.topHalf) : S.topHalf;
  } else {
    newCenter = (L + R) / 2;
    newHalf = overlapHalf;
  }

  // 남는 조각 배치 (폭·중심을 짧게 보간)
  p.position.set(f.x, S.topY, 0);
  p.rotation.set(0, 0, 0);

  const layer = {
    mesh: p, type: f.def, h: f.h,
    center: newCenter, halfW: newHalf,
    baseY: S.topY,
    fromW: f.halfW * 2, toW: newHalf * 2,
    fromC: f.x, toC: newCenter,
    wT: 0, sqT: 0
  };
  S.stack.push(layer);

  // 잘려나간 조각
  if (!perfect) {
    const leftCut = L - pieceL;
    const rightCut = pieceR - R;
    const cutColor = CUT_COLORS[f.def.key] || 0xffffff;
    if (leftCut > 0.05) {
      spawnDebris(f, L - leftCut / 2, S.topY, leftCut, -1, cutColor);
    }
    if (rightCut > 0.05) {
      spawnDebris(f, R + rightCut / 2, S.topY, rightCut, 1, cutColor);
    }
    SFX.cut();
  }

  // 상태 갱신 (잘린 만큼 층도 얇아진다)
  const lh = f.h * (newHalf / Math.max(0.001, f.halfW));
  S.layerCount++;
  S.topY = S.topY + lh;
  S.topHalf = newHalf;
  S.topCenter = newCenter;

  // 점수
  let pts = 8 + Math.floor(S.layerCount * 0.9);
  if (f.def.key === 'cherry') pts += 45;
  if (perfect) {
    S.combo++;
    S.perfectStreak++;
    pts += 18 + Math.min(S.combo, 9) * 9;
    SFX.perfect(S.combo);
    spawnSparks(f.x, S.topY - f.h * 0.4, 0, 22, [1, 0.84, 0.42], 1);
    spawnRing(f.x, S.topY - f.h, 0, 2.6);
    showToast(S.combo >= 3 ? `PERFECT ×${S.combo}` : 'PERFECT!', 'gold');
    if (S.combo >= 2) showCombo(S.combo);
    if (S.perfectStreak >= 5 && !S.fever) {
      S.fever = true;
      S.feverPiece = true;
      S.perfectStreak = 0;
      SFX.fever();
      showToast('FEVER! 폭이 넓어진다', 'fever');
      spawnSparks(0, S.topY + 0.4, 0, 34, [1, 0.55, 0.75], 1.3);
      spawnRing(0, S.topY, 0, 5);
    } else if (S.feverPiece && perfect) {
      S.feverPiece = false;
      S.fever = false;
    }
  } else {
    S.combo = 0;
    S.perfectStreak = 0;
    comboHide();
    SFX.land(1.05);
    spawnCrumbs((L + R) / 2, S.topY + 0.02, 0, 7, CUT_COLORS[f.def.key] || 0xffffff, 1);
    if (S.feverPiece) { S.feverPiece = false; S.fever = false; }
  }

  S.score += pts;
  layer.sqT = 0.0001;
  updateHud();
  S.pendingSpawn = 0.16;
  return false;
}

function spawnDebris(f, cx, y, width, dir, color) {
  const mesh = new THREE.Mesh(f.mesh.geometry, f.mesh.material);
  const dw = Math.max(0.10, width * 0.98);
  mesh.scale.setScalar(dw);
  mesh.position.set(cx, y, 0);
  mesh.castShadow = true;
  debrisGroup.add(mesh);
  S.debris.push({
    mesh, vy: 1.4, vx: dir * rnd(0.7, 1.8), vz: rnd(-0.5, 0.5),
    rx: rnd(-3, 3), ry: rnd(-2, 2), rz: dir * rnd(-4, -1.5),
    life: 5
  });
  spawnCrumbs(cx, y + 0.1, 0, 6, color, 0.9);
}

function updateFalling(dt) {
  const f = S.falling;
  if (!f) return;
  f.vy -= GRAV * dt;
  f.y += f.vy * dt;
  f.mesh.position.set(f.x, f.y, 0);
  if (f.missed) {
    f.mesh.rotation.z += f.spin * dt;
    f.mesh.rotation.x += f.spin * 0.4 * dt;
    if (f.y < -3) { S.falling = null; layerGroup.remove(f.mesh); }
    return;
  }
  if (f.y <= S.topY) {
    f.y = S.topY;
    const dead = landPiece(f);
    S.falling = null;
    if (dead) {
      // 추락 연출
      f.missed = true;
      f.vy = -1.6;
      S.falling = f;
      endGame();
    }
  }
}

function updateDebrisList(dt) {
  for (let i = S.debris.length - 1; i >= 0; i--) {
    const d = S.debris[i];
    d.vy -= 26 * dt;
    d.mesh.position.y += d.vy * dt;
    d.mesh.position.x += d.vx * dt;
    d.mesh.position.z += d.vz * dt;
    d.mesh.rotation.x += d.rx * dt;
    d.mesh.rotation.y += d.ry * dt;
    d.mesh.rotation.z += d.rz * dt;
    d.life -= dt;
    if (d.mesh.position.y < -4 || d.life <= 0) {
      debrisGroup.remove(d.mesh);
      S.debris.splice(i, 1);
    }
  }
}

function updateLayers(dt) {
  for (const l of S.stack) {
    l.wT += dt;
    const e = easeOut(l.wT / 0.13);
    const w = lerp(l.fromW, l.toW, e);
    l.sqT += dt;
    const sq = 1 - 0.18 * Math.exp(-9 * l.sqT) * Math.cos(21 * l.sqT);
    l.mesh.scale.set(w * (1 + (1 - sq) * 0.5), w * sq, w * (1 + (1 - sq) * 0.5));
    l.mesh.position.y = l.baseY;
    l.mesh.position.x = lerp(l.fromC, l.toC, e);
  }
}

function endGame() {
  S.phase = 'over';
  S.overAt = performance.now();
  S.pendingSpawn = 0;
  comboHide();
  SFX.over();
  spawnCrumbs(0, S.topY, 0, 16, 0xffe3c0, 1.2);
}

function showOverCard() {
  const layers = S.layerCount;
  const newRecord = layers > best.layers || S.score > best.score;
  if (layers > best.layers) { best.layers = layers; try { localStorage.setItem(SAVE_L, String(layers)); } catch (e) {} }
  if (S.score > best.score) { best.score = S.score; try { localStorage.setItem(SAVE_S, String(S.score)); } catch (e) {} }
  el.goLayers.textContent = layers;
  el.goScore.textContent = S.score.toLocaleString();
  el.goRank.textContent = rankOf(layers);
  el.goBestLayers.textContent = best.layers + '층';
  el.goBestScore.textContent = best.score.toLocaleString();
  el.goNew.classList.toggle('hidden', !newRecord);
  el.over.classList.add('show');
  updateHud();
}

function rankOf(n) {
  if (n >= 32) return '빙수계의 신';
  if (n >= 24) return '전설의 빙수 장인';
  if (n >= 17) return '빙수 장인';
  if (n >= 11) return '동네 빙수 맛집';
  if (n >= 5) return '빙수 견습생';
  return '수습 알바';
}

/* =========================================================================
   UI
   ========================================================================= */
function updateHud() {
  el.hudLayers.textContent = S.layerCount;
  el.hudScore.textContent = S.score.toLocaleString();
  const b = best.layers > 0 ? best.layers + '층' : '-';
  el.hudBest.textContent = b;
  el.titleBest.textContent = best.layers > 0 ? `${best.layers}층 · ${best.score.toLocaleString()}점` : '아직 없음';
}

let toastTimer = null;
function showToast(text, cls = '') {
  el.toast.className = '';
  el.toast.textContent = text;
  void el.toast.offsetWidth;
  el.toast.className = 'show' + (cls ? ' ' + cls : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.toast.className = ''; }, 760);
}

function showCombo(n) {
  el.comboNum.textContent = n;
  el.combo.classList.remove('hidden');
  el.combo.classList.remove('pop');
  void el.combo.offsetWidth;
  el.combo.classList.add('pop');
}
function comboHide() { el.combo.classList.add('hidden'); }

function updateSoundBtn() {
  el.btnSound.textContent = muted ? '🔇' : '🔊';
  el.btnSound.classList.toggle('off', muted);
}

/* =========================================================================
   카메라
   ========================================================================= */
const camLook = new THREE.Vector3(0, 2, 0);
const camPos = new THREE.Vector3(0, 5, 11);
let camKick = 0;

const quality = { level: 0, auto: true };

function applyQuality() {
  const lv = quality.level;
  const dpr = window.devicePixelRatio || 1;
  const pr = lv === 0 ? Math.min(dpr, 2) : lv === 1 ? Math.min(dpr, 1.5) : 1;
  renderer.setPixelRatio(pr);
  renderer.setSize(W, H, false);
  const rs = lv === 0 ? 1 : lv === 1 ? 0.82 : 0.62;
  composer.setSize(Math.max(2, Math.floor(W * rs)), Math.max(2, Math.floor(H * rs)));
  if (bloomPass) {
    bloomPass.resolution.set(Math.max(2, Math.floor(W * rs * 0.55)), Math.max(2, Math.floor(H * rs * 0.55)));
    bloomPass.enabled = lv < 2;
  }
  renderer.shadowMap.enabled = lv < 2;
  const sm = lv === 0 ? (IS_TOUCH ? 1024 : 2048) : 1024;
  if (sun.shadow.mapSize.x !== sm) {
    sun.shadow.mapSize.set(sm, sm);
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  }
  scene.traverse(o => {
    if (!o.material) return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    list.forEach(m => { m.needsUpdate = true; });
  });
}

function computeCamBase() {
  const aspect = W / H;
  const vFov = camera.fov * Math.PI / 180;
  const needW = aspect < 0.85 ? 5.0 : 7.6;
  const dW = (needW / 2) / (Math.tan(vFov / 2) * aspect);
  camBase = Math.max(8.6, dW);
  camDist = camBase;
}

function updateCamera(dt) {
  const topY = S.phase === 'title' ? BASE_TOP : S.topY;
  const lookY = topY + 0.35;
  const follow = S.piece ? clamp(S.piece.x * 0.24, -0.62, 0.62) : 0;

  let tx = follow, ty = lookY + 1.55, tz = camDist;
  let lx = follow, ly = lookY, lz = 0;

  if (S.phase === 'title') {
    const a = Math.sin(S.time * 0.30) * 0.16;
    const d = camDist * 0.94;
    tx = Math.sin(a) * d; tz = Math.cos(a) * d;
    ty = 1.15 + 1.75;
    lx = 0; ly = 1.45;
  }

  const k = 1 - Math.pow(0.0025, dt);
  camPos.x = lerp(camPos.x, tx, k);
  camPos.y = lerp(camPos.y, ty, k);
  camPos.z = lerp(camPos.z, tz, k);
  camLook.x = lerp(camLook.x, lx, k);
  camLook.y = lerp(camLook.y, ly, k);
  camLook.z = lerp(camLook.z, lz, k);

  camKick *= Math.pow(0.02, dt);
  camera.position.set(camPos.x, camPos.y + camKick, camPos.z);
  camera.lookAt(camLook);
}

/* =========================================================================
   루프
   ========================================================================= */
let last = performance.now();
let paused = false;

function update(dt) {
  S.time += dt;

  if (S.phase === 'playing') {
    if (S.piece) updatePiece(dt);
    if (S.falling) updateFalling(dt);
    if (S.pendingSpawn > 0) {
      S.pendingSpawn -= dt;
      if (S.pendingSpawn <= 0) spawnPiece();
    }
  } else if (S.phase === 'over') {
    if (S.falling) updateFalling(dt);
  }

  updateLayers(dt);
  updateDebrisList(dt);
  updateSparks(dt);
  updateRings(dt);
  updateCrumbs(dt);
  updateCamera(dt);
  updateSky();
  updateShowcase(dt);
  updateGripper();

  if (S.overAt && performance.now() - S.overAt > 800) {
    S.overAt = 0;
    showOverCard();
  }
}

function updateShowcase(dt) {
  if (!showcase.visible) return;
  showcase.rotation.y = Math.sin(S.time * 0.26) * 0.55;
  const ch = showcase.children[4];
  if (ch) ch.position.y = ch.userData.by + Math.sin(S.time * 1.5) * 0.05;
}

function updateGripper() {
  if (!S.piece) return;
  const p = S.piece;
  const hw = p.halfW + 0.09;
  gripper.position.set(p.x, p.mesh.position.y + p.h * 0.98, 0);
  gripper.userData.bar.scale.x = hw * 2 + 0.16;
  gripper.children.forEach(o => { if (o.userData.sgn) o.position.x = o.userData.sgn * hw; });
}

let perfAcc = 0, perfN = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000;
  last = now;
  if (paused) return;
  let dt = raw > 0 ? raw : 0.016;
  dt = Math.min(dt, 0.1);
  update(dt);
  composer.render();

  // 느린 기기: 자동으로 해상도·효과를 낮춘다
  if (raw > 0 && raw < 0.9) {
    perfAcc += raw; perfN++;
    if (perfAcc > 1.6) {
      const avg = perfAcc / perfN;
      if (quality.auto && avg > 0.075 && quality.level < 2) { quality.level++; applyQuality(); }
      perfAcc = 0; perfN = 0;
    }
  }
}

/* =========================================================================
   시작 / 재시작
   ========================================================================= */
function startGame() {
  if (S.phase === 'playing') return;
  SFX.init(); SFX.resume(); SFX.start();
  el.title.classList.remove('show');
  el.over.classList.remove('show');
  el.dropHint.classList.remove('show');
  resetGame();
  S.phase = 'playing';
  S.hintShown = false;
  updateHud();
}

function retryGame() {
  SFX.init(); SFX.resume(); SFX.start();
  el.over.classList.remove('show');
  resetGame();
  S.phase = 'playing';
  S.hintShown = false;
  updateHud();
}

function goTitle() {
  el.over.classList.remove('show');
  resetGame();
  S.phase = 'title';
  showcase.visible = true;
  el.title.classList.add('show');
  updateHud();
}

/* =========================================================================
   이벤트
   ========================================================================= */
function onPointerDown(e) {
  if (e.target && e.target.closest && e.target.closest('button')) return;
  if (S.phase === 'playing') {
    e.preventDefault();
    tryDrop();
  } else if (S.phase === 'title') {
    e.preventDefault();
    startGame();
  }
}
window.addEventListener('pointerdown', onPointerDown, { passive: false });

window.addEventListener('keydown', e => {
  if (e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter') {
    if (S.phase === 'playing') { e.preventDefault(); tryDrop(); }
    else if (S.phase === 'title') { e.preventDefault(); startGame(); }
    else if (S.phase === 'over' && el.over.classList.contains('show')) {
      // 결과 화면에서 Enter는 다시 도전
      if (!document.activeElement || document.activeElement.tagName !== 'BUTTON') { e.preventDefault(); retryGame(); }
    }
  }
});

el.btnStart.addEventListener('click', e => { e.stopPropagation(); startGame(); });
el.btnRetry.addEventListener('click', e => { e.stopPropagation(); retryGame(); });
el.btnHome.addEventListener('click', e => { e.stopPropagation(); goTitle(); });
el.title.addEventListener('click', e => { if (!e.target.closest('button')) startGame(); });
el.btnSound.addEventListener('click', e => {
  e.stopPropagation();
  SFX.init();
  const m = !muted;
  SFX.setMuted(m);
  try { localStorage.setItem(SAVE_M, m ? '1' : '0'); } catch (err) {}
  updateSoundBtn();
  if (!m) { SFX.resume(); SFX.tone(880, 0.12, { type: 'triangle', vol: 0.1 }); }
});

function onResize() {
  W = innerWidth; H = innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(W, H, false);
  composer.setSize(W, H);
  camera.aspect = W / H;
  camera.updateProjectionMatrix();
  computeCamBase();
  applyQuality();
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 220));

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { last = performance.now(); }
  else { last = performance.now(); }
});

let ctxTimer = null;
el.canvas.addEventListener('webglcontextlost', e => {
  e.preventDefault();
  paused = true;
  console.warn('[bingsu] context lost');
  el.ctxLost.classList.remove('hidden');
  clearTimeout(ctxTimer);
  ctxTimer = setTimeout(() => {
    try { if (renderer && renderer.forceContextRestore) renderer.forceContextRestore(); } catch (err) {}
    ctxTimer = setTimeout(() => { if (paused) location.reload(); }, 6000);
  }, 2500);
}, false);

el.canvas.addEventListener('webglcontextrestored', () => {
  clearTimeout(ctxTimer);
  // 부분 복구보다 전체 다시 불러오기가 안전하다 (기록은 localStorage에 남음)
  console.warn('[bingsu] context restored → reload');
  try { location.reload(); } catch (e) {}
}, false);

/* =========================================================================
   초기화
   ========================================================================= */
computeCamBase();
updateSoundBtn();
updateHud();
S.phase = 'title';
showcase.visible = true;
updateSky();
camera.position.set(0, 4.6, camBase);
requestAnimationFrame(frame);
setTimeout(() => {
  el.loading.classList.add('done');
  setTimeout(() => el.loading.classList.add('hidden'), 600);
}, 260);

// 테스트/디버그 훅
window.__bingsu = {
  _: { scene, renderer, bloomPass: () => bloomPass, sun, hemi, amb, camera, envTex, world, table, baseIce, bowl },
  quality,
  setQuality(lv) { quality.level = lv; applyQuality(); },
  autoQuality(on) { quality.auto = !!on; },
  state: S,
  start: startGame,
  retry: retryGame,
  home: goTitle,
  drop: tryDrop,
  dropAt(dx) {
    if (!S.piece) return false;
    const p = S.piece;
    p.armAt = 0;
    p.x = S.topCenter + dx;
    p.mesh.position.x = p.x;
    tryDrop();
    return true;
  },
  setPieceX(x) {
    if (!S.piece) return false;
    S.piece.x = x; S.piece.mesh.position.x = x; updateGripper();
    return true;
  },
  snap() {
    composer.render();
    try { return el.canvas.toDataURL('image/png'); } catch (e) { return ''; }
  },
  info() {
    return {
      phase: S.phase, layers: S.layerCount, score: S.score, combo: S.combo,
      topHalf: +S.topHalf.toFixed(3), topCenter: +S.topCenter.toFixed(3),
      topY: +S.topY.toFixed(3), bestLayers: best.layers, bestScore: best.score,
      piece: S.piece ? { x: +S.piece.x.toFixed(3), range: +S.piece.range.toFixed(3) } : null
    };
  }
};
