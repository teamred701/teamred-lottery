/* 抽選の演出（見た目のみ。当選者は app.js の performLottery が決める） */
(function () {
'use strict';

const W = 960, H = 540;
const REVEAL_SECONDS = 4;
const FONT = '"Hiragino Maru Gothic ProN","Hiragino Sans",sans-serif';
const FILES = ['yama_yoroi.png', 'mitama_yoroi.png', 'leelee_yoroi.png', 'towa_yoroi.png', 'makami_yoroi.png',
  'luna_yoroi.png', 'mitama.png', 'yama.png', 'leelee.png', 'yama_rainbow.png', 'mitama_rainbow.png',
  'bg_entrance.jpg', 'bg_redroyal.jpg', 'bg_bigscreen.jpg', 'logo.png'];
const IMG = {};
let ctx = null, scene = null, current = null, NAMES = [], soundEnabled = true;
let loading = null;

function preload() {
  if (!loading) {
    loading = Promise.all(FILES.map(file => {
      const im = new Image();
      im.src = 'effects/' + file;
      IMG[file.replace(/\.\w+$/, '')] = im;
      return im.decode();
    })).then(() => true).catch(() => { loading = null; return false; });
  }
  return loading;
}

/* ---------- 音（すべてプログラムで合成） ---------- */
let AC = null;
function audio() {
  if (!soundEnabled) return null;
  AC = AC || new (window.AudioContext || window.webkitAudioContext)();
  if (AC.state === 'suspended') AC.resume();
  return AC;
}
function tone(freq, dur, type, vol, slide, delay) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + (delay || 0);
  const o = a.createOscillator(), g = a.createGain();
  o.type = type || 'sine';
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  g.gain.setValueAtTime(vol || 0.2, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t); o.stop(t + dur);
}
function noise(dur, vol, filterType, freq, delay) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + (delay || 0);
  const buf = a.createBuffer(1, Math.ceil(a.sampleRate * dur), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  s.buffer = buf; f.type = filterType; f.frequency.value = freq;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(g).connect(a.destination);
  s.start(t);
}
const sfx = {
  don(v)  { tone(130, 0.35, 'sine', 0.55 * (v || 1), 48); noise(0.08, 0.2 * (v || 1), 'lowpass', 700); },
  ka()    { tone(900, 0.05, 'square', 0.08, 500); noise(0.04, 0.15, 'highpass', 2500); },
  tick()  { tone(1200, 0.04, 'triangle', 0.12); },
  rattle(){ noise(0.07, 0.18, 'bandpass', 1800); },
  whoosh(){ noise(0.35, 0.12, 'bandpass', 700); },
  bell()  { [2093, 2637, 3136].forEach((f, i) => tone(f, 0.18, 'triangle', 0.05, null, i * 0.012)); noise(0.06, 0.05, 'highpass', 6000); },
  chime(n){ tone([523,587,659,698,784,880,988,1047,1175,1319][n % 10], 0.4, 'triangle', 0.12); },
  finale(){ sfx.don(1.3); setTimeout(() => sfx.don(1.3), 170);
            [523,659,784,1047].forEach((f, i) => tone(f, 0.7, 'triangle', 0.16, null, 0.2 + i * 0.09));
            noise(1.0, 0.12, 'highpass', 4000, 0.18); }
};

/* ---------- 描画の部品 ---------- */
const rnd = i => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = x => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
const back = x => { x = clamp(x, 0, 1) - 1; return 1 + 2.7 * x * x * x + 1.7 * x * x; };

function bg(key, dim) {
  const im = IMG[key];
  ctx.drawImage(im, 0, (im.height - im.width * H / W) / 2, im.width, im.width * H / W, 0, 0, W, H);
  if (dim) { ctx.fillStyle = 'rgba(0,0,0,' + dim + ')'; ctx.fillRect(0, 0, W, H); }
}
function grad(c1, c2) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, c1); g.addColorStop(1, c2);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}
// x は中心、bottom は画像の下端
function chara(key, x, bottom, size, rot, squash, flip) {
  const im = IMG[key];
  const w = size * im.width / im.height, h = size;
  ctx.save();
  ctx.translate(x, bottom);
  ctx.rotate(rot || 0);
  ctx.scale((flip ? -1 : 1) * (1 + (squash || 0)), 1 - (squash || 0));
  ctx.drawImage(im, -w / 2, -h, w, h);
  const hat = HATS[key];
  if (hat && scene.xmas) santaHat(-w / 2 + w * hat[0], -h + h * hat[1], w * hat[2]);
  ctx.restore();
}
const HATS = { mitama: [0.47, 0.2, 0.36], yama: [0.45, 0.27, 0.36], yama_rainbow: [0.45, 0.27, 0.36],
               mitama_rainbow: [0.47, 0.2, 0.36], leelee: [0.45, 0.27, 0.34] };
function santaHat(x, y, w) {
  ctx.lineWidth = Math.max(2, w * 0.03); ctx.strokeStyle = '#111';
  ctx.fillStyle = '#d4101c';
  ctx.beginPath(); ctx.moveTo(x - w / 2, y);
  ctx.quadraticCurveTo(x - w * 0.1, y - w * 0.95, x + w * 0.62, y - w * 0.4);
  ctx.quadraticCurveTo(x + w * 0.3, y - w * 0.35, x + w / 2, y);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.roundRect(x - w * 0.58, y - w * 0.08, w * 1.16, w * 0.2, w * 0.1); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(x + w * 0.64, y - w * 0.37, w * 0.13, 0, 7); ctx.fill(); ctx.stroke();
}
function text(str, x, y, size, fill, stroke, maxWidth) {
  const mw = maxWidth || W - 20;
  ctx.font = '900 ' + size + 'px ' + FONT;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (stroke) { ctx.lineWidth = size * 0.16; ctx.lineJoin = 'round'; ctx.strokeStyle = stroke; ctx.strokeText(str, x, y, mw); }
  ctx.fillStyle = fill; ctx.fillText(str, x, y, mw);
}
function taiko(x, y, r, hit) {
  ctx.save(); ctx.translate(x, y); ctx.scale(1 + hit * 0.05, 1 - hit * 0.04);
  ctx.fillStyle = '#6b2a12'; ctx.beginPath(); ctx.arc(0, 0, r * 1.18, 0, 7); ctx.fill();
  ctx.fillStyle = '#a2481f'; ctx.beginPath(); ctx.arc(0, 0, r * 1.1, 0, 7); ctx.fill();
  ctx.fillStyle = '#f4e6c8'; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
  ctx.fillStyle = '#222';
  for (let i = 0; i < 20; i++) {
    const a = i / 20 * Math.PI * 2;
    ctx.beginPath(); ctx.arc(Math.cos(a) * r * 1.04, Math.sin(a) * r * 1.04, r * 0.045, 0, 7); ctx.fill();
  }
  ctx.strokeStyle = '#c4121f'; ctx.lineWidth = r * 0.12;
  for (let k = 0; k < 3; k++) {
    ctx.beginPath(); ctx.arc(0, 0, r * 0.32, k * 2.09, k * 2.09 + 1.4); ctx.stroke();
  }
  ctx.restore();
}
function stick(x, y, len, angle) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
  ctx.fillStyle = '#e9c58a'; ctx.strokeStyle = '#4a2a10'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(0, -len * 0.05, len, len * 0.1, len * 0.05); ctx.fill(); ctx.stroke();
  ctx.restore();
}
function snow(t) {
  ctx.fillStyle = '#fff';
  for (let i = 0; i < 110; i++) {
    const x = (rnd(i) * W + Math.sin(t + i) * 18 + W) % W;
    const y = (rnd(i + 500) * H + t * (30 + rnd(i + 900) * 60)) % H;
    ctx.globalAlpha = 0.4 + rnd(i + 77) * 0.6;
    ctx.beginPath(); ctx.arc(x, y, 1.5 + rnd(i + 33) * 3, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
function confetti(tr) {
  const colors = ['#ffd23f', '#ff4d6d', '#4cc9f0', '#80ed99', '#c77dff', '#fff'];
  for (let i = 0; i < 160; i++) {
    const a = rnd(i) * Math.PI * 2, v = 120 + rnd(i + 200) * 520;
    const x = W / 2 + Math.cos(a) * v * Math.min(tr, 1.2);
    const y = H / 2 + Math.sin(a) * v * Math.min(tr, 1.2) * 0.7 + 150 * tr * tr;
    if (y > H + 20) continue;
    ctx.save(); ctx.translate(x, y); ctx.rotate(tr * 6 + i);
    ctx.fillStyle = colors[i % colors.length]; ctx.fillRect(-6, -3, 12, 6);
    ctx.restore();
  }
}
// 当選者が1名なら大きく、2〜6名は一覧、それ以上は人数を表示する
function winnerBanner(tr, name, label, y) {
  const list = current.winners;
  const rows = list.length > 1 && list.length <= 6 ? Math.ceil(list.length / 2) : 0;
  const w = rows ? 760 : 580, h = rows ? 100 + rows * 66 : 180;
  const s = back(tr * 2.2);
  ctx.save(); ctx.translate(W / 2, clamp(y || H / 2, h / 2 + 10, H - h / 2 - 10)); ctx.scale(s, s);
  ctx.fillStyle = '#fff8e6'; ctx.strokeStyle = '#e8a317'; ctx.lineWidth = 8;
  ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 24); ctx.fill(); ctx.stroke();
  text(label || '当選者', 0, -h / 2 + 38, 30, '#c4121f', null, w - 40);
  if (rows) {
    list.forEach((n, i) => {
      const alone = i === list.length - 1 && list.length % 2 === 1;
      text(n, alone ? 0 : (i % 2 ? w / 4 : -w / 4), -h / 2 + 110 + Math.floor(i / 2) * 66, 46, '#1d0a05', null, w / 2 - 30);
    });
  } else {
    text(list.length === 1 ? list[0] : list.length + '名 決定！', 0, 24, 82, '#1d0a05', null, w - 40);
  }
  ctx.restore();
}
// 太鼓の拍：だんだん速くなる。返り値は拍番号と拍内の位置
function beats(t, D, from, to) {
  const p = clamp(t / D, 0, 1);
  const n = from * t + (to - from) * D * Math.pow(p, 4) / 4;
  return { n: Math.floor(n), f: n - Math.floor(n) };
}
function once(s, key, value, fn) { if (s[key] !== value) { s[key] = value; fn(); } }

/* ---------- 演出 ---------- */
const SCENES = [
{ id: 'taiko', label: '① 太鼓ドラムロール', draw(s, t, D, p, tr) {
  bg('bg_redroyal', 0.25);
  const b = beats(t, D, 1.6, 15), hit = tr < 0 ? 1 - b.f : Math.max(0, 1 - tr * 3);
  if (tr < 0) once(s, 'n', b.n, () => sfx.don(0.5 + p * 0.5));
  const sh = tr < 0 ? p * p * 9 * hit : hit * 20;
  ctx.save(); ctx.translate((rnd(b.n) - 0.5) * sh * 2, (rnd(b.n + 9) - 0.5) * sh);
  chara(s.rare ? 'yama_rainbow' : 'yama_yoroi', W / 2, 430 - hit * 14, 390, Math.sin(b.n * Math.PI) * 0.04, hit * 0.03);
  taiko(W / 2, 430, 120, hit);
  const left = b.n % 2 === 0;
  stick(250, 300, 190, left && tr < 0 ? 0.25 + hit * 0.45 : 0.05 - hit * (tr >= 0 ? -0.65 : 0));
  stick(710, 300, 190, Math.PI - (!left && tr < 0 ? 0.25 + hit * 0.45 : 0.05 - hit * (tr >= 0 ? -0.65 : 0)));
  ctx.restore();
  if (tr < 0) text(p < 0.45 ? 'ドン…' : p < 0.75 ? 'ドン ドン！' : 'ドドドドド！！', W / 2, 60, 40 + p * 30, '#ffe27a', '#5a0000');
  else { confetti(tr); text('ドドン！！', W / 2, 90, 74, '#ffe27a', '#5a0000'); winnerBanner(tr, s.name, null, 300); }
}},
{ id: 'troop', label: '② お祭り太鼓隊', draw(s, t, D, p, tr) {
  bg('bg_entrance', 0.3);
  const cast = ['mitama_yoroi', 'leelee_yoroi', s.rare ? 'yama_rainbow' : 'yama_yoroi', 'towa_yoroi', 'luna_yoroi'];
  const order = [2, 1, 3, 0, 4];
  const joined = tr >= 0 ? 5 : Math.min(5, 1 + Math.floor(p * 6));
  const b = beats(t, D, 2.4, 14);
  if (tr < 0) once(s, 'n', b.n, () => { sfx.don(0.5 + joined * 0.1); if (joined > 2 && b.n % 2) sfx.ka(); });
  for (let k = 0; k < joined; k++) {
    const i = order[k], x = 120 + i * 180;
    const hit = tr < 0 ? (b.n % joined === k || p > 0.8 ? 1 - b.f : 0) : Math.abs(Math.sin(tr * 8 + i)) * Math.max(0, 1 - tr);
    chara(cast[i], x, 465 - hit * 36, 235, (i - 2) * 0.015, hit * 0.04);
    taiko(x, 462, 54, hit);
    stick(x - 100, 405, 80, 0.2 + hit * 0.6);
    stick(x + 100, 405, 80, Math.PI - 0.2 - hit * 0.6);
  }
  if (tr < 0) text('わっしょい！ ' + joined + '人', W / 2, 60, 44, '#fff', '#8a0010');
  else { confetti(tr); winnerBanner(tr, s.name, null, 150); }
}},
{ id: 'charge', label: '③ 出陣演出', draw(s, t, D, p, tr) {
  grad('#3b0a0a', '#c9941c');
  const open = tr < 0 ? 0 : ease(tr * 2.2);
  if (tr >= 0) {
    ctx.save(); ctx.translate(W / 2, H / 2);
    ctx.fillStyle = 'rgba(255,240,170,.35)';
    for (let i = 0; i < 18; i++) { ctx.rotate(Math.PI / 9); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(700, -50 + Math.sin(tr) * 5); ctx.lineTo(700, 50); ctx.fill(); }
    ctx.restore();
    winnerBanner(tr, s.name, '一番槍！当選者');
  }
  for (let side = 0; side < 2; side++) {
    ctx.save(); ctx.translate(side === 0 ? -open * 500 : open * 500, 0);
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = (i + side) % 2 ? '#f7f2e8' : '#c4121f';
      ctx.fillRect(side * 480 + i * 80, 0, 81, H);
    }
    ctx.fillStyle = '#2a0505'; ctx.fillRect(side * 480, 0, 480, 26);
    ctx.restore();
  }
  const cast = ['mitama_yoroi', 'luna_yoroi', 'towa_yoroi', 'makami_yoroi', 'leelee_yoroi', s.rare ? 'yama_rainbow' : 'yama_yoroi'];
  const slots = [90, 870, 230, 730, 380, 580];
  const come = Math.floor(clamp(p / 0.85, 0, 0.999) * 6);
  if (tr < 0) once(s, 'c', come, () => { sfx.whoosh(); sfx.don(1); });
  for (let i = 0; i <= (tr >= 0 ? 5 : come); i++) {
    const from = i % 2 ? W + 200 : -200;
    const k = tr >= 0 ? 1 : back((clamp(p / 0.85, 0, 1) * 6 - i) * 1.5);
    const x = from + (slots[i] - from) * k + (i % 2 ? open * 60 : -open * 60) * (i > 3 ? 4 : 0);
    chara(cast[i], x, 560 + Math.sin(t * 9 + i) * 6, i > 3 ? 300 : 260, 0, 0);
  }
  if (tr < 0) text(p < 0.85 ? '出陣じゃ！' : 'いざ、開幕！', W / 2, 90, 60 + (p > 0.85 ? 16 : 0), '#ffe27a', '#3a0000');
}},
{ id: 'screen', label: '④ 大型ビジョン', draw(s, t, D, p, tr) {
  bg('bg_bigscreen', 0.2);
  ctx.fillStyle = '#0b0b12'; ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 8;
  ctx.beginPath(); ctx.roundRect(190, 70, 580, 360, 18); ctx.fill(); ctx.stroke();
  const total = Math.round(D * 9);
  const pos = total * (1 - Math.pow(1 - p, 3));
  const winnerAt = NAMES.indexOf(s.name);
  ctx.save(); ctx.beginPath(); ctx.rect(196, 76, 568, 348); ctx.clip();
  const base = Math.floor(pos);
  for (let k = -3; k <= 3; k++) {
    const idx = ((winnerAt - total + base + k) % NAMES.length + NAMES.length) % NAMES.length;
    const y = 250 - (k - (pos - base)) * 105;
    const near = 1 - clamp(Math.abs(y - 250) / 220, 0, 1);
    ctx.globalAlpha = 0.2 + near * 0.8;
    text(NAMES[idx], W / 2, y, 34 + near * 38, near > 0.75 ? '#fff' : '#8fd3ff', null, 540);
  }
  ctx.restore(); ctx.globalAlpha = 1;
  ctx.strokeStyle = '#ff3352'; ctx.lineWidth = 5; ctx.strokeRect(200, 197, 560, 106);
  if (tr < 0) once(s, 'n', Math.round(pos), () => sfx.tick());
  chara(s.rare ? 'mitama_rainbow' : 'mitama', 130, 545, 250, Math.sin(t * 5) * 0.05, 0);
  chara(s.rare ? 'yama_rainbow' : 'yama', 840, 545, 250, -Math.sin(t * 5) * 0.05, 0, true);
  if (tr < 0) text('だれになるかな…？', W / 2, 480, 36, '#fff', '#400');
  else { confetti(tr); winnerBanner(tr, s.name, null, 250); }
}},
{ id: 'garapon', label: '⑤ ガラポン福引', draw(s, t, D, p, tr) {
  grad('#a30d17', '#4d0308');
  ctx.fillStyle = '#7a4a1d'; ctx.fillRect(0, 440, W, 100);
  const spinEnd = 0.8;
  const q = clamp(p / spinEnd, 0, 1);
  const ang = D * spinEnd * 7 * (q - q * q * 0.35);
  if (p < spinEnd) once(s, 'n', Math.floor(ang * 1.7), () => sfx.rattle());
  chara(s.rare ? 'yama_rainbow' : 'mitama', 205, 450 + Math.sin(ang) * 8, 300, Math.sin(ang) * 0.05, 0);
  ctx.fillStyle = '#5b3412';
  ctx.beginPath(); ctx.moveTo(480, 230); ctx.lineTo(390, 445); ctx.lineTo(420, 445); ctx.lineTo(480, 290); ctx.lineTo(540, 445); ctx.lineTo(570, 445); ctx.fill();
  ctx.save(); ctx.translate(480, 230); ctx.rotate(ang);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) ctx.lineTo(Math.cos(i * Math.PI / 4) * 150, Math.sin(i * Math.PI / 4) * 150);
  ctx.closePath(); ctx.fillStyle = '#d99a3a'; ctx.fill(); ctx.lineWidth = 10; ctx.strokeStyle = '#6b3d10'; ctx.stroke();
  for (let i = 0; i < 8; i++) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(i * Math.PI / 4) * 150, Math.sin(i * Math.PI / 4) * 150); ctx.lineWidth = 3; ctx.stroke(); }
  ctx.restore();
  text('福', 480, 230, 90, '#c4121f', '#fff3d0');
  ctx.strokeStyle = '#333'; ctx.lineWidth = 14; ctx.beginPath(); ctx.moveTo(480, 230);
  const hx = 480 - Math.cos(ang) * 105, hy = 230 - Math.sin(ang) * 105; ctx.lineTo(hx, hy); ctx.stroke();
  ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(hx, hy, 16, 0, 7); ctx.fill();
  ctx.fillStyle = '#c4121f'; ctx.fillRect(600, 410, 260, 34);
  const color = s.rare ? 'hsl(' + (t * 200 % 360) + ',95%,60%)' : '#ffd23f';
  if (p >= spinEnd && tr < 0.35) {
    const d = clamp((p - spinEnd) / (1 - spinEnd), 0, 1);
    const x = 590 + d * 150, y = d < 0.4 ? 330 + Math.pow(d / 0.4, 2) * 62 : 392 - Math.abs(Math.sin((d - 0.4) / 0.6 * Math.PI * 2)) * 45 * (1 - d);
    once(s, 'drop', 1, () => sfx.don(0.8));
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, 24, 0, 7); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#7a4f00'; ctx.stroke();
  }
  if (tr < 0) text(p < spinEnd ? 'ガラガラガラ…' : 'コロン！', W / 2, 55, 48, '#fff', '#4d0308');
  else if (tr >= 0.35) { confetti(tr - 0.35); winnerBanner(tr - 0.35, s.name, s.rare ? '虹の玉！当選者' : '金の玉！当選者'); }
}},
{ id: 'flame', label: '⑥ 炎のルーレット', draw(s, t, D, p, tr) {
  grad('#12030a', '#3a0510');
  const colors = ['#ff2e2e', '#ff8a1f', '#ffd21f', '#4cd137', '#1fa8ff', '#3b5bff', '#b44cff'];
  const ang = t * 1.2 + D * 8 * Math.pow(p, 3) / 3;
  const R = tr >= 0 ? 190 + ease(tr * 2) * 500 : 190 - ease((p - 0.82) / 0.18) * 170;
  if (tr < 0) once(s, 'n', Math.floor(ang * 7 / (Math.PI * 2)), () => sfx.chime(Math.floor(ang * 7 / (Math.PI * 2))));
  // 炎が中心に集まる様子が見えるよう、ロゴは炎より先に描く
  if (tr < 0) {
    const sz = 270 + Math.sin(t * (4 + p * 20)) * 12 * p;
    ctx.save(); ctx.beginPath(); ctx.arc(W / 2, H / 2, sz * 0.485, 0, 7); ctx.clip();
    ctx.drawImage(IMG.logo, W / 2 - sz / 2, H / 2 - sz / 2, sz, sz); ctx.restore();
  }
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 7; i++) {
    for (let k = 9; k >= 0; k--) {
      const a = ang + i * Math.PI * 2 / 7 - k * 0.07;
      const x = W / 2 + Math.cos(a) * R, y = H / 2 + Math.sin(a) * R;
      const r = (34 - k * 3) * (1 + Math.sin(t * 20 + i + k) * 0.12);
      ctx.globalAlpha = 1 - k / 11;
      ctx.fillStyle = s.rare ? 'hsl(' + ((t * 150 + i * 51 + k * 12) % 360) + ',100%,55%)' : colors[i];
      ctx.beginPath(); ctx.moveTo(x, y - r * 2.1); ctx.quadraticCurveTo(x + r * 1.3, y - r * 0.3, x + r * 0.7, y + r * 0.5);
      ctx.arc(x, y + r * 0.3, r * 0.75, 0, Math.PI); ctx.quadraticCurveTo(x - r * 1.2, y - r * 0.4, x, y - r * 2.1); ctx.fill();
    }
  }
  ctx.restore();
  if (tr >= 0) {
    ctx.fillStyle = 'rgba(255,255,255,' + Math.max(0, 1 - tr * 2.5) + ')'; ctx.fillRect(0, 0, W, H);
    confetti(tr); winnerBanner(tr, s.name);
  }
}},
{ id: 'santa', label: '🎅 サンタのプレゼント便', xmas: true, draw(s, t, D, p, tr) {
  grad('#050b2e', '#24407a');
  ctx.fillStyle = '#fff3b0'; ctx.beginPath(); ctx.arc(800, 100, 55, 0, 7); ctx.fill();
  ctx.fillStyle = '#eaf4ff'; ctx.beginPath(); ctx.moveTo(0, 540); ctx.lineTo(0, 460); ctx.quadraticCurveTo(250, 400, 500, 470); ctx.quadraticCurveTo(760, 520, W, 440); ctx.lineTo(W, 540); ctx.fill();
  const fly = (t * (0.28 + 0.1 * p)) % 1;
  const sx = tr >= 0 ? 1200 : -220 + fly * 1400, sy = 200 + Math.sin(t * 3) * 25;
  if (tr < 0) once(s, 'n', Math.floor(t * (3 + p * 7)), () => sfx.bell());
  if (tr < 0) {
    for (let i = 0; i < 6; i++) {
      const age = (t * 1.3 + i / 6) % 1;
      const gx = sx - 60 - age * 160, gy = sy + age * age * 300;
      ctx.save(); ctx.translate(gx, gy); ctx.rotate(age * 5 + i);
      ctx.fillStyle = ['#e63946', '#2a9d8f', '#f4a261'][i % 3]; ctx.fillRect(-17, -17, 34, 34);
      ctx.fillStyle = '#ffe27a'; ctx.fillRect(-3, -17, 6, 34); ctx.fillRect(-17, -3, 34, 6);
      ctx.restore();
    }
  }
  text('🦌', sx + 190, sy + 30, 74, '#fff'); text('🦌', sx + 120, sy + 45, 74, '#fff');
  ctx.strokeStyle = '#c9941c'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(sx + 40, sy + 40); ctx.lineTo(sx + 170, sy + 35); ctx.stroke();
  chara(s.rare ? 'yama_rainbow' : 'yama', sx - 20, sy + 60, 190, -0.05, 0);
  ctx.fillStyle = '#c4121f'; ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(sx - 110, sy + 25); ctx.lineTo(sx + 55, sy + 40); ctx.quadraticCurveTo(sx + 45, sy + 100, sx - 20, sy + 95); ctx.lineTo(sx - 95, sy + 85); ctx.closePath(); ctx.fill(); ctx.stroke();
  snow(t);
  if (tr < 0) text('プレゼントはだれに…？', W / 2, 55, 40, '#fff', '#0b1a4a');
  else {
    const fall = ease(tr / 0.7), y = -150 + fall * 560, openT = tr - 0.8;
    if (openT >= 0) { confetti(openT); winnerBanner(openT, s.name, '🎁 メリークリスマス！', 190); once(s, 'o', 1, () => sfx.finale()); }
    ctx.fillStyle = '#d4101c'; ctx.fillRect(390, y - 70, 180, 140);
    ctx.fillStyle = '#ffd76a'; ctx.fillRect(468, y - 70, 24, 140);
    ctx.save(); ctx.translate(480, y - 85);
    if (openT >= 0) { ctx.translate(openT * 300, -openT * 260 + openT * openT * 420); ctx.rotate(openT * 4); }
    ctx.fillStyle = '#b00d18'; ctx.fillRect(-102, -18, 204, 36); ctx.fillStyle = '#ffd76a'; ctx.fillRect(-12, -18, 24, 36);
    text('🎀', 0, -34, 48, '#fff'); ctx.restore();
  }
}},
{ id: 'tree', label: '🎄 ツリー点灯', xmas: true, draw(s, t, D, p, tr) {
  grad('#071a14', '#10402e');
  ctx.fillStyle = '#eaf4ff'; ctx.fillRect(0, 480, W, 60);
  ctx.fillStyle = '#6b3d10'; ctx.fillRect(455, 440, 50, 50);
  ctx.fillStyle = '#1f7a45';
  [[70, 220, 130], [150, 340, 180], [250, 450, 230]].reverse().forEach(([top, bottom, half]) => {
    ctx.beginPath(); ctx.moveTo(480, top); ctx.lineTo(480 + half, bottom); ctx.lineTo(480 - half, bottom); ctx.fill();
  });
  const lights = [];
  for (let row = 0; row < 8; row++) {
    const y = 425 - row * 40, half = 200 - row * 24, n = Math.max(2, 9 - row);
    for (let i = 0; i < n; i++) lights.push([480 - half + (i + 0.5) * half * 2 / n, y + Math.sin(i * 2) * 8]);
  }
  const lit = tr >= 0 ? lights.length : Math.floor(Math.pow(p, 1.4) * lights.length);
  if (tr < 0) once(s, 'n', Math.floor(lit / 3), () => { sfx.chime(Math.floor(lit / 3)); sfx.bell(); });
  const colors = ['#ff4d6d', '#ffd23f', '#4cc9f0', '#c77dff', '#fff'];
  lights.forEach(([x, y], i) => {
    const on = i < lit, tw = on ? 0.75 + Math.sin(t * 8 + i) * 0.25 : 1;
    ctx.fillStyle = on ? (s.rare ? 'hsl(' + ((t * 180 + i * 23) % 360) + ',100%,65%)' : colors[i % 5]) : '#2c3b34';
    ctx.shadowColor = on ? ctx.fillStyle : 'transparent'; ctx.shadowBlur = on ? 22 * tw : 0;
    ctx.beginPath(); ctx.arc(x, y, 9, 0, 7); ctx.fill();
  });
  ctx.shadowColor = tr >= 0 ? '#ffe27a' : 'transparent'; ctx.shadowBlur = tr >= 0 ? 60 : 0;
  ctx.fillStyle = tr >= 0 ? '#ffe27a' : '#6d6a50'; ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 16 : 38; ctx.lineTo(480 + Math.cos(a) * r, 62 + Math.sin(a) * r); }
  ctx.fill(); ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
  const hop = tr >= 0 ? Math.abs(Math.sin(tr * 7)) * 30 : Math.abs(Math.sin(t * 4)) * 8 * p;
  chara('mitama', 130, 520 - hop, 250, 0, 0, true);
  chara('leelee', 830, 520 - hop, 250, 0, 0, true);
  snow(t);
  if (tr < 0) text('あと ' + (lights.length - lit) + ' 個…', 180, 60, 36, '#fff', '#06301f');
  else { confetti(tr); winnerBanner(tr, s.name, '🎄 メリークリスマス！', 300); }
}}
];

/* ---------- 再生 ---------- */
// 読み込みや描画に失敗した場合は false を返す（呼び出し側で通常表示に切り替える）
async function play(options) {
  const target = SCENES.find(s => s.id === options.id) || SCENES[Math.floor(Math.random() * SCENES.length)];
  const ready = await Promise.race([preload(), new Promise(r => setTimeout(() => r(false), 6000))]);
  if (!ready || typeof CanvasRenderingContext2D.prototype.roundRect !== 'function') return false;

  const D = options.duration;
  scene = target;
  soundEnabled = options.sound;
  NAMES = options.names.includes(options.winners[0]) ? options.names : options.names.concat(options.winners[0]);
  current = { name: options.winners[0], winners: options.winners, rare: Math.random() < 0.2 };

  const container = options.container;
  const canvas = document.createElement('canvas');
  canvas.className = 'effect-canvas';
  canvas.width = W; canvas.height = H;
  container.appendChild(canvas);
  container.classList.add('active', 'with-effect');
  canvas.scrollIntoView({ behavior: 'smooth', block: 'center' });
  ctx = canvas.getContext('2d');

  return new Promise(resolve => {
    const startAt = performance.now();
    let done = false, frame = 0, timer = 0;
    const elapsed = () => Math.max(0, performance.now() - startAt) / 1000;
    function finish(ok) {
      if (done) return;
      done = true;
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      canvas.remove();
      container.classList.remove('active', 'with-effect');
      resolve(ok);
    }
    function loop() {
      const t = elapsed();
      const p = clamp(t / D, 0, 1), tr = t >= D ? t - D : -1;
      try {
        ctx.clearRect(0, 0, W, H);
        scene.draw(current, t, D, p, tr);
        if (tr >= 0 && scene.id !== 'santa') once(current, 'fin', 1, () => sfx.finale());
        if (current.rare && t < 1.6) text('★ レア演出 ★', W / 2, 515, 34, '#ffe27a', '#6a1b9a');
        if (options.rehearsal) text('【リハーサル】', 130, 28, 28, '#ffb74d', '#000');
        if (tr >= 1.5) text('クリックで閉じる', 820, 515, 30, '#fff', '#000');
      } catch (error) {
        console.error('演出の描画エラー:', error);
        finish(false);
        return;
      }
      frame = requestAnimationFrame(loop);
    }
    canvas.addEventListener('click',() => { if (elapsed() >= D + 1.5) finish(true); });
    // 画面が裏に回って描画が止まっても、時間が来たら必ず終了する
    timer = setTimeout(() => finish(true), (D + REVEAL_SECONDS) * 1000);
    frame = requestAnimationFrame(loop);
  });
}

window.LotteryEffects = {
  play,
  preload,
  // ブラウザの制限を避けるため、クリック直後に呼んで音を使えるようにする
  unlockAudio(enabled) { soundEnabled = enabled; audio(); }
};
})();
