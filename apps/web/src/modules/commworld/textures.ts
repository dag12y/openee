import * as THREE from 'three';

/**
 * 100% Procedural CanvasTextures for CommWorld — zero external file requests / zero 404s.
 * Color/albedo textures explicitly use SRGBColorSpace; bump/roughness maps stay linear (NoColorSpace).
 */

export type RackTextureKey =
  | 'msg-generator'
  | 'carrier-generator'
  | 'modulator'
  | 'amplifier'
  | 'transmitter';

export interface ProceduralTextureSet {
  grassMap: THREE.CanvasTexture;
  grassBump: THREE.CanvasTexture;
  asphaltMap: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  roofTileMap: THREE.CanvasTexture;
  roofTileBump: THREE.CanvasTexture;
  acousticFoamMap: THREE.CanvasTexture;
  woodDeckMap: THREE.CanvasTexture;
  woodDeckBump: THREE.CanvasTexture;
  sidewalkMap: THREE.CanvasTexture;
  sidewalkBump: THREE.CanvasTexture;
  onAirMap: THREE.CanvasTexture;
  barrierMap: THREE.CanvasTexture;
  awningBakeryMap: THREE.CanvasTexture;
  awningBookMap: THREE.CanvasTexture;
  clockFaceMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  cloudMap: THREE.CanvasTexture;
  rackFaceMaps: Record<RackTextureKey, THREE.CanvasTexture>;
  studioMonitorMap: THREE.CanvasTexture;
  studioMonitorCanvas: HTMLCanvasElement;
  studioMonitorCtx: CanvasRenderingContext2D;
  dispose: () => void;
}

function configureTex(
  tex: THREE.CanvasTexture,
  repeatX: number,
  repeatY: number,
  maxAniso: number,
  isColor = true
): THREE.CanvasTexture {
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

function clampTex(tex: THREE.CanvasTexture, maxAniso: number, isColor = true): THREE.CanvasTexture {
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

function makeRackFaceplate(
  code: string,
  subtitle: string,
  accent: string,
  maxAniso: number
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#181c24';
  ctx.fillRect(0, 0, 256, 128);

  // Subtle brushed metal horizontal sheen
  for (let y = 0; y < 128; y += 2) {
    const a = 0.02 + ((y * 19) % 5) * 0.008;
    ctx.fillStyle = `rgba(255,255,255,${a})`;
    ctx.fillRect(0, y, 256, 1);
  }

  // Accent header strip
  ctx.fillStyle = accent;
  ctx.fillRect(8, 8, 240, 32);

  // Outer bezel line
  ctx.strokeStyle = 'rgba(148,163,184,0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, 248, 120);

  // Rack screw heads
  ctx.fillStyle = '#64748b';
  for (const [sx, sy] of [[14, 114], [242, 114]] as const) {
    ctx.beginPath();
    ctx.arc(sx, sy, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Header text
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 20px monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText(code, 18, 25);
  ctx.font = '600 10px sans-serif';
  ctx.fillStyle = 'rgba(248,250,252,0.88)';
  ctx.textAlign = 'right';
  ctx.fillText(subtitle, 238, 25);
  ctx.textAlign = 'left';

  // Analog meter scale bar
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(18, 52, 146, 38);
  ctx.strokeStyle = '#334155';
  ctx.strokeRect(18, 52, 146, 38);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.5;
  for (let i = 0; i <= 10; i++) {
    const x = 28 + i * 12.6;
    ctx.beginPath();
    ctx.moveTo(x, 78);
    ctx.lineTo(x, i % 2 === 0 ? 64 : 70);
    ctx.stroke();
  }
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(88, 86);
  ctx.lineTo(118, 59);
  ctx.stroke();

  // Status LED bank
  const leds = ['#22c55e', '#22c55e', '#eab308', '#ef4444'];
  leds.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(182 + i * 17, 66, 5, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.fillStyle = '#94a3b8';
  ctx.font = '9px monospace';
  ctx.fillText('PWR  SIG  LIM  TX', 174, 86);

  // Ventilation louvers
  ctx.fillStyle = '#0b0e14';
  for (let x = 28; x < 228; x += 10) {
    ctx.fillRect(x, 104, 6, 12);
  }

  return clampTex(new THREE.CanvasTexture(c), maxAniso, true);
}

function makeStripeAwning(primary: string, cream: string, maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  for (let x = 0; x < 128; x += 16) {
    ctx.fillStyle = (x / 16) % 2 === 0 ? primary : cream;
    ctx.fillRect(x, 0, 16, 64);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.fillRect(0, 56, 128, 8);
  return configureTex(new THREE.CanvasTexture(c), 2, 1, maxAniso, true);
}

export function createProceduralTextures(maxAniso = 4): ProceduralTextureSet {
  // 1. Grass / meadow color + organic bump map
  const grassCanvas = document.createElement('canvas');
  grassCanvas.width = 256;
  grassCanvas.height = 256;
  const gCtx = grassCanvas.getContext('2d')!;
  const grassBumpCanvas = document.createElement('canvas');
  grassBumpCanvas.width = 256;
  grassBumpCanvas.height = 256;
  const gbCtx = grassBumpCanvas.getContext('2d')!;
  gCtx.fillStyle = '#739e5a';
  gCtx.fillRect(0, 0, 256, 256);
  gbCtx.fillStyle = '#787878';
  gbCtx.fillRect(0, 0, 256, 256);
  // Subtle broad tonal patches to reduce visible grid tiling from aerial view
  let s = 1337;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 42; i++) {
    const px = rnd() * 256;
    const py = rnd() * 256;
    const rad = 18 + rnd() * 32;
    const grd = gCtx.createRadialGradient(px, py, 2, px, py, rad);
    const bright = rnd() > 0.5;
    grd.addColorStop(0, bright ? 'rgba(148,186,104,0.18)' : 'rgba(78,112,62,0.16)');
    grd.addColorStop(1, 'rgba(115,158,90,0)');
    gCtx.fillStyle = grd;
    gCtx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }
  for (let i = 0; i < 4200; i++) {
    const x = Math.floor(rnd() * 256);
    const y = Math.floor(rnd() * 256);
    const shade = (i % 7) * 4 - 12;
    gCtx.fillStyle = `rgb(${112 + shade}, ${156 + shade}, ${88 + Math.floor(shade * 0.6)})`;
    gCtx.fillRect(x, y, 2, 3 + (i % 4));
    const bv = 100 + ((i % 9) * 14);
    gbCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    gbCtx.fillRect(x, y, 2, 3);
  }
  const grassMap = configureTex(new THREE.CanvasTexture(grassCanvas), 14, 14, maxAniso, true);
  const grassBump = configureTex(new THREE.CanvasTexture(grassBumpCanvas), 14, 14, maxAniso, false);

  // 2. Asphalt road texture + aggregate bump
  const asphaltCanvas = document.createElement('canvas');
  asphaltCanvas.width = 256;
  asphaltCanvas.height = 256;
  const aCtx = asphaltCanvas.getContext('2d')!;
  const aBumpCanvas = document.createElement('canvas');
  aBumpCanvas.width = 256;
  aBumpCanvas.height = 256;
  const abCtx = aBumpCanvas.getContext('2d')!;
  aCtx.fillStyle = '#363b42';
  aCtx.fillRect(0, 0, 256, 256);
  abCtx.fillStyle = '#707070';
  abCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5500; i++) {
    const x = (i * 97) % 256;
    const y = (i * 193) % 256;
    const v = 44 + (i % 28);
    aCtx.fillStyle = `rgb(${v}, ${v + 2}, ${v + 5})`;
    aCtx.fillRect(x, y, 2, 2);
    const bv = 80 + (i % 90);
    abCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    abCtx.fillRect(x, y, 2, 2);
  }
  const asphaltMap = configureTex(new THREE.CanvasTexture(asphaltCanvas), 8, 8, maxAniso, true);
  const asphaltBump = configureTex(new THREE.CanvasTexture(aBumpCanvas), 8, 8, maxAniso, false);

  // 3. Roof shingle texture + crisp tile relief bump
  const roofCanvas = document.createElement('canvas');
  roofCanvas.width = 256;
  roofCanvas.height = 256;
  const rCtx = roofCanvas.getContext('2d')!;
  const rBumpCanvas = document.createElement('canvas');
  rBumpCanvas.width = 256;
  rBumpCanvas.height = 256;
  const rbCtx = rBumpCanvas.getContext('2d')!;
  rCtx.fillStyle = '#c8c4be';
  rCtx.fillRect(0, 0, 256, 256);
  rbCtx.fillStyle = '#404040';
  rbCtx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 16; row++) {
    const y = row * 16;
    const off = (row % 2) * 16;
    for (let col = -1; col < 9; col++) {
      const x = col * 32 + off;
      const d = ((row * 7 + col * 13) % 5) * 6 - 12;
      const l = 216 + d;
      rCtx.fillStyle = `rgb(${l}, ${l - 2}, ${l - 4})`;
      rCtx.fillRect(x + 1, y + 1, 30, 14);
      rCtx.fillStyle = 'rgba(0,0,0,0.22)';
      rCtx.fillRect(x, y + 15, 32, 1);
      rbCtx.fillStyle = '#d4d4d4';
      rbCtx.fillRect(x + 1, y + 1, 30, 13);
      rbCtx.fillStyle = '#252525';
      rbCtx.fillRect(x, y + 14, 32, 2);
    }
  }
  const roofTileMap = configureTex(new THREE.CanvasTexture(roofCanvas), 2, 2, maxAniso, true);
  const roofTileBump = configureTex(new THREE.CanvasTexture(rBumpCanvas), 2, 2, maxAniso, false);

  // 4. Acoustic studio foam pyramid panel texture
  const acCanvas = document.createElement('canvas');
  acCanvas.width = 128;
  acCanvas.height = 128;
  const acCtx = acCanvas.getContext('2d')!;
  acCtx.fillStyle = '#232833';
  acCtx.fillRect(0, 0, 128, 128);
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const x = c * 16;
      const y = r * 16;
      acCtx.fillStyle = '#333b4a';
      acCtx.fillRect(x + 1, y + 1, 14, 14);
      acCtx.fillStyle = '#475369';
      acCtx.fillRect(x + 4, y + 4, 8, 8);
      acCtx.fillStyle = '#191d26';
      acCtx.fillRect(x, y + 14, 16, 2);
    }
  }
  const acousticFoamMap = configureTex(new THREE.CanvasTexture(acCanvas), 3, 1.5, maxAniso, true);

  // 5. Warm wood plank floor / studio desk + plank groove bump
  const woodCanvas = document.createElement('canvas');
  woodCanvas.width = 256;
  woodCanvas.height = 256;
  const wCtx = woodCanvas.getContext('2d')!;
  const wBumpCanvas = document.createElement('canvas');
  wBumpCanvas.width = 256;
  wBumpCanvas.height = 256;
  const wbCtx = wBumpCanvas.getContext('2d')!;
  wCtx.fillStyle = '#9c7249';
  wCtx.fillRect(0, 0, 256, 256);
  wbCtx.fillStyle = '#c0c0c0';
  wbCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const shade = Math.sin(y * 0.14) * 8 + ((y * 17) % 10) - 5;
    wCtx.fillStyle = `rgb(${156 + shade}, ${114 + shade * 0.7}, ${72 + shade * 0.5})`;
    wCtx.fillRect(0, y, 256, 2);
    if (y % 32 === 0) {
      wCtx.fillStyle = 'rgba(42,26,14,0.45)';
      wCtx.fillRect(0, y, 256, 2);
      wbCtx.fillStyle = '#303030';
      wbCtx.fillRect(0, y, 256, 2);
    }
  }
  const woodDeckMap = configureTex(new THREE.CanvasTexture(woodCanvas), 2, 2, maxAniso, true);
  const woodDeckBump = configureTex(new THREE.CanvasTexture(wBumpCanvas), 2, 2, maxAniso, false);

  // 6. Concrete sidewalk paving + grout bump
  const swCanvas = document.createElement('canvas');
  swCanvas.width = 128;
  swCanvas.height = 128;
  const swCtx = swCanvas.getContext('2d')!;
  const swBumpCanvas = document.createElement('canvas');
  swBumpCanvas.width = 128;
  swBumpCanvas.height = 128;
  const swbCtx = swBumpCanvas.getContext('2d')!;
  swCtx.fillStyle = '#cfd4da';
  swCtx.fillRect(0, 0, 128, 128);
  swbCtx.fillStyle = '#c8c8c8';
  swbCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 600; i++) {
    const x = (i * 37) % 128;
    const y = (i * 71) % 128;
    swCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.2)' : 'rgba(90,98,108,0.14)';
    swCtx.fillRect(x, y, 2, 2);
  }
  swCtx.strokeStyle = 'rgba(30,41,59,0.22)';
  swCtx.lineWidth = 2;
  swbCtx.strokeStyle = '#353535';
  swbCtx.lineWidth = 3;
  for (const [x, y] of [[2, 2], [66, 2], [2, 66], [66, 66]] as const) {
    swCtx.strokeRect(x, y, 60, 60);
    swbCtx.strokeRect(x, y, 60, 60);
  }
  const sidewalkMap = configureTex(new THREE.CanvasTexture(swCanvas), 12, 12, maxAniso, true);
  const sidewalkBump = configureTex(new THREE.CanvasTexture(swBumpCanvas), 12, 12, maxAniso, false);

  // 7. Crisp backlit "ON AIR" signboard
  const oaCanvas = document.createElement('canvas');
  oaCanvas.width = 256;
  oaCanvas.height = 64;
  const oaCtx = oaCanvas.getContext('2d')!;
  oaCtx.fillStyle = '#18090c';
  oaCtx.fillRect(0, 0, 256, 64);
  oaCtx.fillStyle = '#dc2626';
  oaCtx.fillRect(6, 6, 244, 52);
  oaCtx.strokeStyle = '#fca5a5';
  oaCtx.lineWidth = 2;
  oaCtx.strokeRect(10, 10, 236, 44);
  oaCtx.fillStyle = '#ffffff';
  oaCtx.font = 'bold 34px sans-serif';
  oaCtx.textAlign = 'center';
  oaCtx.textBaseline = 'middle';
  oaCtx.fillText('ON AIR', 128, 34);
  const onAirMap = clampTex(new THREE.CanvasTexture(oaCanvas), maxAniso, true);

  // 8. RF Shielding Barrier concrete + yellow/black hazard base stripes
  const bCanvas = document.createElement('canvas');
  bCanvas.width = 256;
  bCanvas.height = 256;
  const bCtx = bCanvas.getContext('2d')!;
  bCtx.fillStyle = '#64748b';
  bCtx.fillRect(0, 0, 256, 256);
  // Concrete panel seams
  bCtx.strokeStyle = '#475569';
  bCtx.lineWidth = 3;
  for (let y = 0; y < 210; y += 52) {
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.lineTo(256, y);
    bCtx.stroke();
  }
  for (let x = 0; x < 256; x += 64) {
    bCtx.beginPath();
    bCtx.moveTo(x, 0);
    bCtx.lineTo(x, 210);
    bCtx.stroke();
  }
  // Warning label plaque
  bCtx.fillStyle = '#f59e0b';
  bCtx.fillRect(58, 72, 140, 44);
  bCtx.fillStyle = '#0f172a';
  bCtx.font = 'bold 18px sans-serif';
  bCtx.textAlign = 'center';
  bCtx.textBaseline = 'middle';
  bCtx.fillText('RF BARRIER', 128, 94);
  // Diagonal hazard stripe base
  bCtx.fillStyle = '#f59e0b';
  bCtx.fillRect(0, 210, 256, 46);
  bCtx.fillStyle = '#1e293b';
  for (let x = -48; x < 300; x += 32) {
    bCtx.beginPath();
    bCtx.moveTo(x, 256);
    bCtx.lineTo(x + 16, 256);
    bCtx.lineTo(x + 42, 210);
    bCtx.lineTo(x + 26, 210);
    bCtx.closePath();
    bCtx.fill();
  }
  const barrierMap = clampTex(new THREE.CanvasTexture(bCanvas), maxAniso, true);

  // 9. Storefront awnings
  const awningBakeryMap = makeStripeAwning('#b91c1c', '#fef3c7', maxAniso);
  const awningBookMap = makeStripeAwning('#1e3a8a', '#f1f5f9', maxAniso);

  // 10. Analog Town Hall clock face
  const ckCanvas = document.createElement('canvas');
  ckCanvas.width = 128;
  ckCanvas.height = 128;
  const ckCtx = ckCanvas.getContext('2d')!;
  ckCtx.fillStyle = '#f8fafc';
  ckCtx.beginPath();
  ckCtx.arc(64, 64, 60, 0, Math.PI * 2);
  ckCtx.fill();
  ckCtx.strokeStyle = '#334155';
  ckCtx.lineWidth = 6;
  ckCtx.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    ckCtx.strokeStyle = '#0f172a';
    ckCtx.lineWidth = i % 3 === 0 ? 4 : 2;
    ckCtx.beginPath();
    ckCtx.moveTo(64 + Math.cos(a) * 44, 64 + Math.sin(a) * 44);
    ckCtx.lineTo(64 + Math.cos(a) * 52, 64 + Math.sin(a) * 52);
    ckCtx.stroke();
  }
  ckCtx.lineCap = 'round';
  ckCtx.lineWidth = 4;
  ckCtx.beginPath();
  ckCtx.moveTo(64, 64);
  ckCtx.lineTo(64, 34);
  ckCtx.stroke();
  ckCtx.lineWidth = 3;
  ckCtx.beginPath();
  ckCtx.moveTo(64, 64);
  ckCtx.lineTo(86, 70);
  ckCtx.stroke();
  const clockFaceMap = clampTex(new THREE.CanvasTexture(ckCanvas), maxAniso, true);

  // 11. Soft radial contact shadow decal
  const csCanvas = document.createElement('canvas');
  csCanvas.width = 128;
  csCanvas.height = 128;
  const csCtx = csCanvas.getContext('2d')!;
  const csGrad = csCtx.createRadialGradient(64, 64, 8, 64, 64, 60);
  csGrad.addColorStop(0, 'rgba(15,23,42,0.42)');
  csGrad.addColorStop(0.55, 'rgba(15,23,42,0.2)');
  csGrad.addColorStop(1, 'rgba(15,23,42,0)');
  csCtx.fillStyle = csGrad;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadowMap = clampTex(new THREE.CanvasTexture(csCanvas), 1, true);

  // 12. Soft procedural cloud puff sprite
  const clCanvas = document.createElement('canvas');
  clCanvas.width = 256;
  clCanvas.height = 128;
  const clCtx = clCanvas.getContext('2d')!;
  for (const [cx, cy, rx, ry] of [
    [76, 74, 52, 28],
    [128, 56, 66, 38],
    [182, 76, 48, 26],
  ] as const) {
    const g = clCtx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    g.addColorStop(0, 'rgba(255,255,255,0.88)');
    g.addColorStop(0.65, 'rgba(241,245,249,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    clCtx.save();
    clCtx.translate(cx, cy);
    clCtx.scale(1, ry / rx);
    clCtx.translate(-cx, -cy);
    clCtx.fillStyle = g;
    clCtx.fillRect(cx - rx, cy - rx, rx * 2, rx * 2);
    clCtx.restore();
  }
  const cloudMap = clampTex(new THREE.CanvasTexture(clCanvas), 1, true);

  // 13. Instrument rack faceplates
  const rackFaceMaps: Record<RackTextureKey, THREE.CanvasTexture> = {
    'msg-generator': makeRackFaceplate('MSG', 'BASEBAND GEN', '#0284c7', maxAniso),
    'carrier-generator': makeRackFaceplate('OSC', 'CARRIER LO', '#d97706', maxAniso),
    modulator: makeRackFaceplate('MOD', 'MODULATOR', '#7c3aed', maxAniso),
    amplifier: makeRackFaceplate('AMP', 'RF POWER AMP', '#059669', maxAniso),
    transmitter: makeRackFaceplate('TX', 'FINAL STAGE', '#0ea5e9', maxAniso),
  };

  // 14. Live dynamic studio monitor waveform canvas
  const studioMonitorCanvas = document.createElement('canvas');
  studioMonitorCanvas.width = 256;
  studioMonitorCanvas.height = 128;
  const studioMonitorCtx = studioMonitorCanvas.getContext('2d')!;
  studioMonitorCtx.fillStyle = '#0f172a';
  studioMonitorCtx.fillRect(0, 0, 256, 128);
  const studioMonitorMap = clampTex(new THREE.CanvasTexture(studioMonitorCanvas), maxAniso, true);

  return {
    grassMap,
    grassBump,
    asphaltMap,
    asphaltBump,
    roofTileMap,
    roofTileBump,
    acousticFoamMap,
    woodDeckMap,
    woodDeckBump,
    sidewalkMap,
    sidewalkBump,
    onAirMap,
    barrierMap,
    awningBakeryMap,
    awningBookMap,
    clockFaceMap,
    contactShadowMap,
    cloudMap,
    rackFaceMaps,
    studioMonitorMap,
    studioMonitorCanvas,
    studioMonitorCtx,
    dispose: () => {
      grassMap.dispose();
      grassBump.dispose();
      asphaltMap.dispose();
      asphaltBump.dispose();
      roofTileMap.dispose();
      roofTileBump.dispose();
      acousticFoamMap.dispose();
      woodDeckMap.dispose();
      woodDeckBump.dispose();
      sidewalkMap.dispose();
      sidewalkBump.dispose();
      onAirMap.dispose();
      barrierMap.dispose();
      awningBakeryMap.dispose();
      awningBookMap.dispose();
      clockFaceMap.dispose();
      contactShadowMap.dispose();
      cloudMap.dispose();
      Object.values(rackFaceMaps).forEach((t) => t.dispose());
      studioMonitorMap.dispose();
    },
  };
}

/** Create a crisp floating canvas badge texture for competing city stations. */
export function makeStationBadgeTexture(name: string, freqLabel: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(15,23,42,0.88)';
  ctx.beginPath();
  ctx.roundRect(4, 4, 248, 56, 12);
  ctx.fill();
  ctx.strokeStyle = '#06b6d4';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 21px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, 128, 24);
  ctx.fillStyle = '#67e8f9';
  ctx.font = '600 16px monospace';
  ctx.fillText(freqLabel, 128, 46);
  return clampTex(new THREE.CanvasTexture(c), 2, true);
}

/** Draw live actual waveform onto the 3D studio computer monitor screen. */
export function updateStudioMonitorTexture(
  set: ProceduralTextureSet,
  samples: Float32Array | null,
  label: string,
  accentColor = '#38bdf8'
) {
  const { studioMonitorCtx: ctx, studioMonitorCanvas: c, studioMonitorMap: tex } = set;
  ctx.fillStyle = '#0c1220';
  ctx.fillRect(0, 0, c.width, c.height);

  // Grid
  ctx.strokeStyle = 'rgba(148,163,184,0.16)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= c.width; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, c.height);
    ctx.stroke();
  }
  for (let y = 0; y <= c.height; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(c.width, y);
    ctx.stroke();
  }

  // Header
  ctx.fillStyle = '#cbd5e1';
  ctx.font = 'bold 12px monospace';
  ctx.fillText(label, 10, 18);

  // Live trace
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  if (samples && samples.length > 1) {
    let maxAbs = 0.001;
    for (let i = 0; i < samples.length; i += 2) {
      const a = Math.abs(samples[i] ?? 0);
      if (a > maxAbs) maxAbs = a;
    }
    for (let x = 0; x < c.width; x++) {
      const idx = Math.min(samples.length - 1, Math.floor((x / (c.width - 1)) * (samples.length - 1)));
      const v = (samples[idx] ?? 0) / maxAbs;
      const y = 70 - v * 38;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  } else {
    ctx.moveTo(0, 70);
    ctx.lineTo(c.width, 70);
  }
  ctx.stroke();

  tex.needsUpdate = true;
}
