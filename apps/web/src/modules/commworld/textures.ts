import * as THREE from 'three';

/**
 * 100% Procedural CanvasTextures for CommWorld — zero external file requests / zero 404s.
 * Color/albedo textures explicitly use SRGBColorSpace and maximum anisotropy.
 */

export interface ProceduralTextureSet {
  grassMap: THREE.CanvasTexture;
  asphaltMap: THREE.CanvasTexture;
  roofTileMap: THREE.CanvasTexture;
  acousticFoamMap: THREE.CanvasTexture;
  woodDeckMap: THREE.CanvasTexture;
  sidewalkMap: THREE.CanvasTexture;
  studioMonitorMap: THREE.CanvasTexture;
  studioMonitorCanvas: HTMLCanvasElement;
  studioMonitorCtx: CanvasRenderingContext2D;
  dispose: () => void;
}

function configureTex(tex: THREE.CanvasTexture, repeatX: number, repeatY: number, maxAniso: number): THREE.CanvasTexture {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(maxAniso = 4): ProceduralTextureSet {
  // 1. Grass / meadow subtle texture
  const grassCanvas = document.createElement('canvas');
  grassCanvas.width = 256;
  grassCanvas.height = 256;
  const gCtx = grassCanvas.getContext('2d')!;
  gCtx.fillStyle = '#739e5a';
  gCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3200; i++) {
    const x = (i * 73) % 256;
    const y = (i * 151) % 256;
    const shade = (i % 5) * 6 - 12;
    gCtx.fillStyle = `rgb(${112 + shade}, ${156 + shade}, ${88 + Math.floor(shade * 0.6)})`;
    gCtx.fillRect(x, y, 2, 4 + (i % 3));
  }
  const grassMap = configureTex(new THREE.CanvasTexture(grassCanvas), 20, 20, maxAniso);

  // 2. Asphalt road texture with fine aggregate speckle
  const asphaltCanvas = document.createElement('canvas');
  asphaltCanvas.width = 256;
  asphaltCanvas.height = 256;
  const aCtx = asphaltCanvas.getContext('2d')!;
  aCtx.fillStyle = '#363b42';
  aCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4000; i++) {
    const x = (i * 97) % 256;
    const y = (i * 193) % 256;
    const v = 46 + (i % 24);
    aCtx.fillStyle = `rgb(${v}, ${v + 3}, ${v + 6})`;
    aCtx.fillRect(x, y, 2, 2);
  }
  const asphaltMap = configureTex(new THREE.CanvasTexture(asphaltCanvas), 8, 8, maxAniso);

  // 3. Roof shingle texture
  const roofCanvas = document.createElement('canvas');
  roofCanvas.width = 256;
  roofCanvas.height = 256;
  const rCtx = roofCanvas.getContext('2d')!;
  rCtx.fillStyle = '#9e4d3a';
  rCtx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 16; row++) {
    const y = row * 16;
    const off = (row % 2) * 16;
    for (let col = -1; col < 9; col++) {
      const x = col * 32 + off;
      const d = ((row * 7 + col * 13) % 5) * 4 - 8;
      rCtx.fillStyle = `rgb(${152 + d}, ${74 + Math.floor(d * 0.5)}, ${56 + Math.floor(d * 0.4)})`;
      rCtx.fillRect(x + 1, y + 1, 30, 14);
      rCtx.fillStyle = 'rgba(0,0,0,0.16)';
      rCtx.fillRect(x, y + 15, 32, 1);
    }
  }
  const roofTileMap = configureTex(new THREE.CanvasTexture(roofCanvas), 2, 2, maxAniso);

  // 4. Acoustic studio foam pyramid panel texture
  const acCanvas = document.createElement('canvas');
  acCanvas.width = 128;
  acCanvas.height = 128;
  const acCtx = acCanvas.getContext('2d')!;
  acCtx.fillStyle = '#2c313c';
  acCtx.fillRect(0, 0, 128, 128);
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const x = c * 16;
      const y = r * 16;
      acCtx.fillStyle = '#3b4252';
      acCtx.fillRect(x + 1, y + 1, 14, 14);
      acCtx.fillStyle = '#4c566a';
      acCtx.fillRect(x + 4, y + 4, 8, 8);
      acCtx.fillStyle = '#252a34';
      acCtx.fillRect(x, y + 14, 16, 2);
    }
  }
  const acousticFoamMap = configureTex(new THREE.CanvasTexture(acCanvas), 3, 1.5, maxAniso);

  // 5. Warm wood deck / studio desk texture
  const woodCanvas = document.createElement('canvas');
  woodCanvas.width = 256;
  woodCanvas.height = 256;
  const wCtx = woodCanvas.getContext('2d')!;
  wCtx.fillStyle = '#9c7249';
  wCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const shade = Math.sin(y * 0.14) * 8 + ((y * 17) % 10) - 5;
    wCtx.fillStyle = `rgb(${152 + shade}, ${112 + shade * 0.7}, ${70 + shade * 0.5})`;
    wCtx.fillRect(0, y, 256, 2);
  }
  const woodDeckMap = configureTex(new THREE.CanvasTexture(woodCanvas), 2, 2, maxAniso);

  // 6. Concrete sidewalk paving
  const swCanvas = document.createElement('canvas');
  swCanvas.width = 128;
  swCanvas.height = 128;
  const swCtx = swCanvas.getContext('2d')!;
  swCtx.fillStyle = '#cbd0d6';
  swCtx.fillRect(0, 0, 128, 128);
  swCtx.strokeStyle = 'rgba(0,0,0,0.14)';
  swCtx.lineWidth = 2;
  swCtx.strokeRect(2, 2, 60, 60);
  swCtx.strokeRect(66, 2, 60, 60);
  swCtx.strokeRect(2, 66, 60, 60);
  swCtx.strokeRect(66, 66, 60, 60);
  const sidewalkMap = configureTex(new THREE.CanvasTexture(swCanvas), 12, 12, maxAniso);

  // 7. Live dynamic studio monitor waveform canvas
  const studioMonitorCanvas = document.createElement('canvas');
  studioMonitorCanvas.width = 256;
  studioMonitorCanvas.height = 128;
  const studioMonitorCtx = studioMonitorCanvas.getContext('2d')!;
  studioMonitorCtx.fillStyle = '#0f172a';
  studioMonitorCtx.fillRect(0, 0, 256, 128);
  const studioMonitorMap = new THREE.CanvasTexture(studioMonitorCanvas);
  studioMonitorMap.colorSpace = THREE.SRGBColorSpace;
  studioMonitorMap.anisotropy = maxAniso;

  return {
    grassMap,
    asphaltMap,
    roofTileMap,
    acousticFoamMap,
    woodDeckMap,
    sidewalkMap,
    studioMonitorMap,
    studioMonitorCanvas,
    studioMonitorCtx,
    dispose: () => {
      grassMap.dispose();
      asphaltMap.dispose();
      roofTileMap.dispose();
      acousticFoamMap.dispose();
      woodDeckMap.dispose();
      sidewalkMap.dispose();
      studioMonitorMap.dispose();
    },
  };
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
