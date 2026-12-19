/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useEffect, useState, useCallback } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Play,
  Pause,
  RotateCcw,
  Rotate3D,
  Compass,
  Eye,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Plus,
  Minus,
} from 'lucide-react';

interface Props {
  amplitude: number;
  omega: number;
  phaseDeg: number;
  currentAngle: number;
  isRunning?: boolean;
  simSpeed?: string;
  onTogglePlay?: () => void;
  onSetPlaying?: (playing: boolean) => void;
  onAngleChange?: (angleRad: number) => void;
  onResetAngle?: () => void;
}

type CameraPreset = 'iso' | 'front' | 'top' | 'side';

// Exact reference palette from the 3D Euler's Formula visualization
const COL_BG = 0xf8fafc;
const COL_EULER_GREEN = 0x0369a1; // e^{iθ} sky trace
const COL_COS_BLUE = 0x2563eb;    // cos θ
const COL_SIN_RED = 0xba4349;     // sin θ
const COL_AXIS = 0x94a3b8;
const COL_CIRCLE = 0x94a3b8;
const COL_GRID = 0xe2e8f0;
const COL_GHOST = 0xcbd5e1;

// Spatial geometry constants
const R0 = 1.35;         // Unit radius (amplitude = 1.0) in world units
const WALL_X = 2.05;     // Back-right sin(θ) vertical plane X coordinate
const FLOOR_Y = -2.05;   // Bottom cos(θ) horizontal plane Y coordinate
const Z_LEN = 4.9;       // Length of θ ∈ [0, 2π] along +Z axis

const TUBE_SEGMENTS = 160;
const RADIAL_SEGMENTS = 12;

// Pre-allocated math temporaries to guarantee zero GC allocations in render/update loops
const _pCurr = new THREE.Vector3();
const _pNext = new THREE.Vector3();
const _pPrev = new THREE.Vector3();
const _tangent = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _binormal = new THREE.Vector3();
const _upRef = new THREE.Vector3(0, 1, 0);

/**
 * Allocates a reusable smooth cylindrical tube BufferGeometry with static indices
 * so vertex positions and normals can be updated in-place with zero allocations.
 */
function createDynamicTubeGeometry(tubularSegments: number, radialSegments: number): THREE.BufferGeometry {
  const vertexCount = (tubularSegments + 1) * (radialSegments + 1);
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const indices: number[] = [];

  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * (radialSegments + 1) + j;
      const b = (i + 1) * (radialSegments + 1) + j;
      const c = (i + 1) * (radialSegments + 1) + (j + 1);
      const d = i * (radialSegments + 1) + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  const normAttr = new THREE.BufferAttribute(normals, 3);
  normAttr.setUsage(THREE.DynamicDrawUsage);

  geo.setAttribute('position', posAttr);
  geo.setAttribute('normal', normAttr);
  geo.setIndex(indices);
  return geo;
}

/**
 * Updates a pre-allocated tube BufferGeometry along a parametric 3D curve u ∈ [0, uMax]
 * using singularity-free framing (since dZ/du > 0 everywhere along the θ-axis).
 */
function updateDynamicTubeGeometry(
  geo: THREE.BufferGeometry,
  uMax: number,
  radius: number,
  tubularSegments: number,
  radialSegments: number,
  evalPoint: (u: number, out: THREE.Vector3) => void
) {
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = geo.getAttribute('normal') as THREE.BufferAttribute;
  const posArr = posAttr.array as Float32Array;
  const normArr = normAttr.array as Float32Array;

  const eps = Math.max(0.0005, uMax / tubularSegments);

  for (let i = 0; i <= tubularSegments; i++) {
    const frac = i / tubularSegments;
    const u = frac * uMax;
    evalPoint(u, _pCurr);

    const u0 = Math.max(0, u - eps);
    const u1 = Math.min(uMax, u + eps);
    evalPoint(u0, _pPrev);
    evalPoint(u1, _pNext);

    _tangent.subVectors(_pNext, _pPrev);
    if (_tangent.lengthSq() < 1e-10) {
      _tangent.set(0, 0, 1);
    } else {
      _tangent.normalize();
    }

    _binormal.crossVectors(_tangent, _upRef);
    if (_binormal.lengthSq() < 1e-8) {
      _binormal.set(1, 0, 0);
    } else {
      _binormal.normalize();
    }
    _normal.crossVectors(_binormal, _tangent).normalize();

    for (let j = 0; j <= radialSegments; j++) {
      const v = (j / radialSegments) * Math.PI * 2;
      const cosV = Math.cos(v);
      const sinV = Math.sin(v);

      const nx = cosV * _normal.x + sinV * _binormal.x;
      const ny = cosV * _normal.y + sinV * _binormal.y;
      const nz = cosV * _normal.z + sinV * _binormal.z;

      const idx = (i * (radialSegments + 1) + j) * 3;
      posArr[idx] = _pCurr.x + radius * nx;
      posArr[idx + 1] = _pCurr.y + radius * ny;
      posArr[idx + 2] = _pCurr.z + radius * nz;

      normArr[idx] = nx;
      normArr[idx + 1] = ny;
      normArr[idx + 2] = nz;
    }
  }

  posAttr.needsUpdate = true;
  normAttr.needsUpdate = true;
  geo.computeBoundingSphere();
}

/**
 * Creates a crisp, high-DPI procedural text sprite in 3D space.
 */
function createTextSprite(
  text: string,
  colorHex: string,
  maxAnisotropy: number,
  options?: { fontSize?: number; fontWeight?: string; scale?: number; italic?: boolean }
): THREE.Sprite {
  const fontSize = options?.fontSize ?? 54;
  const fontWeight = options?.fontWeight ?? '500';
  const worldScale = options?.scale ?? 0.56;
  const italic = options?.italic ?? false;

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.font = `${italic ? 'italic ' : ''}${fontWeight} ${fontSize}px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.fillStyle = colorHex;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;

  const mat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });

  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(worldScale * 2, worldScale, 1);
  sprite.renderOrder = 20;
  return sprite;
}

export default function ThreeEulerCorkscrew({
  amplitude,
  phaseDeg,
  currentAngle,
  isRunning = true,
  onTogglePlay,
  onSetPlaying,
  onAngleChange,
  onResetAngle,
}: Props) {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [canvasHeight, setCanvasHeight] = useState<number>(560);
  const [activePreset, setActivePreset] = useState<CameraPreset>('iso');
  const [showHelix, setShowHelix] = useState<boolean>(true);
  const [showCosFloor, setShowCosFloor] = useState<boolean>(true);
  const [showSinWall, setShowSinWall] = useState<boolean>(true);
  const [showProjections, setShowProjections] = useState<boolean>(true);
  const [highlightEulerPi, setHighlightEulerPi] = useState<boolean>(false);
  const [isDockCollapsed, setIsDockCollapsed] = useState<boolean>(false);

  // Tour state (replays the exact Front -> 3D Orbit -> 2π Sweep -> e^{iπ}+1=0 choreography)
  const [isTourActive, setIsTourActive] = useState<boolean>(false);
  const tourStartRef = useRef<number>(0);

  // Camera kinematic refs
  const isDraggingRef = useRef<boolean>(false);
  const prevPointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const cameraTransitionActiveRef = useRef<boolean>(false);
  const cameraTargetRef = useRef<THREE.Vector3>(new THREE.Vector3(0.35, -0.35, Z_LEN * 0.44));
  const cameraDesiredPosRef = useRef<THREE.Vector3>(new THREE.Vector3(-11.8, 7.2, 13.6));
  const sphericalRef = useRef<{ radius: number; theta: number; phi: number }>({
    radius: 18.2,
    theta: -0.78,
    phi: 1.14,
  });

  // Latest props ref so the animation/tour loop always sees current values without re-mounting WebGL
  const stateRef = useRef({
    amplitude,
    phaseDeg,
    currentAngle,
    showHelix,
    showCosFloor,
    showSinWall,
    showProjections,
    highlightEulerPi,
    isTourActive,
    onAngleChange,
  });
  stateRef.current = {
    amplitude,
    phaseDeg,
    currentAngle,
    showHelix,
    showCosFloor,
    showSinWall,
    showProjections,
    highlightEulerPi,
    isTourActive,
    onAngleChange,
  };

  // Scene object references for fast zero-allocation updates
  const sceneObjsRef = useRef<{
    unitCircleRing: THREE.LineLoop | null;
    phasorLine: THREE.Mesh | null;
    cosLegLine: THREE.Mesh | null;
    sinLegLine: THREE.Mesh | null;
    circleTipDot: THREE.Mesh | null;
    angleArcLine: THREE.Line | null;
    helixGhostLine: THREE.Line | null;
    cosGhostLine: THREE.Line | null;
    sinGhostLine: THREE.Line | null;
    helixTube: THREE.Mesh | null;
    cosTube: THREE.Mesh | null;
    sinTube: THREE.Mesh | null;
    helixTipDot: THREE.Mesh | null;
    cosTipDot: THREE.Mesh | null;
    sinTipDot: THREE.Mesh | null;
    cosStemLine: THREE.Mesh | null;
    sinStemLine: THREE.Mesh | null;
    dashHelixToCos: THREE.Line | null;
    dashHelixToSin: THREE.Line | null;
    dashCircleToHelix: THREE.Line | null;
    piHighlightGroup: THREE.Group | null;
    piHelixDot: THREE.Mesh | null;
    piCosDot: THREE.Mesh | null;
    piSinDot: THREE.Mesh | null;
    piCosStem: THREE.Mesh | null;
    piDashToCircle: THREE.Line | null;
    piDashToCos: THREE.Line | null;
    piDashToSin: THREE.Line | null;
  }>({
    unitCircleRing: null,
    phasorLine: null,
    cosLegLine: null,
    sinLegLine: null,
    circleTipDot: null,
    angleArcLine: null,
    helixGhostLine: null,
    cosGhostLine: null,
    sinGhostLine: null,
    helixTube: null,
    cosTube: null,
    sinTube: null,
    helixTipDot: null,
    cosTipDot: null,
    sinTipDot: null,
    cosStemLine: null,
    sinStemLine: null,
    dashHelixToCos: null,
    dashHelixToSin: null,
    dashCircleToHelix: null,
    piHighlightGroup: null,
    piHelixDot: null,
    piCosDot: null,
    piSinDot: null,
    piCosStem: null,
    piDashToCircle: null,
    piDashToCos: null,
    piDashToSin: null,
  });

  const syncSphericalFromDesired = useCallback(() => {
    const offset = new THREE.Vector3().subVectors(
      cameraDesiredPosRef.current,
      cameraTargetRef.current
    );
    const radius = Math.max(6, offset.length());
    const phi = Math.acos(THREE.MathUtils.clamp(offset.y / radius, -0.999, 0.999));
    const theta = Math.atan2(offset.x, offset.z);
    sphericalRef.current = { radius, theta, phi };
  }, []);

  const applyPreset = useCallback(
    (preset: CameraPreset) => {
      setIsTourActive(false);
      setActivePreset(preset);
      cameraTransitionActiveRef.current = true;

      if (preset === 'iso') {
        cameraTargetRef.current.set(0.35, -0.35, Z_LEN * 0.44);
        cameraDesiredPosRef.current.set(-11.8, 7.2, 13.6);
      } else if (preset === 'front') {
        // Exact 00:00 Complex Plane face-on view (+Re right, +Im up)
        cameraTargetRef.current.set(0.22, -0.22, 0);
        cameraDesiredPosRef.current.set(0.22, -0.22, 18.8);
      } else if (preset === 'top') {
        // Looking straight down onto the cos(θ) floor plane
        cameraTargetRef.current.set(0, FLOOR_Y, Z_LEN * 0.5);
        cameraDesiredPosRef.current.set(-0.02, 17.5, Z_LEN * 0.5 + 0.02);
      } else if (preset === 'side') {
        // Looking horizontally across +X onto the sin(θ) vertical wall
        cameraTargetRef.current.set(WALL_X, 0, Z_LEN * 0.5);
        cameraDesiredPosRef.current.set(-16.5, 0.05, Z_LEN * 0.5);
      }
      syncSphericalFromDesired();
    },
    [syncSphericalFromDesired]
  );

  const handleStartVideoTour = useCallback(() => {
    onSetPlaying?.(false);
    tourStartRef.current = performance.now();
    setHighlightEulerPi(false);
    setIsTourActive(true);
    setActivePreset('front');
    cameraTargetRef.current.set(0.22, -0.22, 0);
    cameraDesiredPosRef.current.set(0.22, -0.22, 18.8);
    syncSphericalFromDesired();
    if (onAngleChange) onAngleChange(0);
  }, [onAngleChange, onSetPlaying, syncSphericalFromDesired]);

  const handleJumpToPi = useCallback(() => {
    setIsTourActive(false);
    setHighlightEulerPi((prev) => {
      const next = !prev;
      if (next) {
        onSetPlaying?.(false);
        onAngleChange?.(2 * Math.PI - 0.001);
      }
      return next;
    });
    applyPreset('iso');
  }, [applyPreset, onAngleChange, onSetPlaying]);

  // Helper to orient a unit-height cylinder between two 3D points without allocations
  const positionSegmentMesh = useCallback(
    (
      mesh: THREE.Mesh,
      x1: number,
      y1: number,
      z1: number,
      x2: number,
      y2: number,
      z2: number
    ) => {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const dz = z2 - z1;
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (len < 0.002) {
        mesh.visible = false;
        return;
      }
      mesh.visible = true;
      mesh.position.set((x1 + x2) * 0.5, (y1 + y2) * 0.5, (z1 + z2) * 0.5);
      mesh.scale.set(1, len, 1);
      _tangent.set(dx / len, dy / len, dz / len);
      mesh.quaternion.setFromUnitVectors(_upRef, _tangent);
    },
    []
  );

  // Helper to update a 2-point dashed line in-place
  const updateDashedLine = useCallback(
    (
      line: THREE.Line,
      x1: number,
      y1: number,
      z1: number,
      x2: number,
      y2: number,
      z2: number,
      visible: boolean
    ) => {
      line.visible = visible;
      if (!visible) return;
      const attr = line.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      arr[0] = x1;
      arr[1] = y1;
      arr[2] = z1;
      arr[3] = x2;
      arr[4] = y2;
      arr[5] = z2;
      attr.needsUpdate = true;
      line.computeLineDistances();
    },
    []
  );

  // Sync all 3D geometries to current angle / amplitude / phase
  const syncSceneGeometry = useCallback(
    (angleRad: number) => {
      const objs = sceneObjsRef.current;
      if (!objs.helixTube) return;

      const {
        amplitude: amp,
        phaseDeg: pDeg,
        showHelix: sHelix,
        showCosFloor: sCos,
        showSinWall: sSin,
        showProjections: sProj,
        highlightEulerPi: hiPi,
      } = stateRef.current;

      const phi0 = (pDeg * Math.PI) / 180;
      const radius = amp * R0;

      // Active sweep angle uMax ∈ [0, 2π]
      const wrappedAngle = ((angleRad % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      // When highlightEulerPi is active, keep full [0, 2π] curves drawn and placephasor at π
      const drawMax = hiPi ? 2 * Math.PI : wrappedAngle < 0.002 && angleRad > 0.1 ? 2 * Math.PI : wrappedAngle;
      const activeTheta = hiPi ? Math.PI : drawMax;

      const curTotalPhase = activeTheta + phi0;
      const re = radius * Math.cos(curTotalPhase);
      const im = radius * Math.sin(curTotalPhase);
      const zCur = (activeTheta / (2 * Math.PI)) * Z_LEN;

      // 1. Scale Unit Circle Ring
      if (objs.unitCircleRing) {
        objs.unitCircleRing.scale.set(amp, amp, 1);
      }

      // 2. Unit Circle Phasor & Right-Triangle Legs (cos θ blue horizontal, sin θ red vertical)
      if (objs.phasorLine) {
        positionSegmentMesh(objs.phasorLine, 0, 0, 0.005, re, im, 0.005);
      }
      if (objs.cosLegLine) {
        positionSegmentMesh(objs.cosLegLine, 0, 0, 0.003, re, 0, 0.003);
      }
      if (objs.sinLegLine) {
        positionSegmentMesh(objs.sinLegLine, re, 0, 0.003, re, im, 0.003);
      }
      if (objs.circleTipDot) {
        objs.circleTipDot.position.set(re, im, 0.008);
      }

      // 3. Angle Arc θ inside Unit Circle
      if (objs.angleArcLine) {
        const arcAttr = objs.angleArcLine.geometry.getAttribute('position') as THREE.BufferAttribute;
        const arcArr = arcAttr.array as Float32Array;
        const arcPts = 48;
        const arcR = Math.min(0.32 * R0, radius * 0.35);
        const startA = phi0;
        const sweepA = activeTheta;
        for (let i = 0; i <= arcPts; i++) {
          const a = startA + (i / arcPts) * sweepA;
          arcArr[i * 3] = arcR * Math.cos(a);
          arcArr[i * 3 + 1] = arcR * Math.sin(a);
          arcArr[i * 3 + 2] = 0.004;
        }
        arcAttr.needsUpdate = true;
        objs.angleArcLine.visible = sweepA > 0.03;
      }

      // 4. Ghost full-period reference curves (updated if amplitude/phase changed)
      const ghostPts = 128;
      if (objs.helixGhostLine && objs.cosGhostLine && objs.sinGhostLine) {
        const hArr = (objs.helixGhostLine.geometry.getAttribute('position') as THREE.BufferAttribute).array as Float32Array;
        const cArr = (objs.cosGhostLine.geometry.getAttribute('position') as THREE.BufferAttribute).array as Float32Array;
        const sArr = (objs.sinGhostLine.geometry.getAttribute('position') as THREE.BufferAttribute).array as Float32Array;

        for (let i = 0; i <= ghostPts; i++) {
          const u = (i / ghostPts) * 2 * Math.PI;
          const z = (u / (2 * Math.PI)) * Z_LEN;
          const gx = radius * Math.cos(u + phi0);
          const gy = radius * Math.sin(u + phi0);

          hArr[i * 3] = gx;
          hArr[i * 3 + 1] = gy;
          hArr[i * 3 + 2] = z;

          cArr[i * 3] = gx;
          cArr[i * 3 + 1] = FLOOR_Y;
          cArr[i * 3 + 2] = z;

          sArr[i * 3] = WALL_X;
          sArr[i * 3 + 1] = gy;
          sArr[i * 3 + 2] = z;
        }
        (objs.helixGhostLine.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
        (objs.cosGhostLine.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
        (objs.sinGhostLine.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;

        objs.helixGhostLine.visible = sHelix;
        objs.cosGhostLine.visible = sCos;
        objs.sinGhostLine.visible = sSin;
      }

      // 5. Progressive 3D Tubes: Green Helix (e^{iθ}), Blue Floor (cos θ), Red Wall (sin θ)
      const hasCurveLength = drawMax >= 0.015;

      if (objs.helixTube) {
        objs.helixTube.visible = sHelix && hasCurveLength;
        if (objs.helixTube.visible) {
          updateDynamicTubeGeometry(
            objs.helixTube.geometry,
            drawMax,
            0.032,
            TUBE_SEGMENTS,
            RADIAL_SEGMENTS,
            (u, out) => {
              out.set(
                radius * Math.cos(u + phi0),
                radius * Math.sin(u + phi0),
                (u / (2 * Math.PI)) * Z_LEN
              );
            }
          );
        }
      }

      if (objs.cosTube) {
        objs.cosTube.visible = sCos && hasCurveLength;
        if (objs.cosTube.visible) {
          updateDynamicTubeGeometry(
            objs.cosTube.geometry,
            drawMax,
            0.028,
            TUBE_SEGMENTS,
            RADIAL_SEGMENTS,
            (u, out) => {
              out.set(
                radius * Math.cos(u + phi0),
                FLOOR_Y,
                (u / (2 * Math.PI)) * Z_LEN
              );
            }
          );
        }
      }

      if (objs.sinTube) {
        objs.sinTube.visible = sSin && hasCurveLength;
        if (objs.sinTube.visible) {
          updateDynamicTubeGeometry(
            objs.sinTube.geometry,
            drawMax,
            0.028,
            TUBE_SEGMENTS,
            RADIAL_SEGMENTS,
            (u, out) => {
              out.set(
                WALL_X,
                radius * Math.sin(u + phi0),
                (u / (2 * Math.PI)) * Z_LEN
              );
            }
          );
        }
      }

      // 6. Active Tip Dots & Stems
      const tipTheta = hiPi ? 2 * Math.PI : activeTheta;
      const tipPhase = tipTheta + phi0;
      const tipRe = radius * Math.cos(tipPhase);
      const tipIm = radius * Math.sin(tipPhase);
      const tipZ = (tipTheta / (2 * Math.PI)) * Z_LEN;

      if (objs.helixTipDot) {
        objs.helixTipDot.position.set(tipRe, tipIm, tipZ);
        objs.helixTipDot.visible = sHelix && !hiPi;
      }
      if (objs.cosTipDot) {
        objs.cosTipDot.position.set(tipRe, FLOOR_Y, tipZ);
        objs.cosTipDot.visible = sCos && !hiPi;
      }
      if (objs.sinTipDot) {
        objs.sinTipDot.position.set(WALL_X, tipIm, tipZ);
        objs.sinTipDot.visible = sSin && !hiPi;
      }
      if (objs.cosStemLine) {
        if (sCos && !hiPi) {
          positionSegmentMesh(objs.cosStemLine, 0, FLOOR_Y, tipZ, tipRe, FLOOR_Y, tipZ);
        } else {
          objs.cosStemLine.visible = false;
        }
      }
      if (objs.sinStemLine) {
        if (sSin && !hiPi) {
          positionSegmentMesh(objs.sinStemLine, WALL_X, 0, tipZ, WALL_X, tipIm, tipZ);
        } else {
          objs.sinStemLine.visible = false;
        }
      }

      // 7. Dashed Orthogonal Projection Lines at Active Sweep Tip
      if (objs.dashHelixToCos) {
        updateDashedLine(
          objs.dashHelixToCos,
          tipRe,
          tipIm,
          tipZ,
          tipRe,
          FLOOR_Y,
          tipZ,
          sProj && sCos && !hiPi
        );
      }
      if (objs.dashHelixToSin) {
        updateDashedLine(
          objs.dashHelixToSin,
          tipRe,
          tipIm,
          tipZ,
          WALL_X,
          tipIm,
          tipZ,
          sProj && sSin && !hiPi
        );
      }
      if (objs.dashCircleToHelix) {
        updateDashedLine(
          objs.dashCircleToHelix,
          tipRe,
          tipIm,
          0,
          tipRe,
          tipIm,
          tipZ,
          sProj && sHelix && !hiPi && tipZ > 0.04
        );
      }

      // 8. Special θ = π (e^{iπ} + 1 = 0) Highlight Group (exact finale of the video)
      if (objs.piHighlightGroup) {
        const showPi = hiPi;
        objs.piHighlightGroup.visible = showPi;
        if (showPi) {
          const zPi = 0.5 * Z_LEN;
          const rePi = radius * Math.cos(Math.PI + phi0);
          const imPi = radius * Math.sin(Math.PI + phi0);

          objs.piHelixDot?.position.set(rePi, imPi, zPi);
          objs.piCosDot?.position.set(rePi, FLOOR_Y, zPi);
          objs.piSinDot?.position.set(WALL_X, imPi, zPi);
          if (objs.piCosStem) {
            positionSegmentMesh(objs.piCosStem, 0, FLOOR_Y, zPi, rePi, FLOOR_Y, zPi);
          }
          if (objs.piDashToCircle) {
            updateDashedLine(objs.piDashToCircle, rePi, imPi, 0, rePi, imPi, zPi, true);
          }
          if (objs.piDashToCos) {
            updateDashedLine(objs.piDashToCos, rePi, imPi, zPi, rePi, FLOOR_Y, zPi, true);
          }
          if (objs.piDashToSin) {
            updateDashedLine(objs.piDashToSin, rePi, imPi, zPi, WALL_X, imPi, zPi, true);
          }
        }
      }
    },
    [positionSegmentMesh, updateDashedLine]
  );

  // Initialize WebGL Scene ONCE (stable ref container lifecycle)
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 560;

    // 1. Software WebGL detection (probe freed immediately)
    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    // 2. Scene & Low-FOV Perspective Camera (telephoto perspective matching Manim 3D)
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(COL_BG);
    scene.fog = new THREE.FogExp2(COL_BG, 0.006);

    const camera = new THREE.PerspectiveCamera(22, width / height, 0.1, 120);
    camera.position.copy(cameraDesiredPosRef.current);
    camera.lookAt(cameraTargetRef.current);

    // 3. Renderer & Color Pipeline
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // 4. Studio Environment Map & Warm/Cool Lighting Rig
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xf1efe8, 1.35);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffcf5, 1.15);
    keyLight.position.set(-8, 14, 12);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xeef2ff, 0.65);
    rimLight.position.set(10, -4, -8);
    scene.add(rimLight);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const disposables: { dispose: () => void }[] = [envTex];
    const root = new THREE.Group();
    scene.add(root);

    // Helper for crisp static 3D lines
    const makeStaticLine = (pts: number[], color: number, opacity = 1.0) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const mat = new THREE.LineBasicMaterial({
        color,
        transparent: opacity < 1,
        opacity,
      });
      disposables.push(geo, mat);
      const line = new THREE.Line(geo, mat);
      root.add(line);
      return line;
    };

    const makeDynamicDashedLine = (color: number, opacity = 0.72) => {
      const geo = new THREE.BufferGeometry();
      const attr = new THREE.BufferAttribute(new Float32Array(6), 3);
      attr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', attr);
      const mat = new THREE.LineDashedMaterial({
        color,
        dashSize: 0.11,
        gapSize: 0.08,
        transparent: true,
        opacity,
      });
      disposables.push(geo, mat);
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      root.add(line);
      return line;
    };

    // =========================================================================
    // A. FRONT COMPLEX PLANE (Z = 0): Unit Circle, Axes, Ticks, Labels
    // =========================================================================
    const axisExtent = R0 * 1.24;
    // Re axis (horizontal X) & Im axis (vertical Y)
    makeStaticLine([-axisExtent, 0, 0, axisExtent, 0, 0], COL_AXIS, 0.9);
    makeStaticLine([0, -axisExtent, 0, 0, axisExtent, 0], COL_AXIS, 0.9);

    // Tick marks at ±1 on Re and Im
    const tickHalf = 0.055;
    makeStaticLine([-R0, -tickHalf, 0, -R0, tickHalf, 0], COL_AXIS, 0.95);
    makeStaticLine([R0, -tickHalf, 0, R0, tickHalf, 0], COL_AXIS, 0.95);
    makeStaticLine([-tickHalf, -R0, 0, tickHalf, -R0, 0], COL_AXIS, 0.95);
    makeStaticLine([-tickHalf, R0, 0, tickHalf, R0, 0], COL_AXIS, 0.95);

    // Subtle fixed unit reference circle (radius = R0) + scalable amplitude circle
    const circlePtsCount = 96;
    const unitCirclePts: number[] = [];
    for (let i = 0; i < circlePtsCount; i++) {
      const a = (i / circlePtsCount) * Math.PI * 2;
      unitCirclePts.push(R0 * Math.cos(a), R0 * Math.sin(a), 0);
    }
    const unitCircleGeo = new THREE.BufferGeometry();
    unitCircleGeo.setAttribute('position', new THREE.Float32BufferAttribute(unitCirclePts, 3));
    const unitCircleMat = new THREE.LineBasicMaterial({ color: COL_CIRCLE, transparent: true, opacity: 0.95 });
    disposables.push(unitCircleGeo, unitCircleMat);
    const unitCircleRing = new THREE.LineLoop(unitCircleGeo, unitCircleMat);
    root.add(unitCircleRing);
    sceneObjsRef.current.unitCircleRing = unitCircleRing;

    // Small origin center dot
    const originDotGeo = new THREE.SphereGeometry(0.032, 16, 16);
    const originDotMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });
    disposables.push(originDotGeo, originDotMat);
    const originDot = new THREE.Mesh(originDotGeo, originDotMat);
    originDot.position.set(0, 0, 0.01);
    root.add(originDot);

    // Angle Arc θ inside circle
    const arcGeo = new THREE.BufferGeometry();
    const arcAttr = new THREE.BufferAttribute(new Float32Array((48 + 1) * 3), 3);
    arcAttr.setUsage(THREE.DynamicDrawUsage);
    arcGeo.setAttribute('position', arcAttr);
    const arcMat = new THREE.LineBasicMaterial({ color: COL_EULER_GREEN });
    disposables.push(arcGeo, arcMat);
    const angleArcLine = new THREE.Line(arcGeo, arcMat);
    angleArcLine.frustumCulled = false;
    root.add(angleArcLine);
    sceneObjsRef.current.angleArcLine = angleArcLine;

    // Unit-height cylinder geometry shared by dynamic straight segments
    const segCylGeo = new THREE.CylinderGeometry(1, 1, 1, 12);
    disposables.push(segCylGeo);

    const makeSegmentMesh = (color: number, radius: number) => {
      const g = new THREE.CylinderGeometry(radius, radius, 1, 12);
      const m = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.35,
        metalness: 0.1,
      });
      disposables.push(g, m);
      const mesh = new THREE.Mesh(g, m);
      mesh.frustumCulled = false;
      root.add(mesh);
      return mesh;
    };

    sceneObjsRef.current.phasorLine = makeSegmentMesh(COL_EULER_GREEN, 0.026);
    sceneObjsRef.current.cosLegLine = makeSegmentMesh(COL_COS_BLUE, 0.02);
    sceneObjsRef.current.sinLegLine = makeSegmentMesh(COL_SIN_RED, 0.02);
    sceneObjsRef.current.cosStemLine = makeSegmentMesh(COL_COS_BLUE, 0.016);
    sceneObjsRef.current.sinStemLine = makeSegmentMesh(COL_SIN_RED, 0.016);

    const dotSphereGeo = new THREE.SphereGeometry(0.068, 24, 24);
    disposables.push(dotSphereGeo);

    const makeDotMesh = (color: number) => {
      const m = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.25,
        metalness: 0.15,
      });
      disposables.push(m);
      const mesh = new THREE.Mesh(dotSphereGeo, m);
      mesh.frustumCulled = false;
      root.add(mesh);
      return mesh;
    };

    sceneObjsRef.current.circleTipDot = makeDotMesh(COL_EULER_GREEN);
    sceneObjsRef.current.helixTipDot = makeDotMesh(COL_EULER_GREEN);
    sceneObjsRef.current.cosTipDot = makeDotMesh(COL_COS_BLUE);
    sceneObjsRef.current.sinTipDot = makeDotMesh(COL_SIN_RED);

    // =========================================================================
    // B. BACK-RIGHT SINE WALL (X = WALL_X) & BOTTOM COSINE FLOOR (Y = FLOOR_Y)
    // =========================================================================
    // Subtle translucent wall plane
    const wallPlaneGeo = new THREE.PlaneGeometry(Z_LEN, R0 * 2);
    const planeBackingMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    disposables.push(wallPlaneGeo, planeBackingMat);
    const wallPlane = new THREE.Mesh(wallPlaneGeo, planeBackingMat);
    wallPlane.rotation.y = Math.PI / 2;
    wallPlane.position.set(WALL_X, 0, Z_LEN * 0.5);
    root.add(wallPlane);

    // Sine Wall Axes & Subtle Grid
    makeStaticLine([WALL_X, -R0 * 1.08, 0, WALL_X, R0 * 1.08, 0], COL_AXIS, 0.85);
    makeStaticLine([WALL_X, 0, 0, WALL_X, 0, Z_LEN + 0.28], COL_AXIS, 0.85);
    makeStaticLine([WALL_X, R0, 0, WALL_X, R0, Z_LEN], COL_GRID, 0.8);
    makeStaticLine([WALL_X, -R0, 0, WALL_X, -R0, Z_LEN], COL_GRID, 0.8);
    makeStaticLine([WALL_X, -R0, Z_LEN * 0.5, WALL_X, R0, Z_LEN * 0.5], COL_GRID, 0.8);
    makeStaticLine([WALL_X, -R0, Z_LEN, WALL_X, R0, Z_LEN], COL_GRID, 0.8);

    // Subtle translucent floor plane
    const floorPlaneGeo = new THREE.PlaneGeometry(R0 * 2, Z_LEN);
    disposables.push(floorPlaneGeo);
    const floorPlane = new THREE.Mesh(floorPlaneGeo, planeBackingMat);
    floorPlane.rotation.x = -Math.PI / 2;
    floorPlane.position.set(0, FLOOR_Y, Z_LEN * 0.5);
    root.add(floorPlane);

    // Cosine Floor Axes & Subtle Grid
    makeStaticLine([-R0 * 1.08, FLOOR_Y, 0, R0 * 1.08, FLOOR_Y, 0], COL_AXIS, 0.85);
    makeStaticLine([0, FLOOR_Y, 0, 0, FLOOR_Y, Z_LEN + 0.28], COL_AXIS, 0.85);
    makeStaticLine([-R0, FLOOR_Y, 0, -R0, FLOOR_Y, Z_LEN], COL_GRID, 0.8);
    makeStaticLine([R0, FLOOR_Y, 0, R0, FLOOR_Y, Z_LEN], COL_GRID, 0.8);
    makeStaticLine([-R0, FLOOR_Y, Z_LEN * 0.5, R0, FLOOR_Y, Z_LEN * 0.5], COL_GRID, 0.8);
    makeStaticLine([-R0, FLOOR_Y, Z_LEN, R0, FLOOR_Y, Z_LEN], COL_GRID, 0.8);

    // =========================================================================
    // C. GHOST FULL-PERIOD CURVES & PROGRESSIVE 3D TUBES
    // =========================================================================
    const makeGhostLine = () => {
      const g = new THREE.BufferGeometry();
      const a = new THREE.BufferAttribute(new Float32Array((128 + 1) * 3), 3);
      a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('position', a);
      const m = new THREE.LineBasicMaterial({ color: COL_GHOST, transparent: true, opacity: 0.85 });
      disposables.push(g, m);
      const l = new THREE.Line(g, m);
      l.frustumCulled = false;
      root.add(l);
      return l;
    };

    sceneObjsRef.current.helixGhostLine = makeGhostLine();
    sceneObjsRef.current.cosGhostLine = makeGhostLine();
    sceneObjsRef.current.sinGhostLine = makeGhostLine();

    const makeCurveTubeMesh = (color: number) => {
      const geo = createDynamicTubeGeometry(TUBE_SEGMENTS, RADIAL_SEGMENTS);
      const mat = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.32,
        metalness: 0.12,
      });
      disposables.push(geo, mat);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      root.add(mesh);
      return mesh;
    };

    sceneObjsRef.current.helixTube = makeCurveTubeMesh(COL_EULER_GREEN);
    sceneObjsRef.current.cosTube = makeCurveTubeMesh(COL_COS_BLUE);
    sceneObjsRef.current.sinTube = makeCurveTubeMesh(COL_SIN_RED);

    // =========================================================================
    // D. DASHED PROJECTION LINES & θ = π EULER'S IDENTITY GROUP
    // =========================================================================
    sceneObjsRef.current.dashHelixToCos = makeDynamicDashedLine(0x7c8aa6, 0.72);
    sceneObjsRef.current.dashHelixToSin = makeDynamicDashedLine(0xb88488, 0.72);
    sceneObjsRef.current.dashCircleToHelix = makeDynamicDashedLine(0x7d998c, 0.65);

    const piGroup = new THREE.Group();
    root.add(piGroup);
    sceneObjsRef.current.piHighlightGroup = piGroup;

    const addPiDot = (color: number) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness: 0.25, metalness: 0.15 });
      disposables.push(m);
      const mesh = new THREE.Mesh(dotSphereGeo, m);
      piGroup.add(mesh);
      return mesh;
    };
    sceneObjsRef.current.piHelixDot = addPiDot(COL_EULER_GREEN);
    sceneObjsRef.current.piCosDot = addPiDot(COL_COS_BLUE);
    sceneObjsRef.current.piSinDot = addPiDot(COL_SIN_RED);

    const piCosStemGeo = new THREE.CylinderGeometry(0.018, 0.018, 1, 12);
    const piCosStemMat = new THREE.MeshStandardMaterial({ color: COL_COS_BLUE, roughness: 0.35 });
    disposables.push(piCosStemGeo, piCosStemMat);
    const piCosStem = new THREE.Mesh(piCosStemGeo, piCosStemMat);
    piGroup.add(piCosStem);
    sceneObjsRef.current.piCosStem = piCosStem;

    const makePiDash = (color: number) => {
      const geo = new THREE.BufferGeometry();
      const attr = new THREE.BufferAttribute(new Float32Array(6), 3);
      attr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', attr);
      const mat = new THREE.LineDashedMaterial({
        color,
        dashSize: 0.12,
        gapSize: 0.09,
        transparent: true,
        opacity: 0.85,
      });
      disposables.push(geo, mat);
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      piGroup.add(line);
      return line;
    };
    sceneObjsRef.current.piDashToCircle = makePiDash(0x64748b);
    sceneObjsRef.current.piDashToCos = makePiDash(0x64748b);
    sceneObjsRef.current.piDashToSin = makePiDash(0x64748b);

    // =========================================================================
    // E. 3D LABELS (Exact Typography & Positions from Video)
    // =========================================================================
    const addLabel = (
      txt: string,
      color: string,
      x: number,
      y: number,
      z: number,
      opts?: { fontSize?: number; fontWeight?: string; scale?: number }
    ) => {
      const sp = createTextSprite(txt, color, maxAniso, opts);
      sp.position.set(x, y, z);
      disposables.push(sp.material.map!, sp.material);
      root.add(sp);
    };

    // Front Complex Circle Labels
    addLabel('Im', '#1e293b', 0, axisExtent + 0.24, 0, { fontSize: 52, scale: 0.48 });
    addLabel('Re', '#1e293b', axisExtent + 0.22, 0.14, 0, { fontSize: 52, scale: 0.48 });
    addLabel('1', '#334155', -0.18, R0 + 0.02, 0, { fontSize: 48, scale: 0.42 });
    addLabel('−1', '#334155', -0.22, -R0 - 0.02, 0, { fontSize: 48, scale: 0.42 });
    addLabel('1', '#334155', R0, -0.22, 0, { fontSize: 48, scale: 0.42 });
    addLabel('−1', '#334155', -R0 - 0.02, -0.22, 0, { fontSize: 48, scale: 0.42 });

    // Back-Right Sine Wall Labels
    addLabel('sin θ', '#ba4349', WALL_X, R0 * 0.56, Z_LEN * 0.64, {
      fontSize: 58,
      fontWeight: '600',
      scale: 0.62,
    });
    addLabel('1', '#334155', WALL_X, R0 + 0.06, -0.16, { fontSize: 46, scale: 0.42 });
    addLabel('0', '#334155', WALL_X, -0.16, 0.06, { fontSize: 46, scale: 0.42 });
    addLabel('−1', '#334155', WALL_X, -R0 + 0.04, -0.2, { fontSize: 46, scale: 0.42 });
    addLabel('π', '#334155', WALL_X, -0.2, Z_LEN * 0.5, { fontSize: 48, scale: 0.44 });
    addLabel('2π', '#334155', WALL_X, -0.2, Z_LEN, { fontSize: 48, scale: 0.44 });
    addLabel('θ', '#64748b', WALL_X, 0.02, Z_LEN + 0.46, { fontSize: 52, scale: 0.48 });

    // Bottom Cosine Floor Labels
    addLabel('cos θ', '#3b5ba5', -R0 * 0.92, FLOOR_Y - 0.08, Z_LEN * 0.62, {
      fontSize: 58,
      fontWeight: '600',
      scale: 0.62,
    });
    addLabel('1', '#334155', R0 + 0.04, FLOOR_Y + 0.14, -0.12, { fontSize: 46, scale: 0.42 });
    addLabel('0', '#334155', -0.06, FLOOR_Y - 0.06, -0.22, { fontSize: 46, scale: 0.42 });
    addLabel('−1', '#334155', -R0 - 0.22, FLOOR_Y - 0.04, -0.05, { fontSize: 46, scale: 0.42 });
    addLabel('π', '#334155', -0.2, FLOOR_Y, Z_LEN * 0.5, { fontSize: 48, scale: 0.44 });
    addLabel('2π', '#334155', -0.22, FLOOR_Y, Z_LEN, { fontSize: 48, scale: 0.44 });
    addLabel('θ', '#64748b', 0, FLOOR_Y, Z_LEN + 0.48, { fontSize: 52, scale: 0.48 });

    // Initial geometry build & shader pre-warm
    syncSceneGeometry(stateRef.current.currentAngle);
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // =========================================================================
    // F. POINTER ORBIT / ZOOM INTERACTION
    // =========================================================================
    const domElement = renderer.domElement;

    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      isDraggingRef.current = true;
      cameraTransitionActiveRef.current = false;
      setIsTourActive(false);
      const clientX = 'touches' in e ? e.touches[0]!.clientX : e.clientX;
      const clientY = 'touches' in e ? e.touches[0]!.clientY : e.clientY;
      prevPointerRef.current = { x: clientX, y: clientY };
    };

    const onPointerMove = (e: MouseEvent | TouchEvent) => {
      if (!isDraggingRef.current) return;
      const clientX = 'touches' in e ? e.touches[0]!.clientX : e.clientX;
      const clientY = 'touches' in e ? e.touches[0]!.clientY : e.clientY;
      const dx = clientX - prevPointerRef.current.x;
      const dy = clientY - prevPointerRef.current.y;
      prevPointerRef.current = { x: clientX, y: clientY };

      sphericalRef.current.theta -= dx * 0.0065;
      sphericalRef.current.phi = THREE.MathUtils.clamp(
        sphericalRef.current.phi - dy * 0.0065,
        0.08,
        Math.PI - 0.08
      );

      const { radius: r, phi: p, theta: t } = sphericalRef.current;
      cameraDesiredPosRef.current.set(
        cameraTargetRef.current.x + r * Math.sin(p) * Math.sin(t),
        cameraTargetRef.current.y + r * Math.cos(p),
        cameraTargetRef.current.z + r * Math.sin(p) * Math.cos(t)
      );
    };

    const onPointerUp = () => {
      isDraggingRef.current = false;
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      cameraTransitionActiveRef.current = false;
      sphericalRef.current.radius = THREE.MathUtils.clamp(
        sphericalRef.current.radius + e.deltaY * 0.014,
        8.5,
        30.0
      );
      const { radius: r, phi: p, theta: t } = sphericalRef.current;
      cameraDesiredPosRef.current.set(
        cameraTargetRef.current.x + r * Math.sin(p) * Math.sin(t),
        cameraTargetRef.current.y + r * Math.cos(p),
        cameraTargetRef.current.z + r * Math.sin(p) * Math.cos(t)
      );
    };

    domElement.addEventListener('mousedown', onPointerDown);
    domElement.addEventListener('touchstart', onPointerDown, { passive: true });
    window.addEventListener('mousemove', onPointerMove);
    window.addEventListener('touchmove', onPointerMove, { passive: true });
    window.addEventListener('mouseup', onPointerUp);
    window.addEventListener('touchend', onPointerUp);
    domElement.addEventListener('wheel', onWheel, { passive: false });

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 560;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    // =========================================================================
    // G. SOFTWARE-WEBGL PACED RENDER LOOP
    // =========================================================================
    let frameId = 0;
    let lastTime = performance.now();
    const lookTarget = cameraTargetRef.current.clone();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    }

    function tick() {
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      // Advance optional 10-second Video Choreography Tour
      if (stateRef.current.isTourActive) {
        const elapsed = (now - tourStartRef.current) / 1000;
        if (elapsed <= 1.2) {
          // Stage 1: Front Complex Plane start (0 -> 0.18 * 2π)
          const p = elapsed / 1.2;
          const ang = p * 0.18 * Math.PI * 2;
          stateRef.current.onAngleChange?.(ang);
          cameraTargetRef.current.set(0.22, -0.22, 0);
          cameraDesiredPosRef.current.set(0.22, -0.22, 18.8);
        } else if (elapsed <= 3.4) {
          // Stage 2: Smoothly orbit into 3D Euler Isometric View while sweeping
          const p = (elapsed - 1.2) / 2.2;
          const smooth = p * p * (3 - 2 * p);
          const ang = (0.18 + p * 0.34) * Math.PI * 2;
          stateRef.current.onAngleChange?.(ang);
          cameraTargetRef.current.set(
            THREE.MathUtils.lerp(0.22, 0.35, smooth),
            THREE.MathUtils.lerp(-0.22, -0.35, smooth),
            THREE.MathUtils.lerp(0, Z_LEN * 0.44, smooth)
          );
          cameraDesiredPosRef.current.set(
            THREE.MathUtils.lerp(0.22, -11.8, smooth),
            THREE.MathUtils.lerp(-0.22, 7.2, smooth),
            THREE.MathUtils.lerp(18.8, 13.6, smooth)
          );
          if (p > 0.5) setActivePreset('iso');
        } else if (elapsed <= 7.8) {
          // Stage 3: Complete full [0, 2π] sweep in 3D view
          const p = (elapsed - 3.4) / 4.4;
          const ang = Math.min(2 * Math.PI - 0.001, (0.52 + p * 0.48) * Math.PI * 2);
          stateRef.current.onAngleChange?.(ang);
          cameraTargetRef.current.set(0.35, -0.35, Z_LEN * 0.44);
          cameraDesiredPosRef.current.set(-11.8, 7.2, 13.6);
        } else {
          // Stage 4: Finale — highlight θ = π (e^{iπ} + 1 = 0)
          stateRef.current.onAngleChange?.(2 * Math.PI - 0.001);
          setHighlightEulerPi(true);
          setIsTourActive(false);
          syncSphericalFromDesired();
        }
      }

      // Smooth exponential camera damping
      const lambda = isSoftwareGl ? 24 : 9;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, cameraDesiredPosRef.current.x, lambda, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, cameraDesiredPosRef.current.y, lambda, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, cameraDesiredPosRef.current.z, lambda, dt);

      lookTarget.x = THREE.MathUtils.damp(lookTarget.x, cameraTargetRef.current.x, lambda, dt);
      lookTarget.y = THREE.MathUtils.damp(lookTarget.y, cameraTargetRef.current.y, lambda, dt);
      lookTarget.z = THREE.MathUtils.damp(lookTarget.z, cameraTargetRef.current.z, lambda, dt);
      camera.lookAt(lookTarget);

      syncSceneGeometry(stateRef.current.currentAngle);
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    frameId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      domElement.removeEventListener('mousedown', onPointerDown);
      domElement.removeEventListener('touchstart', onPointerDown);
      window.removeEventListener('mousemove', onPointerMove);
      window.removeEventListener('touchmove', onPointerMove);
      window.removeEventListener('mouseup', onPointerUp);
      window.removeEventListener('touchend', onPointerUp);
      domElement.removeEventListener('wheel', onWheel);

      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      container.innerHTML = '';
    };
  }, [syncSceneGeometry, syncSphericalFromDesired]);

  // Derived live numeric values for UI readouts
  const wrappedTheta = ((currentAngle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const displayTheta = highlightEulerPi ? Math.PI : wrappedTheta;
  const totalPhase = displayTheta + (phaseDeg * Math.PI) / 180;
  const cosVal = amplitude * Math.cos(totalPhase);
  const sinVal = amplitude * Math.sin(totalPhase);
  const isNearPi = highlightEulerPi || Math.abs(displayTheta - Math.PI) < 0.14;

  return (
    <div className="relative w-full rounded-xl overflow-hidden border border-[var(--border)] bg-slate-50 shadow-[var(--shadow-sm)]">
      {/* Dedicated Empty WebGL Mount Container */}
      <div
        ref={mountRef}
        style={{ height: `${canvasHeight}px` }}
        className="w-full cursor-grab active:cursor-grabbing select-none bg-[#F8FAFC]"
        title="Drag to orbit in 3D · Scroll to zoom"
      />

      {/* Top-Center Formula Header */}
      <div className="absolute top-4 left-4 right-4 flex items-start justify-between pointer-events-none z-10">
        <div className="hidden sm:flex items-center gap-2 text-xs font-mono tabular-nums text-[var(--muted)] bg-[var(--panel)]/95 border border-[var(--border)] px-3 py-1.5 rounded-lg pointer-events-auto">
          <span>θ = {displayTheta.toFixed(2)} rad</span>
          <span aria-hidden="true">·</span>
          <span className="text-[#2563EB] font-semibold">cos = {cosVal.toFixed(2)}</span>
          <span aria-hidden="true">·</span>
          <span className="text-[#BA4349] font-semibold">sin = {sinVal.toFixed(2)}</span>
        </div>

        <div className="mx-auto text-center select-none px-4 py-1 rounded-xl bg-white/90 border border-slate-200/80">
          <h3 className="text-lg sm:text-2xl font-extrabold tracking-[0.06em] text-slate-900">
            EULER&apos;S FORMULA
          </h3>
          <div className="mt-0.5 text-base sm:text-xl font-medium tracking-wide flex items-center justify-center gap-1.5">
            {amplitude !== 1 && (
              <span className="text-slate-900 tabular-nums">{amplitude.toFixed(2)}</span>
            )}
            <span className="text-[#0369A1] font-semibold">
              e<sup className="text-xs sm:text-sm">iθ</sup>
            </span>
            <span className="text-slate-900">=</span>
            <span className="text-[#2563EB] font-semibold">cos θ</span>
            <span className="text-slate-900">+</span>
            <span className="text-[#BA4349] font-semibold">i sin θ</span>
          </div>
        </div>

        {/* Quiet Viewport Height Controls */}
        <div className="hidden sm:flex items-center gap-1 bg-[var(--panel)]/95 border border-[var(--border)] px-2 py-1 rounded-lg pointer-events-auto">
          <button
            type="button"
            onClick={() => setCanvasHeight((h) => Math.max(400, h - 70))}
            disabled={canvasHeight <= 400}
            className="w-6 h-6 rounded hover:bg-[var(--raised)] text-[var(--ink)] flex items-center justify-center transition-colors disabled:opacity-40 cursor-pointer"
            title="Decrease 3D viewport height"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono tabular-nums text-[11px] text-[var(--muted)] px-1 whitespace-nowrap">
            {canvasHeight}px
          </span>
          <button
            type="button"
            onClick={() => setCanvasHeight((h) => Math.min(780, h + 70))}
            disabled={canvasHeight >= 780}
            className="w-6 h-6 rounded hover:bg-[var(--raised)] text-[var(--ink)] flex items-center justify-center transition-colors disabled:opacity-40 cursor-pointer"
            title="Increase 3D viewport height"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Euler's Identity Callout at θ = π */}
      {isNearPi && Math.abs(phaseDeg) < 1 && Math.abs(amplitude - 1) < 0.05 && (
        <div
          className={`absolute left-1/2 -translate-x-1/2 pointer-events-none z-10 transition-all duration-200 ${
            isDockCollapsed ? 'bottom-12' : 'bottom-36 sm:bottom-32'
          }`}
        >
          <div className="px-4 py-1.5 rounded-xl bg-white/95 border border-slate-200 shadow-xs text-base sm:text-xl font-semibold tracking-wide whitespace-nowrap">
            <span className="text-[#0369A1]">
              e<sup className="text-xs sm:text-sm">iπ</sup>
            </span>
            <span className="text-slate-900"> + 1 = 0</span>
          </div>
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 w-[min(920px,94vw)] flex flex-col items-center pointer-events-none z-10">
        <button
          type="button"
          onClick={() => setIsDockCollapsed(!isDockCollapsed)}
          className="pointer-events-auto mb-1.5 px-3 py-1 rounded-lg bg-[var(--panel)]/95 border border-[var(--border)] text-[var(--muted)] hover:text-[var(--ink)] text-xs font-medium flex items-center gap-1.5 shadow-2xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isDockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>{isDockCollapsed ? 'Show Controls' : 'Hide Controls'}</span>
        </button>

        <div
          className={`pointer-events-auto w-full bg-[var(--panel)]/95 border border-[var(--border)] rounded-xl p-3 shadow-md transition-all duration-200 space-y-2.5 ${
            isDockCollapsed
              ? 'opacity-0 translate-y-6 pointer-events-none hidden'
              : 'opacity-100 translate-y-0'
          }`}
        >
          {/* Row 1: Playback, Replay Tour, Angle Scrubber, Camera Viewpoints */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-1.5">
              {onTogglePlay && (
                <button
                  type="button"
                  onClick={() => {
                    setIsTourActive(false);
                    setHighlightEulerPi(false);
                    onTogglePlay();
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--action)] hover:opacity-90 text-[var(--on-action)] text-xs font-semibold transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                  <span>{isRunning ? 'Pause' : 'Play Sweep'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleStartVideoTour}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors border whitespace-nowrap shrink-0 cursor-pointer ${
                  isTourActive
                    ? 'bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]'
                    : 'bg-[var(--raised)] hover:opacity-90 text-[var(--ink)] border-[var(--border)]'
                }`}
                title="Replay the Front Complex Plane → 3D Helix Orbit → e^{iπ} + 1 = 0 sequence"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Replay 3D Tour</span>
              </button>

              <button
                type="button"
                onClick={handleJumpToPi}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors border whitespace-nowrap shrink-0 cursor-pointer ${
                  highlightEulerPi
                    ? 'bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]'
                    : 'bg-[var(--raised)] hover:opacity-90 text-[var(--action)] border-[var(--border)]'
                }`}
                title="Highlight θ = π where e^{iπ} + 1 = 0"
              >
                e<sup className="text-[10px]">iπ</sup> + 1 = 0
              </button>

              {onResetAngle && (
                <button
                  type="button"
                  onClick={() => {
                    setIsTourActive(false);
                    setHighlightEulerPi(false);
                    onResetAngle();
                  }}
                  className="p-1.5 rounded-lg border border-[var(--border)] bg-[var(--raised)] text-[var(--ink)] hover:opacity-90 transition-colors shrink-0 cursor-pointer"
                  title="Reset θ to 0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Camera Viewpoint Segmented Control */}
            <div className="flex items-center gap-1 p-1 bg-[var(--raised)] rounded-lg border border-[var(--border)] overflow-x-auto">
              <button
                type="button"
                onClick={() => applyPreset('iso')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activePreset === 'iso'
                    ? 'bg-[var(--panel)] text-[var(--ink)] shadow-2xs font-semibold'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                <Rotate3D className="w-3.5 h-3.5" />
                <span>3D Euler</span>
              </button>
              <button
                type="button"
                onClick={() => applyPreset('front')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activePreset === 'front'
                    ? 'bg-[var(--panel)] text-[var(--ink)] shadow-2xs font-semibold'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Complex Circle</span>
              </button>
              <button
                type="button"
                onClick={() => applyPreset('top')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activePreset === 'top'
                    ? 'bg-[#2563EB] text-white shadow-2xs font-semibold'
                    : 'text-[#2563EB] hover:bg-[var(--panel)]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Top (cos θ)</span>
              </button>
              <button
                type="button"
                onClick={() => applyPreset('side')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activePreset === 'side'
                    ? 'bg-[#BA4349] text-white shadow-2xs font-semibold'
                    : 'text-[#BA4349] hover:bg-[var(--panel)]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Side (sin θ)</span>
              </button>
            </div>
          </div>

          {/* Row 2: Angle θ Scrubber & Layer Visibility Toggles */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border)]">
            {onAngleChange && (
              <div className="flex items-center gap-2.5 flex-1 min-w-[220px]">
                <span className="text-xs font-medium text-[var(--muted)] whitespace-nowrap shrink-0">
                  Angle θ:
                </span>
                <input
                  type="range"
                  min="0"
                  max={2 * Math.PI}
                  step="0.01"
                  value={displayTheta}
                  onChange={(e) => {
                    onSetPlaying?.(false);
                    setIsTourActive(false);
                    setHighlightEulerPi(false);
                    onAngleChange(parseFloat(e.target.value));
                  }}
                  className="studio-slider"
                />
                <span className="font-mono tabular-nums text-xs font-semibold text-[var(--ink)] w-16 text-right whitespace-nowrap shrink-0">
                  {(displayTheta / Math.PI).toFixed(2)}π
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowHelix(!showHelix)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors border whitespace-nowrap shrink-0 cursor-pointer ${
                  showHelix
                    ? 'bg-[var(--action)] text-[var(--on-action)] border-[var(--action)] font-semibold'
                    : 'bg-[var(--raised)] text-[var(--muted)] border-[var(--border)]'
                }`}
              >
                3D Helix (e<sup className="text-[10px]">iθ</sup>)
              </button>
              <button
                type="button"
                onClick={() => setShowCosFloor(!showCosFloor)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors border whitespace-nowrap shrink-0 cursor-pointer ${
                  showCosFloor
                    ? 'bg-[#2563EB]/15 text-[#2563EB] border-[#2563EB]/40 font-semibold'
                    : 'bg-[var(--raised)] text-[var(--muted)] border-[var(--border)]'
                }`}
              >
                Floor (cos θ)
              </button>
              <button
                type="button"
                onClick={() => setShowSinWall(!showSinWall)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors border whitespace-nowrap shrink-0 cursor-pointer ${
                  showSinWall
                    ? 'bg-[#BA4349]/15 text-[#BA4349] border-[#BA4349]/40 font-semibold'
                    : 'bg-[var(--raised)] text-[var(--muted)] border-[var(--border)]'
                }`}
              >
                Wall (sin θ)
              </button>
              <button
                type="button"
                onClick={() => setShowProjections(!showProjections)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors border whitespace-nowrap shrink-0 cursor-pointer ${
                  showProjections
                    ? 'bg-[var(--raised)] text-[var(--ink)] border-[var(--action)] font-semibold'
                    : 'bg-[var(--raised)] text-[var(--muted)] border-[var(--border)]'
                }`}
              >
                Dashed Projections
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
