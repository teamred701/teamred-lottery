/* 抽選の演出（見た目のみ。当選者は app.js の performLottery が決める） */
(function () {
'use strict';

const W = 960, H = 540;
const REVEAL_SECONDS = 4;
const RESULT_DELAY = 1.5;
const FONT = '"Hiragino Maru Gothic ProN","Hiragino Sans",sans-serif';
const FILES = ['yama_yoroi.png', 'mitama_yoroi.png', 'leelee_yoroi.png', 'towa_yoroi.png', 'makami_yoroi.png',
  'luna_yoroi.png', 'mitama.png', 'yama.png', 'leelee.png', 'yama_rainbow.png', 'mitama_rainbow.png',
  'bg_entrance.jpg', 'bg_redroyal.jpg', 'bg_bigscreen.jpg', 'logo.png', 'house_body.png', 'house_arm.png'];
const IMG = {};
let ctx = null, scene = null, current = null, NAMES = [], soundEnabled = true;
let loading = null, stop = null;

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

/* ---------- ハウス抽選箱（家型の抽選箱から1枚引く演出） ---------- */
const HOUSE = (function () {
  /* ---------- 音（すべてプログラムで合成。BGM・リバーブ付き） ---------- */
  let BUS = null;
  function hAudio() {
    const a = audio();
    if (!a) return null;
    if (!BUS || BUS.ctx !== a) {
      const input = a.createGain(), dry = a.createGain(), wet = a.createGain();
      const comp = a.createDynamicsCompressor(), master = a.createGain(), conv = a.createConvolver();
      const len = Math.floor(a.sampleRate * 1.7), ir = a.createBuffer(2, len, a.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
      }
      conv.buffer = ir; wet.gain.value = 0.2; dry.gain.value = 1; master.gain.value = 0.68;
      comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
      input.connect(dry); input.connect(conv); conv.connect(wet);
      dry.connect(comp); wet.connect(comp); comp.connect(master); master.connect(a.destination);
      BUS = { ctx: a, in: input };
    }
    return a;
  }
  // 音の高さ（半音）から周波数へ
  const mid = n => 440 * Math.pow(2, (n - 69) / 12);
  // 基本の音：立ち上がり(atk)と減衰(dur)、ローパス、ピッチの変化を指定できる
  function note(freq, dur, o) {
    const a = hAudio(); if (!a) return; o = o || {};
    const t = a.currentTime + (o.delay || 0), atk = o.atk || 0.004;
    const osc = a.createOscillator(), g = a.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (o.slide) osc.frequency.exponentialRampToValueAtTime(o.slide, t + (o.slideT || dur));
    if (o.detune) osc.detune.value = o.detune;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.vol || 0.2, t + atk);
    if (o.hold) g.gain.setValueAtTime(o.vol || 0.2, t + o.hold);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    let node = osc;
    if (o.lp) {
      const f = a.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = o.q || 0.8;
      f.frequency.setValueAtTime(o.lp, t);
      if (o.lpTo) f.frequency.exponentialRampToValueAtTime(o.lpTo, t + dur * 0.8);
      osc.connect(f); node = f;
    }
    node.connect(g).connect(BUS.in);
    osc.start(t); osc.stop(t + dur + 0.05);
  }
  function nz(dur, vol, type, freq, o) {
    const a = hAudio(); if (!a) return; o = o || {};
    const t = a.currentTime + (o.delay || 0), atk = o.atk || 0.002;
    const buf = a.createBuffer(1, Math.ceil(a.sampleRate * dur), a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
    s.buffer = buf; f.type = type; f.Q.value = o.q || 1;
    f.frequency.setValueAtTime(freq, t);
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f).connect(g).connect(BUS.in);
    s.start(t);
  }
  /* 楽器 */
  const inst = {
    marimba(n, v, d) { const f = mid(n); note(f, 0.34, { vol: 0.2 * v, delay: d, atk: 0.002 }); note(f * 4, 0.09, { vol: 0.07 * v, delay: d }); nz(0.02, 0.06 * v, 'bandpass', 2500, { delay: d }); },
    bass(n, v, d)    { note(mid(n), 0.3, { type: 'triangle', vol: 0.3 * v, delay: d, lp: 600, atk: 0.006 }); },
    kick(v, d)       { note(160, 0.22, { vol: 0.55 * v, slide: 42, delay: d }); nz(0.025, 0.2 * v, 'lowpass', 1800, { delay: d }); },
    snare(v, d)      { nz(0.16, 0.24 * v, 'bandpass', 2200, { delay: d, q: 0.7 }); note(200, 0.1, { type: 'triangle', vol: 0.16 * v, slide: 130, delay: d }); },
    shaker(v, d)     { nz(0.045, 0.07 * v, 'highpass', 7000, { delay: d, atk: 0.008 }); },
    timp(v, d)       { note(98, 0.7, { vol: 0.5 * v, slide: 80, delay: d }); nz(0.05, 0.12 * v, 'lowpass', 600, { delay: d }); },
    cymbal(v, d, len){ nz(len || 1.8, 0.2 * v, 'highpass', 6500, { delay: d, atk: 0.004 }); nz((len || 1.8) * 0.6, 0.08 * v, 'bandpass', 9000, { delay: d }); },
    brass(notes, dur, v, d) {
      notes.forEach(n => [-9, 0, 9].forEach(dt => note(mid(n), dur, { type: 'sawtooth', vol: 0.05 * v, delay: d, detune: dt, atk: 0.03, lp: 700, lpTo: 3800, q: 1.2 })));
    },
    bell(n, v, d)    { const f = mid(n); [[1, 1], [2.76, 0.4], [5.4, 0.2]].forEach(([m, g]) => note(f * m, 1.1 / m + 0.2, { vol: 0.09 * v * g, delay: d, atk: 0.002 })); }
  };
  /* 効果音（共通） */
  const sfx = {
    hop()    { note(220, 0.14, { vol: 0.2, slide: 520, type: 'sine' }); note(660, 0.08, { vol: 0.05, delay: 0.06 }); },
    rustle() { for (let i = 0; i < 4; i++) nz(0.05, 0.1, 'bandpass', 2500 + Math.random() * 2500, { delay: i * 0.035 + Math.random() * 0.02, q: 2 }); },
    whoosh() { nz(0.55, 0.2, 'bandpass', 400, { to: 3800, atk: 0.28, q: 1.2 }); note(260, 0.5, { vol: 0.06, slide: 900, atk: 0.25, type: 'triangle' }); },
    pop()    { note(600, 0.09, { vol: 0.25, slide: 1500 }); [84, 88, 91, 96].forEach((n, i) => inst.bell(n, 0.55, 0.05 + i * 0.06)); },
    flip()   { nz(0.14, 0.2, 'highpass', 4200, { to: 9000 }); note(500, 0.16, { vol: 0.1, slide: 1900, type: 'triangle' }); inst.bell(96, 0.4, 0.1); },
    burst()  { nz(0.5, 0.3, 'highpass', 1500, { atk: 0.002 }); inst.kick(0.9); }
  };
  /* サウンドのテーマ */
  const THEMES = {
    // ポップ：ゲーム番組風。マリンバのBGM、スネアのドラムロール、ブラスのファンファーレ
    pop: {
      stepLen: 0.2,
      bgm(i) {
        const mel = [72, 76, 79, 76, 81, 79, 76, 79, 74, 77, 81, 77, 83, 81, 77, 74];
        const bas = [48, 48, 53, 55];
        inst.marimba(mel[i % 16], 0.9, 0);
        if (i % 2 === 1) inst.shaker(1, 0);
        if (i % 4 === 0) { inst.bass(bas[Math.floor(i / 4) % 4], 1, 0); inst.kick(0.5, 0); }
        if (i % 8 === 4) inst.snare(0.35, 0);
      },
      roll(n, u) { inst.snare(0.25 + u * 0.75, 0); if (n % 8 === 0) inst.timp(0.5 + u * 0.5, 0); },
      finale() {
        inst.cymbal(1, 0.34, 2.2); inst.timp(1.2, 0); inst.timp(1.3, 0.34); inst.kick(1, 0.34);
        inst.brass([60, 64, 67, 72], 0.16, 1, 0); inst.brass([60, 64, 67, 72], 0.16, 1, 0.17);
        inst.brass([72, 76, 79, 84], 1.5, 1.2, 0.34); inst.bass(36, 1.4, 0.34);
        [84, 88, 91, 96, 100, 103, 108].forEach((n, i) => inst.bell(n, 0.8, 0.5 + i * 0.07));
      }
    }
  };
  
  /* ---------- 小さな道具 ---------- */
  const rnd = i => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, x) => a + (b - a) * x;
  const ease = x => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
  const easeIO = x => { x = clamp(x, 0, 1); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  const back = x => { x = clamp(x, 0, 1) - 1; return 1 + 2.7 * x * x * x + 1.7 * x * x; };
  const norm = a => { while (a > 180) a -= 360; while (a <= -180) a += 360; return a; };
  let S = null;   // 抽選ごとの状態（本体の current）
  function once(key, value, fn) { if (S[key] !== value) { S[key] = value; fn(); } }
  
  function text(str, x, y, size, fill, stroke, maxWidth) {
    const mw = maxWidth || W - 20;
    ctx.font = '900 ' + size + 'px ' + FONT;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (stroke) { ctx.lineWidth = size * 0.16; ctx.lineJoin = 'round'; ctx.strokeStyle = stroke; ctx.strokeText(str, x, y, mw); }
    ctx.fillStyle = fill; ctx.fillText(str, x, y, mw);
  }
  
  /* ---------- 配置 ---------- */
  const HX = 745, HB = 432;                   // 家の中心 x と、家の底の y（テーブルの上）
  const DOOR = { l: -108, w: 112, top: -148 };  // 家の中のドアの位置（家の座標）
  const DOOR_C = { x: HX + DOOR.l + DOOR.w / 2, y: HB - 62 };   // ドアの中心（画面の座標）
  const DOOR_BOTTOM = HB - 6;
  const SC = 0.534;                           // キャラの拡大率（高さ約470px）
  const PIV = { x: 115, y: -420 };            // 肩の位置（画像の中心下端が原点）
  const ARM_PIV = { x: 21, y: 33 };           // 腕の画像の中の肩の位置
  const HV = { x: 46, y: 165 };               // 肩から手のひらまでのベクトル（画像のpx）
  const ANG_H = Math.atan2(HV.y, HV.x) * 180 / Math.PI;
  const FEET = 528, HOME_X = 245, DIG_X = 506;
  
  function charMatrix(p) {
    return new DOMMatrix().translateSelf(p.x, p.y).rotateSelf(p.lean || 0)
      .scaleSelf(SC * (1 + (p.sq || 0)), SC * (1 - (p.sq || 0)));
  }
  function pivotWorld(M) { return M.transformPoint(new DOMPoint(PIV.x, PIV.y)); }
  function ikAngle(M, p, target) {
    const P = pivotWorld(M);
    return norm(Math.atan2(target.y - P.y, target.x - P.x) * 180 / Math.PI - (p.lean || 0) - ANG_H);
  }
  function handWorld(M, alpha) {
    return M.translate(PIV.x, PIV.y).rotate(alpha).transformPoint(new DOMPoint(HV.x, HV.y));
  }
  function drawChar(M, alpha, shoulderCap, flipArm) {
    ctx.save();
    ctx.transform(M.a, M.b, M.c, M.d, M.e, M.f);
    ctx.drawImage(IMG.house_body, -210, -880);
    if (shoulderCap) {
      // 腕を上げたときの肩のすき間を袖の色でふさぐ
      ctx.fillStyle = '#1f1f21';
      ctx.beginPath(); ctx.arc(PIV.x + 4, PIV.y, 27, 0, 7); ctx.fill();
    }
    ctx.translate(PIV.x, PIV.y);
    ctx.rotate(alpha * Math.PI / 180);
    if (flipArm) ctx.scale(-1, 1);   // 手の指が外向きに開くよう左右反転する
    ctx.drawImage(IMG.house_arm, -ARM_PIV.x, -ARM_PIV.y);
    ctx.restore();
  }
  
  /* ---------- 背景 ---------- */
  let BGC = null;
  function buildBackground() {
    BGC = document.createElement('canvas'); BGC.width = W; BGC.height = H;
    const g = BGC.getContext('2d');
    // 壁
    let gr = g.createLinearGradient(0, 0, 0, 470);
    gr.addColorStop(0, '#fff6e2'); gr.addColorStop(1, '#ffdca8');
    g.fillStyle = gr; g.fillRect(0, 0, W, 480);
    g.fillStyle = 'rgba(255,170,110,0.12)';
    for (let x = 0; x < W; x += 80) g.fillRect(x, 0, 40, 480);
    // 腰板
    g.fillStyle = '#e8b77a'; g.fillRect(0, 392, W, 90);
    g.fillStyle = 'rgba(120,60,20,0.25)';
    for (let x = 0; x < W; x += 120) g.fillRect(x, 392, 3, 90);
    g.fillStyle = '#b97a3e'; g.fillRect(0, 388, W, 8);
    // 床
    gr = g.createLinearGradient(0, 480, 0, H);
    gr.addColorStop(0, '#c88a50'); gr.addColorStop(1, '#8c5a2c');
    g.fillStyle = gr; g.fillRect(0, 480, W, H - 480);
    g.fillStyle = '#6e4220'; g.fillRect(0, 478, W, 6);
    g.strokeStyle = 'rgba(70,35,10,0.35)'; g.lineWidth = 2;
    for (let y = 500; y < H; y += 22) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    // ラグ
    g.fillStyle = 'rgba(175,30,40,0.88)'; g.beginPath(); g.ellipse(480, 520, 400, 30, 0, 0, 7); g.fill();
    g.strokeStyle = '#f2c14e'; g.lineWidth = 3; g.beginPath(); g.ellipse(480, 520, 386, 25, 0, 0, 7); g.stroke();
    // ガーランド
    const flags = ['#2a7de1', '#ff8a1f', '#fff', '#e0242c', '#ffd23f'];
    g.strokeStyle = '#7a4a2a'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(-10, 10); g.quadraticCurveTo(W / 2, 100, W + 10, 10); g.stroke();
    for (let i = 0; i < 19; i++) {
      const s = (i + 0.5) / 19, x = (1 - s) * (1 - s) * -10 + 2 * (1 - s) * s * (W / 2) + s * s * (W + 10);
      const y = (1 - s) * (1 - s) * 10 + 2 * (1 - s) * s * 100 + s * s * 10;
      g.fillStyle = flags[i % flags.length];
      g.beginPath(); g.moveTo(x - 17, y - 1); g.lineTo(x + 17, y - 1); g.lineTo(x, y + 36); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 1.5; g.stroke();
    }
    // テーブル
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.ellipse(735, 512, 210, 16, 0, 0, 7); g.fill();
    g.fillStyle = '#7a4220'; g.fillRect(580, 446, 310, 64);
    g.fillStyle = '#6a3618'; g.fillRect(588, 454, 140, 50); g.fillRect(742, 454, 140, 50);
    g.fillStyle = '#e8b04a'; g.beginPath(); g.arc(716, 480, 5, 0, 7); g.arc(754, 480, 5, 0, 7); g.fill();
    gr = g.createLinearGradient(0, 430, 0, 448);
    gr.addColorStop(0, '#d38a46'); gr.addColorStop(1, '#a35f2a');
    g.fillStyle = gr; g.beginPath(); g.roundRect(560, 430, 350, 18, 6); g.fill();
    g.strokeStyle = '#5a2d10'; g.lineWidth = 2; g.stroke();
  }
  function drawBackground() {
    if (!BGC) buildBackground();
    ctx.drawImage(BGC, 0, 0);
  }
  function drawVignette() {
    const g = ctx.createRadialGradient(560, 290, 160, 480, 280, 640);
    g.addColorStop(0, 'rgba(60,15,0,0)'); g.addColorStop(1, 'rgba(60,15,0,0.38)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  
  /* ---------- 家の形をした抽選箱 ---------- */
  const PAPER = ['#e0242c', '#ffd23f', '#2a7de1', '#fff', '#ff8a1f', '#80ed99'];
  function house(t, amp, squash) {
    ctx.save();
    ctx.translate(HX, HB);
    ctx.rotate(Math.sin(t * 38) * 0.018 * amp);
    ctx.scale(1 + squash, 1 - squash);
    ctx.lineJoin = 'round';
    // 煙突
    ctx.fillStyle = '#b5532c'; ctx.strokeStyle = '#4a2010'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.rect(62, -318, 38, 90); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#8f3d1c'; ctx.fillRect(56, -326, 50, 14); ctx.strokeRect(56, -326, 50, 14);
    // 壁
    ctx.fillStyle = '#fff0d2'; ctx.strokeStyle = '#4a2010'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.rect(-125, -190, 250, 190); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(190,130,70,0.18)';
    for (let x = -110; x < 120; x += 36) ctx.fillRect(x, -184, 18, 178);
    // 屋根
    ctx.fillStyle = '#d4222a';
    ctx.beginPath(); ctx.moveTo(-162, -184); ctx.lineTo(0, -332); ctx.lineTo(162, -184); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(80,5,10,0.45)'; ctx.lineWidth = 3;
    for (let r = 0; r < 4; r++) {
      const y = -206 - r * 30, half = 142 - r * 36;
      ctx.beginPath();
      for (let x = -half; x < half; x += 22) { ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 11, y + 14, x + 22, y); }
      ctx.stroke();
    }
    ctx.strokeStyle = '#4a2010'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(-162, -184); ctx.lineTo(0, -332); ctx.lineTo(162, -184); ctx.closePath(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(-168, -192, 336, 12, 5); ctx.fill(); ctx.stroke();
    // 看板
    ctx.fillStyle = '#7a4220'; ctx.beginPath(); ctx.roundRect(-96, -176, 220, 22, 5); ctx.fill();
    text('抽選ハウス', 14, -165, 17, '#ffe8a6', null, 200);
    // ドア（手を入れる穴）
    const dl = DOOR.l, dw = DOOR.w, r = dw / 2;
    ctx.save();
    ctx.beginPath(); ctx.moveTo(dl, 0); ctx.lineTo(dl, -92); ctx.arc(dl + r, -92, r, Math.PI, 0); ctx.lineTo(dl + dw, 0); ctx.closePath();
    const gd = ctx.createLinearGradient(0, -148, 0, 0); gd.addColorStop(0, '#2a0f06'); gd.addColorStop(1, '#0d0402');
    ctx.fillStyle = gd; ctx.fill();
    ctx.clip();
    for (let i = 0; i < 10; i++) {
      const x = dl + 14 + (i % 5) * 21 + (i > 4 ? 10 : 0);
      const bob = Math.sin(t * 17 + i * 2) * 4 * amp;
      ctx.save(); ctx.translate(x, -12 - (i > 4 ? 22 : 0) + bob);
      ctx.rotate((rnd(i + 5) - 0.5) * 0.9 + Math.sin(t * 15 + i) * 0.08 * amp);
      ctx.fillStyle = PAPER[i % PAPER.length]; ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(-16, -42, 32, 60, 3); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
    ctx.strokeStyle = '#4a2010'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(dl, 0); ctx.lineTo(dl, -92); ctx.arc(dl + r, -92, r, Math.PI, 0); ctx.lineTo(dl + dw, 0); ctx.stroke();
    // 丸窓
    ctx.fillStyle = '#ffe9a8'; ctx.strokeStyle = '#4a2010'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(66, -100, 36, 0, 7); ctx.fill(); ctx.stroke();
    ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(30, -100); ctx.lineTo(102, -100); ctx.moveTo(66, -136); ctx.lineTo(66, -64); ctx.stroke();
    ctx.restore();
  }
  
  /* ---------- カード ---------- */
  const CW = 120, CH = 80;
  // face: 'back' か 'front'。sx は横方向の縮み（めくる動き用）
  function card(x, y, rot, sc, face, name, sx, glow) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(rot); ctx.scale(sc * sx, sc);
    if (glow) { ctx.shadowColor = '#ffe27a'; ctx.shadowBlur = 26 * glow; }
    ctx.beginPath(); ctx.roundRect(-CW / 2, -CH / 2, CW, CH, 8);
    if (face === 'back') {
      const g = ctx.createLinearGradient(0, -CH / 2, 0, CH / 2); g.addColorStop(0, '#e8323a'); g.addColorStop(1, '#a8121a');
      ctx.fillStyle = g; ctx.fill(); ctx.shadowBlur = 0;
      ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 4; ctx.stroke();
      ctx.strokeStyle = 'rgba(255,230,160,0.6)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.roundRect(-CW / 2 + 7, -CH / 2 + 7, CW - 14, CH - 14, 5); ctx.stroke();
      ctx.fillStyle = '#f2c14e'; ctx.beginPath(); ctx.arc(0, 0, 21, 0, 7); ctx.fill();
      text('？', 0, 1, 28, '#a8121a', null, 30);
    } else {
      ctx.fillStyle = '#fffaf0'; ctx.fill(); ctx.shadowBlur = 0;
      ctx.strokeStyle = '#e8a317'; ctx.lineWidth = 4; ctx.stroke();
      ctx.strokeStyle = '#e0242c'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.roundRect(-CW / 2 + 7, -CH / 2 + 7, CW - 14, CH - 14, 5); ctx.stroke();
      text('🎉 当選 🎉', 0, -CH / 2 + 17, 10.5, '#c4121f', null, CW - 24);
      text(name, 0, 6, 27, '#1d0a05', null, CW - 22);
    }
    ctx.restore();
  }
  function star(x, y, r, a) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.beginPath();
    for (let i = 0; i < 8; i++) { const rr = i % 2 ? r * 0.35 : r; const an = i * Math.PI / 4; ctx.lineTo(Math.cos(an) * rr, Math.sin(an) * rr); }
    ctx.closePath(); ctx.fill(); ctx.restore();
  }
  function confetti(cx, cy, tr) {
    const colors = ['#ffd23f', '#ff4d6d', '#4cc9f0', '#80ed99', '#c77dff', '#fff', '#ff8a1f'];
    for (let i = 0; i < 170; i++) {
      const a = rnd(i) * Math.PI * 2, v = 120 + rnd(i + 200) * 520;
      const x = cx + Math.cos(a) * v * Math.min(tr, 1.2);
      const y = cy + Math.sin(a) * v * Math.min(tr, 1.2) * 0.7 + 190 * tr * tr;
      if (y > H + 20) continue;
      ctx.save(); ctx.translate(x, y); ctx.rotate(tr * 6 + i);
      ctx.fillStyle = colors[i % colors.length]; ctx.fillRect(-6, -3, 12, 6);
      ctx.restore();
    }
  }
  function rays(cx, cy, t, alpha) {
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * 0.35); ctx.globalAlpha = alpha;
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * Math.PI * 2;
      ctx.fillStyle = i % 2 ? 'rgba(255,226,122,0.55)' : 'rgba(255,255,255,0.0)';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 640, a, a + Math.PI / 14); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  
  /* ---------- 名前の紙吹雪（煙突から飛び出す） ---------- */
  function slips(t, until, names) {
    const gap = 0.13, life = 1.9, ox = HX + 80, oy = HB - 318;
    const last = Math.floor(Math.min(t, until) / gap), first = Math.max(0, Math.floor((t - life) / gap));
    for (let i = first; i <= last; i++) {
      const u = t - i * gap; if (u < 0 || u > life) continue;
      const vx = (rnd(i) - 0.5) * 360, vy = -(300 + rnd(i + 40) * 170);
      const x = ox + vx * u * 0.8, y = oy + vy * u + 0.5 * 560 * u * u;
      ctx.save(); ctx.globalAlpha = clamp((life - u) / 0.4, 0, 1);
      ctx.translate(x, y); ctx.rotate((rnd(i + 9) - 0.5) * 2 + u * (rnd(i + 3) - 0.5) * 8);
      ctx.fillStyle = '#fff'; ctx.strokeStyle = PAPER[i % PAPER.length]; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.roundRect(-36, -14, 72, 28, 4); ctx.fill(); ctx.stroke();
      text(names[(i * 7 + 3) % names.length], 0, 1, 16, '#2a1008', null, 64);
      ctx.restore();
    }
  }
  
  /* ---------- 1フレームの描画 ---------- */
  // t: 経過秒、D: 抽選の長さ、winners: 当選者、names: 参加者
  function frame(t, D, winners, names) {
    const N = winners.length;
    const L = 0.2 * D, TAIL = Math.max(1.8, 0.14 * D);
    const C = (D - L - TAIL) / N;            // 1枚を引くのにかける時間
    const reveal = t >= D, tr = reveal ? t - D : -1;
    // カードの置き場所：引いている間は右上に扇形、発表では大きく並べる
    const slotC = { x: 692, y: 205 };
    const fan = k => {
      if (N === 1) return { x: slotC.x, y: slotC.y, sc: 3.3, rot: 0 };
      const o = k - (N - 1) / 2;
      return { x: 790 + o * 54, y: 100 + Math.abs(o) * 7, sc: 1.0, rot: o * 0.2 };
    };
    const row = k => {
      if (N === 1) return { x: slotC.x, y: slotC.y, sc: 3.3, rot: 0 };
      const two = N > 3, r = two ? Math.floor(k / 3) : 0, cnt = two ? Math.min(3, N - 3 * r) : N, col = two ? k % 3 : k;
      return { x: 690 + (col - (cnt - 1) / 2) * (N === 2 ? 250 : 170), y: two ? 140 + r * 130 : 175, sc: N === 2 ? 2.0 : 1.35, rot: 0 };
    };
    const center = N === 1 ? slotC : { x: 690, y: two_rows(N) ? 200 : 175 };
    function two_rows(n) { return n > 3; }
    const slot = fan;
  
    // --- 場面ごとの状態 ---
    let phase = 'shuffle', k = 0, c = 0;
    if (t >= D - TAIL) phase = reveal ? 'reveal' : 'tail';
    else if (t >= L) { k = Math.min(N - 1, Math.floor((t - L) / C)); c = t - L - k * C; phase = 'dig'; }
    const dig = clamp(c / (0.50 * C), 0, 1);              // 手を入れてがさごそ
    const pull = clamp((c - 0.50 * C) / (0.28 * C), 0, 1); // 引き抜く
    const fly = clamp((c - 0.78 * C) / (0.22 * C), 0, 1);  // スロットへ飛ばす
    const inDigging = phase === 'dig' && c < 0.5 * C;
  
    // --- キャラの姿勢 ---
    const tF = L + (N - 1) * C + 0.78 * C;   // 最後の1枚を飛ばし始める時刻
    const retreat = t >= tF && (phase === 'tail' || (phase === 'dig' && k === N - 1));
    const p = { x: HOME_X, y: FEET, lean: 0, sq: 0 };
    let flipArm = false;
    let alpha = 3 + Math.sin(t * 3) * 2;                  // 腕の角度（下向きが0）
    let wp = 0, hopY = 0;
    if (t < L) {
      wp = clamp((t - 0.22 * L) / (0.78 * L), 0, 1);
      const ew = easeIO(wp);
      p.x = lerp(HOME_X, DIG_X, ew);
      p.lean = 8 * ew;
      hopY = wp > 0 && wp < 1 ? Math.abs(Math.sin(wp * Math.PI * 6)) * 15 : 0;
      p.sq = wp > 0 && wp < 1 ? Math.cos(wp * Math.PI * 12) * 0.012 : 0;
      alpha = Math.sin(wp * Math.PI * 6) * 9;
    } else if (retreat) {
      // 最後の1枚を飛ばしたら、人物はカードの置き場所から離れて元の位置へ戻る
      const wb = easeIO((t - tF) / (D - 0.25 * TAIL - tF));
      p.x = lerp(DIG_X, HOME_X, wb); p.lean = 8 * (1 - wb);
      hopY = wb > 0 && wb < 1 ? Math.abs(Math.sin(wb * Math.PI * 5)) * 13 : 0;
    } else if (phase === 'dig') {
      p.x = DIG_X; p.lean = 8;
    } else {
      p.x = HOME_X; p.lean = Math.sin(tr * 8) * 2.5;
      hopY = Math.abs(Math.sin(tr * 7)) * 30;
      p.sq = Math.cos(tr * 14) * 0.02;
    }
    p.y = FEET - hopY + (phase === 'shuffle' || phase === 'tail' || phase === 'reveal' ? Math.sin(t * 5) * 1.5 : 0);
    const M = charMatrix(p);
  
    // 腕：手を入れる／引く／ガッツポーズ
    const reachDoor = { x: DOOR_C.x + 4, y: DOOR_C.y + 6 };
    let armTarget = null, armBlend = 0, extra = 0;
    if (t < L) {
      armBlend = ease((wp - 0.72) / 0.28);
      armTarget = { x: reachDoor.x, y: reachDoor.y };
    } else if (phase === 'dig') {
      armBlend = 1;
      if (c < 0.5 * C) {
        const w = dig * 24 * (0.6 + 0.4 * k);
        armTarget = { x: reachDoor.x + Math.sin(w) * 20, y: reachDoor.y + Math.sin(w * 1.7) * 18 };
      } else {
        const q = ease(pull);
        armTarget = { x: reachDoor.x + 16 * q, y: reachDoor.y - 116 * q };
        if (fly > 0) {
          // 引いたあと、次のカードへ戻る（最後は腕を下ろす）
          const back = easeIO(fly);
          if (k < N - 1) armTarget = { x: lerp(reachDoor.x + 16, reachDoor.x, back), y: lerp(reachDoor.y - 116, reachDoor.y, back) };
          else armBlend = 1 - back;
        }
      }
    } else if (phase === 'tail') {
      armBlend = 0; alpha = 4 + Math.sin(t * 4) * 3 + (t > D - 0.9 ? Math.sin(t * 40) * 3 : 0);
    } else {
      // 右手を高く上げて喜ぶ（フラッシュの間に腕を反転し、上げる動きはなめらかにつなぐ）
      const ra = ease(tr / 0.35);
      alpha = lerp(4, -145, ra) + Math.sin(tr * 9) * 10 * ra;
      flipArm = tr > 0.08;
      armBlend = 0;
    }
    let handPos;
    if (armTarget) {
      const a = ikAngle(M, p, armTarget);
      alpha = lerp(alpha, a, armBlend);
    }
    handPos = handWorld(M, alpha);
  
    // --- 描画 ---
    drawBackground();
    // 家（箱）をふる
    const shakeAmp = phase === 'shuffle' ? 1 : inDigging ? 0.65 : phase === 'tail' ? 0.25 : 0;
    const hs = shakeAmp ? Math.abs(Math.sin(t * 19)) * 0.014 * shakeAmp : 0;
    house(t, shakeAmp, hs);
    // 名前の紙
    slips(t, D - TAIL - 0.3, names);
    if (phase === 'reveal') rays(center.x, center.y, t, ease(tr / 0.8) * 0.9);
  
    // ドアから出てくるカード（k枚目）。クリップして「中から出る」感じにする
    const cardPulling = phase === 'dig' && c >= 0.5 * C;
    const cardsInSlots = [];
    for (let i = 0; i < N; i++) {
      if (phase === 'dig' && i > k) continue;
      if (phase === 'shuffle') continue;
      if (phase === 'dig' && i === k && !(c >= 0.5 * C)) continue;
      cardsInSlots.push(i);
    }
  
    // キャラ
    drawChar(M, alpha, alpha < -20, flipArm);
  
    // 手に持ったカード
    if (cardPulling && fly < 1) {
      const q = ease(pull);
      const topOff = lerp(62, 8, ease(pull * 2.6));
      const held = { x: handPos.x + 4, y: handPos.y + topOff + CH / 2 - 6 };
      const slotK = slot(k);
      let cx = held.x, cy = held.y, sc = 1 + 0.25 * q, rot = 0.08 * q;
      if (fly > 0) {
        const f = easeIO(fly);
        const ctrl = { x: (held.x + slotK.x) / 2, y: Math.min(held.y, slotK.y) - 150 };
        const bx = (1 - f) * (1 - f) * held.x + 2 * (1 - f) * f * ctrl.x + f * f * slotK.x;
        const by = (1 - f) * (1 - f) * held.y + 2 * (1 - f) * f * ctrl.y + f * f * slotK.y;
        cx = bx; cy = by; sc = lerp(sc, slotK.sc, f); rot = lerp(rot, 0, f) + Math.sin(f * Math.PI * 2) * 0.25;
        // 軌跡のキラキラ
        ctx.fillStyle = '#ffe27a';
        for (let s = 0; s < 8; s++) {
          const ff = clamp(f - s * 0.035, 0, 1);
          const sx = (1 - ff) * (1 - ff) * held.x + 2 * (1 - ff) * ff * ctrl.x + ff * ff * slotK.x;
          const sy = (1 - ff) * (1 - ff) * held.y + 2 * (1 - ff) * ff * ctrl.y + ff * ff * slotK.y;
          ctx.globalAlpha = (1 - s / 8) * 0.9 * (f > 0 && f < 1 ? 1 : 0); star(sx, sy + 6, 9 - s, t * 5 + s);
        }
        ctx.globalAlpha = 1;
      } else {
        // ドアの下の端でクリップ（中から出てくる）
        ctx.save();
        if (q < 0.8) { ctx.beginPath(); ctx.rect(0, 0, W, DOOR_BOTTOM); ctx.clip(); }
        card(cx, cy, rot, sc, 'back', '', 1, 0);
        ctx.restore();
        cx = null;
      }
      if (cx !== null) card(cx, cy, rot, sc, 'back', '', 1, 0);
    }
    // 手（カードの前）：もう一度、腕だけ前面へ描き直すため、カードを持つ間は腕を重ねる
    if (cardPulling && fly < 1) {
      ctx.save();
      ctx.transform(M.a, M.b, M.c, M.d, M.e, M.f);
      ctx.translate(PIV.x, PIV.y); ctx.rotate(alpha * Math.PI / 180);
      ctx.drawImage(IMG.house_arm, -ARM_PIV.x, -ARM_PIV.y);
      ctx.restore();
    }
  
    // スロットにあるカード
    for (const i of cardsInSlots) {
      if (phase === 'dig' && i === k && fly < 1) continue;
      let s = fan(i);
      if (phase === 'reveal') {
        const e = ease(tr / 0.5), r = row(i);
        s = { x: lerp(s.x, r.x, e), y: lerp(s.y, r.y, e), sc: lerp(s.sc, r.sc, e), rot: lerp(s.rot, r.rot, e) };
      }
      let sx = 1, face = 'back', rot = s.rot, y = s.y, glow = 0.4, sc = s.sc;
      if (phase === 'tail') {
        const u = clamp((t - (D - TAIL)) / TAIL, 0, 1);
        rot = s.rot + Math.sin(t * 28 + i) * 0.02 * (0.3 + u * 2.2); y += Math.sin(t * 24 + i) * 3 * u;
        glow = 0.4 + u * 0.8 + Math.sin(t * 20) * 0.2; sc = s.sc * (1 + u * 0.05);
      } else if (phase === 'reveal') {
        const fs = 0.5 + i * 0.4, u = clamp((tr - fs) / 0.6, 0, 1);
        const ang = u * Math.PI;
        sx = Math.max(0.02, Math.abs(Math.cos(ang))); face = ang >= Math.PI / 2 ? 'front' : 'back';
        y -= Math.sin(ang) * 40; glow = 0.8; rot = s.rot;
        if (u >= 1) { sc = s.sc * (1 + Math.max(0, 0.08 - (tr - fs - 0.6) * 0.12) * Math.sin((tr - fs) * 22)); }
      } else {
        y += Math.sin(t * 3 + i) * 3;
      }
      card(s.x, y, rot, sc, face, winners[i], sx, glow);
    }
  
    // --- 音のきっかけ ---
    const TH = THEMES.pop;
    if (t < D - TAIL) once('bgm', Math.floor(t / TH.stepLen), () => TH.bgm(Math.floor(t / TH.stepLen)));
    if (t < L) {
      once('hop', Math.floor(wp * 6 + 0.001), () => { if (wp > 0.02 && wp < 0.999) sfx.hop(); });
    } else if (phase === 'dig') {
      if (c < 0.5 * C) once('rus', Math.floor(c / 0.22), () => sfx.rustle());
      once('pulls', k * 3 + (c >= 0.5 * C ? 1 : 0) + (c >= 0.78 * C ? 1 : 0), () => { if (c >= 0.78 * C) sfx.pop(); else if (c >= 0.5 * C) sfx.whoosh(); });
    } else if (phase === 'tail') {
      const u = (t - (D - TAIL)) / TAIL;
      const n = Math.floor(u * u * TAIL * 16 + u * TAIL * 6);
      once('roll', n, () => TH.roll(n, u));
    } else if (phase === 'reveal') {
      once('hfin', 1, () => TH.finale());
      for (let i = 0; i < N; i++) once('flip' + i, tr >= 0.5 + i * 0.4 ? 1 : 0, () => { if (tr >= 0.5 + i * 0.4) sfx.flip(); });
      once('burst', tr >= 0.45 ? 1 : 0, () => { if (tr >= 0.45) sfx.burst(); });
    }
  
    // --- 場面の演出（文字・光） ---
    if (phase === 'shuffle') {
      text('ガラガラ…', 640, 68, 40, '#fff', '#b3141c', 300);
    } else if (inDigging) {
      const wob = Math.sin(t * 16) * 0.06;
      ctx.save(); ctx.translate(205, 150); ctx.rotate(wob);
      text('どれにしようかな…', 0, 0, 34, '#fff', '#b3141c', 360);
      if (N > 1) text((k + 1) + ' / ' + N + ' 枚目', 0, 46, 28, '#ffe27a', '#b3141c', 300);
      ctx.restore();
    } else if (phase === 'dig' && pull > 0 && fly < 0.5) {
      text('これだ！', 205, 150 - Math.sin(pull * Math.PI) * 14, 56, '#ffe27a', '#b3141c', 330);
    } else if (phase === 'tail') {
      const u = clamp((t - (D - TAIL)) / TAIL, 0, 1);
      text('ドキドキ…', 400, 70 + Math.sin(t * 30) * 2 * u, 46 + u * 10, '#fff', '#b3141c', 300);
    } else if (phase === 'reveal') {
      const lastFlip = 0.5 + (N - 1) * 0.4 + 0.6;
      if (tr > 0.45) confetti(center.x, center.y, tr - 0.45);
      const bs = back((tr - lastFlip + 0.2) * 2.2);
      if (tr > lastFlip - 0.2) {
        ctx.save(); ctx.translate(692, N === 1 ? 392 : N > 3 ? 352 : 330); ctx.scale(bs, bs);
        text('🎉 おめでとう！ 🎉', 0, 0, 44, '#ffe27a', '#b3141c', 480);
        ctx.restore();
      }
      // フラッシュ
      if (tr < 0.9) { ctx.fillStyle = 'rgba(255,255,255,' + (Math.max(0, 0.9 - tr * 1.8) * 0.85) + ')'; ctx.fillRect(0, 0, W, H); }
    }
    drawVignette();
  }
  
  
  // 当選者が6名以上のときは1枚だけ引いて「N名 決定！」と表示する
  const cards = winners => (winners.length > 5 ? [winners.length + '名 決定！'] : winners);
  return {
    draw(s, t, D) { S = s; frame(t, D, cards(s.winners), NAMES); },
    // 1枚ごとに約2.2秒かけられる長さ（短い抽選時間のときは自動で延ばす）
    minDuration(n) { return Math.ceil((1.8 + 2.2 * cards(new Array(n)).length) / 0.8 * 10) / 10; }
  };
})();

SCENES.push({ id: 'house', label: '⑧ ハウス抽選箱', ownFinale: true,
  minDuration: n => HOUSE.minDuration(n),
  draw(s, t, D) { HOUSE.draw(s, t, D); } });

/* ---------- 再生 ---------- */
// 読み込みや描画に失敗した場合は false を返す（呼び出し側で通常表示に切り替える）
async function play(options) {
  const target = SCENES.find(s => s.id === options.id) || SCENES[Math.floor(Math.random() * SCENES.length)];
  const ready = await Promise.race([preload(), new Promise(r => setTimeout(() => r(false), 6000))]);
  if (!ready || typeof CanvasRenderingContext2D.prototype.roundRect !== 'function') return false;

  clear();
  // 演出によっては、当選者が多いと最低限必要な長さがある
  const D = Math.max(options.duration, target.minDuration ? target.minDuration(options.winners.length) : 0);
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
  canvas.scrollIntoView({ behavior: 'smooth', block: 'start' });
  ctx = canvas.getContext('2d');

  return new Promise(resolve => {
    const startAt = performance.now();
    let frame = 0;
    // 当選者一覧を下に出すタイミング。画面が裏に回って描画が止まっても必ず進む
    const timer = setTimeout(() => resolve(true), (D + RESULT_DELAY) * 1000);
    stop = () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      canvas.remove();
      container.classList.remove('active', 'with-effect');
      resolve(true);
    };
    function loop() {
      // 発表後は最後の場面で止め、次の抽選まで表示したままにする
      const t = Math.min(Math.max(0, performance.now() - startAt) / 1000, D + REVEAL_SECONDS);
      const p = clamp(t / D, 0, 1), tr = t >= D ? t - D : -1;
      try {
        ctx.clearRect(0, 0, W, H);
        scene.draw(current, t, D, p, tr);
        if (tr >= 0 && scene.id !== 'santa' && !scene.ownFinale) once(current, 'fin', 1, () => sfx.finale());
        if (current.rare && t < 1.6) text('★ レア演出 ★', W / 2, 515, 34, '#ffe27a', '#6a1b9a');
        if (options.rehearsal) text('【リハーサル】', 130, 28, 28, '#ffb74d', '#000');
      } catch (error) {
        console.error('演出の描画エラー:', error);
        resolve(false);
        clear();
        return;
      }
      if (t < D + REVEAL_SECONDS) frame = requestAnimationFrame(loop);
    }
    frame = requestAnimationFrame(loop);
  });
}

// 表示中の演出を消す
function clear() {
  if (stop) stop();
  stop = null;
}

window.LotteryEffects = {
  play,
  preload,
  clear,
  // ブラウザの制限を避けるため、クリック直後に呼んで音を使えるようにする
  unlockAudio(enabled) { soundEnabled = enabled; audio(); }
};
})();
