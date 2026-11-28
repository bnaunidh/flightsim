/**
 * The cartoon effects (puffs, stars, comic words) every multiplayer feature
 * shares — on their own, out of ./shared.js, so features/sky.js can puff a
 * collision without pulling the whole multiplayer client into the first load.
 * ./shared.js re-exports all of it and still carries the extension that
 * builds and steps them ('mpplay-fx').
 */
import * as THREE from '../../vendor/three.module.js';
import { COMIC } from '../../render/comic.js';

/* ---- cartoon effects ------------------------------------------------------------ */

function canvasTex(w, h, paint) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (g && typeof g.fillRect === 'function') paint(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const WORDS = ['POW!', 'BONK!', 'POOF!', 'SPLAT!', 'ZAP!', 'GO!'];
/** What a "poof" is with Comic effects off: a small puff of ordinary grey smoke. */
export const SMOKE_PUFF = '#8d9299';
const WORD_COLOURS = { 'POW!': '#ffd23f', 'BONK!': '#ffb3d9', 'POOF!': '#ffffff', 'SPLAT!': '#9dff7a', 'ZAP!': '#8ee6ff', 'GO!': '#7dff9a' };

/**
 * Pooled sprites: soft puffs, stars and comic words, all made once per world
 * and reused. At most 48 puffs, 24 stars and 6 words at a time; asking for
 * more recycles the oldest.
 */
export class Toon {
  constructor() {
    this.group = null;
    this.puffs = [];
    this.stars = [];
    this.words = [];
    this.pellets = null;
    this.pel = [];
    this.bubbles = [];
    this._i = { puff: 0, star: 0, word: 0 };
    this._tmp = new THREE.Vector3();
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._s = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
    this._col = new THREE.Color();
  }

  build(group) {
    this.group = group;
    const puffTex = canvasTex(64, 64, (g, w) => {
      const r = g.createRadialGradient(w / 2, w / 2, 2, w / 2, w / 2, w / 2);
      r.addColorStop(0, 'rgba(255,255,255,1)');
      r.addColorStop(0.55, 'rgba(255,255,255,0.85)');
      r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r;
      g.fillRect(0, 0, w, w);
    });
    const starTex = canvasTex(64, 64, (g, w) => {
      g.translate(w / 2, w / 2);
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const rr = i % 2 ? 11 : 28;
        g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      g.closePath();
      g.fillStyle = '#fff6b0';
      g.strokeStyle = '#6b4b00';
      g.lineWidth = 3;
      g.fill();
      g.stroke();
    });
    this.puffs = [];
    for (let i = 0; i < 48; i++) {
      const m = new THREE.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false, opacity: 0 });
      const s = new THREE.Sprite(m);
      s.visible = false;
      s.renderOrder = 5;
      group.add(s);
      this.puffs.push({ s, t: 0, life: 1, v: new THREE.Vector3(), size: 4, grow: 2 });
    }
    this.stars = [];
    for (let i = 0; i < 24; i++) {
      const m = new THREE.SpriteMaterial({ map: starTex, transparent: true, depthWrite: false, opacity: 0 });
      const s = new THREE.Sprite(m);
      s.visible = false;
      s.renderOrder = 6;
      group.add(s);
      this.stars.push({ s, t: 0, life: 1, v: new THREE.Vector3(), size: 3 });
    }
    this.wordTex = {};
    for (const w of WORDS) {
      this.wordTex[w] = canvasTex(256, 128, (g) => {
        g.font = '400 78px "Archivo Black", Arial, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.lineJoin = 'round';
        g.lineWidth = 14;
        g.strokeStyle = '#1b1030';
        g.strokeText(w, 128, 66);
        g.fillStyle = WORD_COLOURS[w] || '#ffffff';
        g.fillText(w, 128, 66);
      });
    }
    this.words = [];
    for (let i = 0; i < 6; i++) {
      const m = new THREE.SpriteMaterial({ map: this.wordTex['POW!'], transparent: true, depthWrite: false, depthTest: false, opacity: 0 });
      const s = new THREE.Sprite(m);
      s.visible = false;
      s.renderOrder = 7;
      group.add(s);
      this.words.push({ s, t: 0, life: 1, base: 10 });
    }
    // Pellets: glowing streaks, one instanced draw call for everybody's.
    // Big enough to see from behind at a few hundred metres: 9 m long, over a metre across, and
    // solid in the shooter's colour — added light (the first try) all but vanished against a bright sky.
    const geo = new THREE.CylinderGeometry(0.6, 0.6, 9, 6, 1, false);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.pellets = new THREE.InstancedMesh(geo, mat, 192);
    this.pellets.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.pellets.count = 0;
    this.pellets.frustumCulled = false;
    this.pellets.name = 'pvp-pellets';
    const colours = new Float32Array(192 * 3);
    this.pellets.instanceColor = new THREE.InstancedBufferAttribute(colours, 3);
    group.add(this.pellets);
    this.pel = [];
    // Shield bubbles: a see-through ball round whoever has one.
    this.bubbleGeo = new THREE.SphereGeometry(1, 20, 14);
    this.bubbles = [];
  }

  get ready() {
    return !!(this.group && this.group.parent);
  }

  puff(pos, colour = '#ffffff', { n = 8, size = 5, spread = 6, life = 1.1, up = 2 } = {}) {
    if (!this.ready) return;
    for (let k = 0; k < n; k++) {
      const p = this.puffs[this._i.puff++ % this.puffs.length];
      p.s.position.set(pos.x + (Math.random() - 0.5) * spread * 0.4, pos.y + (Math.random() - 0.5) * spread * 0.4, pos.z + (Math.random() - 0.5) * spread * 0.4);
      p.v.set((Math.random() - 0.5) * spread, (Math.random() - 0.2) * spread * 0.6 + up, (Math.random() - 0.5) * spread);
      p.t = 0;
      p.life = life * (0.75 + Math.random() * 0.5);
      p.size = size * (0.7 + Math.random() * 0.6);
      p.grow = size * 1.4;
      p.s.material.color.set(colour);
      p.s.visible = true;
    }
  }

  /**
   * The cartoon cloud that goes with a tag, a bump or a collision: white and
   * fat with Comic effects on; with them off, half as many puffs of plain
   * grey smoke, because there is no cartoon to be drawn.
   */
  poof(pos, opts = {}) {
    if (COMIC.on) return this.puff(pos, '#ffffff', opts);
    return this.puff(pos, SMOKE_PUFF, { ...opts, n: Math.max(2, Math.ceil((opts.n ?? 8) / 2)) });
  }

  /** Comic stars, flying out of a place. Never drawn with Comic effects off. */
  starBurst(pos, n = 6, speed = 9) {
    if (!COMIC.on || !this.ready) return;
    for (let k = 0; k < n; k++) {
      const p = this.stars[this._i.star++ % this.stars.length];
      const a = (k / n) * Math.PI * 2 + Math.random() * 0.5;
      p.s.position.set(pos.x, pos.y, pos.z);
      p.v.set(Math.cos(a) * speed, 3 + Math.random() * 5, Math.sin(a) * speed);
      p.t = 0;
      p.life = 1.2 + Math.random() * 0.5;
      p.size = 2.2 + Math.random() * 1.6;
      p.s.visible = true;
    }
  }

  /**
   * A comic word over a place, kept about the same size on screen whatever the
   * distance. Never drawn with Comic effects off: plain text goes on the HUD
   * instead (bigCard, the feed).
   */
  word(text, pos, camera, big = 1) {
    if (!COMIC.on || !this.ready || !this.wordTex[text]) return;
    const w = this.words[this._i.word++ % this.words.length];
    w.s.material.map = this.wordTex[text];
    w.s.material.needsUpdate = true;
    w.s.position.set(pos.x, pos.y + 6, pos.z);
    const d = camera ? camera.position.distanceTo(w.s.position) : 60;
    w.base = Math.max(8, d * 0.11) * big;
    w.t = 0;
    w.life = 1.1;
    w.s.visible = true;
  }

  /** A pellet: from, velocity (m/s), colour, life (s), and whether it is this player's own (only those are hit-tested). */
  pellet(from, vel, colour, life, mine, owner) {
    if (!this.ready) return null;
    if (this.pel.length >= 190) this.pel.shift();
    const p = { pos: new THREE.Vector3().copy(from), prev: new THREE.Vector3().copy(from), vel: new THREE.Vector3().copy(vel), col: new THREE.Color(colour), t: 0, life, mine, owner, dead: false };
    this.pel.push(p);
    return p;
  }

  /** A shield bubble's place each frame: id → { pos, r } or nothing. */
  bubblesAt(list) {
    if (!this.ready) return;
    while (this.bubbles.length < list.length) {
      const m = new THREE.Mesh(this.bubbleGeo, new THREE.MeshBasicMaterial({ color: 0x8ee6ff, transparent: true, opacity: 0.16, depthWrite: false, toneMapped: false }));
      m.renderOrder = 4;
      this.group.add(m);
      this.bubbles.push(m);
    }
    const pulse = 0.12 + 0.06 * Math.sin((typeof performance !== 'undefined' ? performance.now() : 0) / 140);
    for (let i = 0; i < this.bubbles.length; i++) {
      const b = this.bubbles[i];
      const it = list[i];
      if (!it) {
        b.visible = false;
        continue;
      }
      b.visible = true;
      b.position.set(it.pos.x, it.pos.y, it.pos.z);
      b.scale.setScalar(it.r);
      b.material.opacity = pulse;
    }
  }

  update(dt, camera) {
    if (!this.ready) return;
    for (const p of this.puffs) {
      if (!p.s.visible) continue;
      p.t += dt;
      const k = p.t / p.life;
      if (k >= 1) {
        p.s.visible = false;
        continue;
      }
      p.s.position.addScaledVector(p.v, dt);
      p.v.multiplyScalar(1 - Math.min(1, dt * 2.2));
      p.s.scale.setScalar(p.size + p.grow * k);
      p.s.material.opacity = 0.9 * (1 - k * k);
    }
    for (const p of this.stars) {
      if (!p.s.visible) continue;
      p.t += dt;
      const k = p.t / p.life;
      if (k >= 1) {
        p.s.visible = false;
        continue;
      }
      p.s.position.addScaledVector(p.v, dt);
      p.v.y -= 9 * dt;
      p.s.scale.setScalar(p.size);
      p.s.material.rotation += dt * 6;
      p.s.material.opacity = k < 0.7 ? 1 : (1 - k) / 0.3;
    }
    for (const w of this.words) {
      if (!w.s.visible) continue;
      w.t += dt;
      const k = w.t / w.life;
      if (k >= 1) {
        w.s.visible = false;
        continue;
      }
      // Pops in big, settles, floats up and fades.
      const pop = k < 0.15 ? 0.6 + (k / 0.15) * 0.6 : 1.2 - Math.min(0.2, (k - 0.15) * 0.6);
      w.s.scale.set(w.base * 2 * pop, w.base * pop, 1);
      w.s.position.y += dt * w.base * 0.4;
      w.s.material.opacity = k < 0.7 ? 1 : (1 - k) / 0.3;
    }
    // Pellets.
    const im = this.pellets;
    let n = 0;
    const out = [];
    for (const p of this.pel) {
      if (p.dead) continue;
      p.t += dt;
      if (p.t >= p.life) {
        p.dead = true;
        continue;
      }
      p.prev.copy(p.pos);
      p.pos.addScaledVector(p.vel, dt);
      if (n < 192) {
        this._q.setFromUnitVectors(this._s.set(0, 0, 1), this._tmp.copy(p.vel).normalize());
        this._m.compose(p.pos, this._q, this._s.set(1, 1, 1));
        im.setMatrixAt(n, this._m);
        im.setColorAt(n, p.col);
        n++;
      }
      out.push(p);
    }
    this.pel = out;
    im.count = n;
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  }

  clear() {
    for (const p of this.puffs) p.s.visible = false;
    for (const p of this.stars) p.s.visible = false;
    for (const w of this.words) w.s.visible = false;
    for (const b of this.bubbles) b.visible = false;
    this.pel = [];
    if (this.pellets) this.pellets.count = 0;
  }
}

/** One set of effects for all four features. */
export const toon = new Toon();
