import { CommSimParams, DEFAULT_WORLD, type RadioWorld } from './state';

/**
 * Deterministic terrain heightfield, road geometry, building obstacles, and
 * documented RF propagation model for CommWorld.
 * Zero DOM dependencies so both 3D rendering and DSP simulation share identical geometry.
 */

export const WORLD_HALF_SIZE = 120;
export const TOWN_RADIUS = 38;

export interface BuildingObstacle {
  id: string;
  label: string;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  height: number;
  lossDb: number;
}

/** Main town buildings used both for 3D placement and ray-marched obstruction loss. */
export const BUILDING_OBSTACLES: readonly BuildingObstacle[] = [
  { id: 'station', label: 'Broadcast Station', x: -24, z: -18, halfW: 9, halfD: 6.5, height: 5.5, lossDb: 7 },
  { id: 'house-1', label: 'Maple Residence', x: 16, z: -10, halfW: 4.5, halfD: 4.0, height: 6.2, lossDb: 5.5 },
  { id: 'house-2', label: 'Oak House', x: 26, z: -10, halfW: 4.2, halfD: 3.8, height: 6.0, lossDb: 5.5 },
  { id: 'house-3', label: 'Birch Cottage', x: 16, z: 2, halfW: 4.2, halfD: 3.6, height: 5.4, lossDb: 5 },
  { id: 'house-4', label: 'Pine Duplex', x: 28, z: 6, halfW: 5.0, halfD: 4.4, height: 7.4, lossDb: 7 },
  { id: 'shop-1', label: 'Town Bakery', x: -8, z: 12, halfW: 4.4, halfD: 3.8, height: 5.8, lossDb: 6 },
  { id: 'shop-2', label: 'Bookstore & Cafe', x: -20, z: 10, halfW: 4.6, halfD: 4.0, height: 6.6, lossDb: 6.5 },
  { id: 'civic', label: 'Town Hall', x: -4, z: -14, halfW: 5.2, halfD: 4.2, height: 7.8, lossDb: 7.5 },
  { id: 'remote-cabin', label: 'Remote Cabin', x: 60, z: -28, halfW: 3.2, halfD: 2.8, height: 3.8, lossDb: 3.5 },
] as const;

export interface TreeCluster {
  x: number;
  z: number;
  radius: number;
  height: number;
}

export const ROAD_LOOP_HALF_X = 33;
export const ROAD_LOOP_HALF_Z = 24;
export const ROAD_WIDTH = 5.4;

/** Smoothly rounded-rectangle height mask so the town center sits on a flat plateau. */
function townPlateauFactor(x: number, z: number): number {
  const dx = Math.max(0, Math.abs(x) - 34);
  const dz = Math.max(0, Math.abs(z) - 27);
  const dist = Math.hypot(dx, dz);
  // 0 inside town, smoothly rises to 1 beyond 16m past the loop road
  const t = Math.min(1, Math.max(0, dist / 18));
  return t * t * (3 - 2 * t);
}

/**
 * Deterministic terrain height in meters at world (x, z).
 * Features:
 * - Flat town plateau & park
 * - Prominent East Ridge between town and the Remote cabin (~(44, -22)) to demonstrate shadowing!
 * - Rolling North/West mountains framing the outdoor horizon naturally
 * - Gently rolling southern rural hills
 */
export function terrainHeightAt(x: number, z: number): number {
  const plateau = townPlateauFactor(x, z);
  if (plateau <= 0.0001) return 0;

  // East Ridge directly shadowing the Remote Valley receiver at (60, -28)
  const ridgeDx = (x - 44) / 10.5;
  const ridgeDz = (z + 20) / 18.0;
  const eastRidge = 16.5 * Math.exp(-(ridgeDx * ridgeDx + ridgeDz * ridgeDz));

  // North-West mountain range behind the station
  const nwDx = (x + 56) / 34;
  const nwDz = (z + 58) / 28;
  const nwMountain = 22 * Math.exp(-(nwDx * nwDx + nwDz * nwDz));

  // North-East peak
  const neDx = (x - 62) / 32;
  const neDz = (z + 64) / 24;
  const nePeak = 26 * Math.exp(-(neDx * neDx + neDz * neDz));

  // West hills
  const wDx = (x + 68) / 24;
  const wDz = (z - 10) / 32;
  const westHill = 12 * Math.exp(-(wDx * wDx + wDz * wDz));

  // South rolling rural knoll
  const sDx = (x - 10) / 36;
  const sDz = (z - 64) / 26;
  const southHill = 9.5 * Math.exp(-(sDx * sDx + sDz * sDz));

  // Outer perimeter rim mountains so the world never drops into an empty void
  const r = Math.hypot(x, z);
  const rimT = Math.min(1, Math.max(0, (r - 78) / 40));
  const rim = rimT * rimT * (14 + 7 * Math.sin(Math.atan2(z, x) * 5 + 0.8) + 4 * Math.cos(x * 0.07 - z * 0.05));

  // Subtle organic undulation
  const undulation =
    1.1 * Math.sin(x * 0.09 + 0.5) * Math.cos(z * 0.08 - 0.3) +
    0.55 * Math.sin(x * 0.19 - z * 0.14);

  // Carve a small gentle valley flat around the remote cabin so it grounds cleanly
  const remDx = (x - 60) / 9;
  const remDz = (z + 28) / 9;
  const remFlatten = 1 - 0.82 * Math.exp(-(remDx * remDx + remDz * remDz));

  const raw = Math.max(0, (eastRidge + nwMountain + nePeak + westHill + southHill + rim + undulation) * remFlatten);
  return plateau * raw;
}

/** Smooth closed-loop position for the moving car along the town perimeter road. */
export function sampleCarPose(loopParam01: number): {
  x: number;
  z: number;
  y: number;
  headingRad: number;
} {
  // Rounded rectangle perimeter parameterization
  const hx = ROAD_LOOP_HALF_X;
  const hz = ROAD_LOOP_HALF_Z;
  const r = 7; // corner radius
  const straightX = 2 * (hx - r);
  const straightZ = 2 * (hz - r);
  const arcLen = 0.5 * Math.PI * r;
  const totalLen = 2 * straightX + 2 * straightZ + 4 * arcLen;

  let s = (((loopParam01 % 1) + 1) % 1) * totalLen;

  let x = 0;
  let z = 0;
  let dx = 1;
  let dz = 0;

  if (s < straightX) {
    x = -(hx - r) + s;
    z = hz;
    dx = 1;
    dz = 0;
  } else if ((s -= straightX) < arcLen) {
    const a = Math.PI / 2 - (s / r);
    x = hx - r + Math.cos(a) * r;
    z = hz - r + Math.sin(a) * r;
    dx = Math.sin(a);
    dz = -Math.cos(a);
  } else if ((s -= arcLen) < straightZ) {
    x = hx;
    z = hz - r - s;
    dx = 0;
    dz = -1;
  } else if ((s -= straightZ) < arcLen) {
    const a = -(s / r);
    x = hx - r + Math.cos(a) * r;
    z = -(hz - r) + Math.sin(a) * r;
    dx = Math.sin(a);
    dz = -Math.cos(a);
  } else if ((s -= arcLen) < straightX) {
    x = hx - r - s;
    z = -hz;
    dx = -1;
    dz = 0;
  } else if ((s -= straightX) < arcLen) {
    const a = -Math.PI / 2 - (s / r);
    x = -(hx - r) + Math.cos(a) * r;
    z = -(hz - r) + Math.sin(a) * r;
    dx = Math.sin(a);
    dz = -Math.cos(a);
  } else if ((s -= arcLen) < straightZ) {
    x = -hx;
    z = -(hz - r) + s;
    dx = 0;
    dz = 1;
  } else {
    s -= straightZ;
    const a = Math.PI - (s / r);
    x = -(hx - r) + Math.cos(a) * r;
    z = hz - r + Math.sin(a) * r;
    dx = Math.sin(a);
    dz = -Math.cos(a);
  }

  // Offset slightly to outer lane for realism
  const laneOffset = 1.25;
  const nx = -dz;
  const nz = dx;
  const fx = x + nx * laneOffset;
  const fz = z + nz * laneOffset;

  return {
    x: fx,
    z: fz,
    y: terrainHeightAt(fx, fz),
    headingRad: Math.atan2(dx, dz),
  };
}

/** Check if (x, z) lies close to the loop road (so trees never spawn on asphalt). */
export function isOnRoad(x: number, z: number, margin = 3.6): boolean {
  const hx = ROAD_LOOP_HALF_X;
  const hz = ROAD_LOOP_HALF_Z;
  const outerX = Math.abs(x) <= hx + ROAD_WIDTH / 2 + margin;
  const outerZ = Math.abs(z) <= hz + ROAD_WIDTH / 2 + margin;
  const innerX = Math.abs(x) < hx - ROAD_WIDTH / 2 - margin;
  const innerZ = Math.abs(z) < hz - ROAD_WIDTH / 2 - margin;
  return outerX && outerZ && !(innerX && innerZ);
}

/** Check if (x, z) overlaps a building footprint. */
export function isInsideBuilding(x: number, z: number, margin = 1.8): boolean {
  for (const b of BUILDING_OBSTACLES) {
    if (
      Math.abs(x - b.x) < b.halfW + margin &&
      Math.abs(z - b.z) < b.halfD + margin
    ) {
      return true;
    }
  }
  return false;
}

export interface PropagationSample {
  distanceM: number;
  txPowerDbm: number;
  pathLossDb: number;
  terrainLossDb: number;
  buildingLossDb: number;
  tuningLossDb: number;
  rxPowerDbm: number;
  noiseFloorDbm: number;
  snrDb: number;
  patternLossDb: number;
  alpha: number; // Relative field amplitude BEFORE receiver selectivity
  detuneFactor: number; // [0 .. 1] receiver filter gain
  isObstructed: boolean;
  obstructionType: 'clear' | 'building' | 'terrain' | 'both';
  obstructionPoint: { x: number; y: number; z: number } | null;
  multipathStrength: number; // [0 .. 0.45]
  quality: 'strong' | 'moderate' | 'weak' | 'very-weak';
  colorHex: string;
}

/** Scaled educational link budget. Distances in this model use scene units.
 * Selectivity is a per-carrier voltage gain, applied once in the IQ mixer.
 */
export function patternGain(angle: number) {
  return 0.1 + 0.9 * (1 + Math.cos(angle)) / 2;
}
export function evaluatePropagation(
  x: number,
  z: number,
  antennaHeightM: number,
  params: CommSimParams,
  ignoreBuildingId?: string,
  world: RadioWorld = DEFAULT_WORLD
): PropagationSample {
  const {towerX: txX, towerZ: txZ} = world;
  const txY = terrainHeightAt(txX, txZ) + world.height;
  const angle = Math.atan2(z - txZ, x - txX) - world.bearing * Math.PI / 180;
  const patternLossDb = world.directional ? -20 * Math.log10(patternGain(angle)) : 0;

  const rxY = terrainHeightAt(x, z) + antennaHeightM;
  const dist3d = Math.hypot(x - txX, rxY - txY, z - txZ);
  const dSafe = Math.max(4, dist3d);

  // Convert transmit power W -> dBm
  const txPowerDbm = 10 * Math.log10(Math.max(0.5, params.txPowerW) * 1000);

  // Log-distance path loss scaled to miniature town distances (1 world unit ≈ 10 m equivalent visual scale)
  const d0 = 10;
  const nExp = 2.25;
  const pathLossDb = 30 + 10 * nExp * Math.log10(dSafe / d0) + (params.fcHz - 6000) * 0.00018;

  // Ray-sample LOS for terrain obstruction & building shadowing
  let maxTerrainExcess = 0;
  let terrainBlockPt: { x: number; y: number; z: number } | null = null;
  let buildingLossDb = 0;
  let buildingBlockPt: { x: number; y: number; z: number } | null = null;
  const hitBuildings = new Set<string>();

  const steps = 22;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const sx = txX + (x - txX) * t;
    const sy = txY + (rxY - txY) * t;
    const sz = txZ + (z - txZ) * t;

    const groundY = terrainHeightAt(sx, sz);
    const excess = groundY - sy;
    if (excess > maxTerrainExcess) {
      maxTerrainExcess = excess;
      terrainBlockPt = { x: sx, y: groundY, z: sz };
    }

    if (world.barrier && !hitBuildings.has('barrier') && Math.abs(sx - world.barrierX) <= 3 &&
        Math.abs(sz - world.barrierZ) <= 6 && sy < groundY + 22) {
      hitBuildings.add('barrier');
      buildingLossDb += 14;
      buildingBlockPt = {x: sx, y: sy, z: sz};
    }
    for (const b of BUILDING_OBSTACLES) {
      if (b.id === ignoreBuildingId || b.id === 'station') continue;
      if (hitBuildings.has(b.id)) continue;
      if (Math.abs(sx - b.x) < b.halfW && Math.abs(sz - b.z) < b.halfD && sy < b.height + 0.5) {
        hitBuildings.add(b.id);
        buildingLossDb += b.lossDb;
        if (!buildingBlockPt) {
          buildingBlockPt = { x: sx, y: Math.min(b.height, sy), z: sz };
        }
      }
    }
  }

  // Approximate Fresnel/knife-edge diffraction loss when terrain pierces LOS
  const terrainLossDb =
    maxTerrainExcess > 0 ? Math.min(24, 6 + maxTerrainExcess * 2.1) : 0;

  buildingLossDb = Math.min(18, buildingLossDb);

  // Receiver RLC bandpass tuning selectivity
  const qFactor = 9.0;
  const bwHalf = Math.max(1200, params.fmHz * 1.8 + (params.scheme === 'FM' ? params.deltaFHz : 0));
  const fOffset = Math.abs(params.rxTuningFreqHz - params.fcHz);
  const detuneArg = (fOffset * 2 * world.selectivity) / Math.max(800, bwHalf * (1 + 2 / qFactor));
  const detuneFactor = Math.max(0.0001, 1 / Math.sqrt(1 + detuneArg ** 4));
  const tuningLossDb = -20 * Math.log10(detuneFactor);

  const antennaDbm = txPowerDbm - pathLossDb - terrainLossDb - buildingLossDb - patternLossDb;
  const rxPowerDbm = antennaDbm - tuningLossDb;

  // Noise floor derived from base thermal floor + user AWGN slider
  const awgnOffsetDb = params.awgnEnabled ? params.noiseLevel * 95 : 0;
  const noiseFloorDbm = -22 + awgnOffsetDb;

  const snrDb = rxPowerDbm - noiseFloorDbm;

  // Voltage attenuation factor alpha (relative to reference strong signal)
  const alpha = 10 ** ((antennaDbm - 12) / 20);

  const hasTerrain = terrainLossDb > 1.5;
  const hasBuilding = buildingLossDb > 1.5;
  const obstructionType: PropagationSample['obstructionType'] =
    hasTerrain && hasBuilding ? 'both' : hasTerrain ? 'terrain' : hasBuilding ? 'building' : 'clear';

  // Multipath reflection factor strongest in street corridors between buildings
  const nearBuildings = hasBuilding ? 0.28 : 0.08;
  const distFactor = Math.min(0.18, dSafe / 260);
  const multipathStrength = Math.min(0.45, nearBuildings + distFactor);

  // Reception quality classification aligned with coverage map legend
  let quality: PropagationSample['quality'] = 'strong';
  let colorHex = '#10b981'; // Green
  if (snrDb >= 20) {
    quality = 'strong';
    colorHex = '#10b981';
  } else if (snrDb >= 11) {
    quality = 'moderate';
    colorHex = '#eab308';
  } else if (snrDb >= 3) {
    quality = 'weak';
    colorHex = '#f97316';
  } else {
    quality = 'very-weak';
    colorHex = '#ef4444';
  }

  return {
    distanceM: dSafe * 10, // display in realistic town scale meters (1 unit ≈ 10 m)
    txPowerDbm,
    patternLossDb,
    pathLossDb,
    terrainLossDb,
    buildingLossDb,
    tuningLossDb,
    rxPowerDbm,
    noiseFloorDbm,
    snrDb,
    alpha,
    detuneFactor,
    isObstructed: hasTerrain || hasBuilding,
    obstructionType,
    obstructionPoint: terrainBlockPt ?? buildingBlockPt,
    multipathStrength,
    quality,
    colorHex,
  };
}

/** Generate a reusable RGBA canvas texture for the terrain coverage heatmap overlay. */
export function buildCoverageHeatmapCanvas(
  params: CommSimParams,
  size = 96,
  world: RadioWorld = DEFAULT_WORLD
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(size, size);
  const data = img.data;
  const span = WORLD_HALF_SIZE * 2;

  for (let py = 0; py < size; py++) {
    const z = -WORLD_HALF_SIZE + (py / (size - 1)) * span;
    for (let px = 0; px < size; px++) {
      const x = -WORLD_HALF_SIZE + (px / (size - 1)) * span;
      const sample = evaluatePropagation(x, z, 1.8, params, undefined, world);

      // Smooth gradient: Red (-4 dB) -> Orange (4 dB) -> Yellow (12 dB) -> Green (24+ dB)
      const u = Math.max(0, Math.min(1, (sample.snrDb + 4) / 28));
      let r = 0;
      let g = 0;
      let b = 0;
      if (u < 0.33) {
        const k = u / 0.33;
        r = 239 + (249 - 239) * k;
        g = 68 + (115 - 68) * k;
        b = 68 + (22 - 68) * k;
      } else if (u < 0.66) {
        const k = (u - 0.33) / 0.33;
        r = 249 + (234 - 249) * k;
        g = 115 + (179 - 115) * k;
        b = 22 + (8 - 22) * k;
      } else {
        const k = (u - 0.66) / 0.34;
        r = 234 + (16 - 234) * k;
        g = 179 + (185 - 179) * k;
        b = 8 + (129 - 8) * k;
      }

      const idx = (py * size + px) * 4;
      data[idx] = Math.round(r);
      data[idx + 1] = Math.round(g);
      data[idx + 2] = Math.round(b);
      // Soft fade near outer boundary
      const edge = Math.max(Math.abs(x), Math.abs(z)) / WORLD_HALF_SIZE;
      const alpha = edge > 0.85 ? Math.max(0, (1 - edge) / 0.15) : 1;
      data[idx + 3] = Math.round(155 * alpha);
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas;
}
