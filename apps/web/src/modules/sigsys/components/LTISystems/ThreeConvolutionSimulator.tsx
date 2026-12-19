/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState, useMemo } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  RotateCcw,
} from 'lucide-react';
import {
  CameraPresetId,
  ContinuousSignalParams,
  HContinuousPreset,
  XContinuousPreset,
} from './types';
import {
  CONT_MAX,
  CONT_MIN,
  DEFAULT_H_CONT,
  DEFAULT_X_CONT,
  evalContinuousConvolutionAtT,
  evalContinuousFor3DSurface,
  evalContinuousOrdinary,
} from './mathLTI';

interface ThreeConvolutionSimulatorProps {
  xParams: ContinuousSignalParams;
  hParams: ContinuousSignalParams;
  onChangeX: (next: ContinuousSignalParams) => void;
  onChangeH: (next: ContinuousSignalParams) => void;
  tCurr: number;
}

const X_PRESETS: { id: XContinuousPreset; label: string }[] = [
  { id: 'rect', label: 'Rect' },
  { id: 'double', label: 'Double' },
  { id: 'triangle', label: 'Triangle' },
  { id: 'sine', label: 'Sine' },
  { id: 'bipolar', label: 'Bipolar' },
  { id: 'impulse', label: 'Impulse δ' },
];

const H_PRESETS: { id: HContinuousPreset; label: string }[] = [
  { id: 'exp-decay', label: 'Exp Decay' },
  { id: 'rect', label: 'Rect' },
  { id: 'impulse', label: 'Impulse δ' },
  { id: 'sinc', label: 'Sinc' },
  { id: 'triangle', label: 'Triangle' },
  { id: 'bipolar', label: 'Bipolar' },
];

/**
 * Spatial Coordinate Mapping (exact match to isometric reference):
 * - World Z = tau in [-6, +6] (runs from upper-left -6 to lower-right +6)
 * - World X = -t  in [-6, +6] (t=-6 at X=+6 upper-right, t=0 at X=0, t=+6 at X=-6 lower-left)
 * - Top-Right Back Rail (X = +RAIL_OFFSET, Z = tau): Cyan Input Signal x(tau)
 * - Top-Left Back Rail  (Z = -RAIL_OFFSET, X = -tau_ref): Coral-Orange Impulse h(tau)
 * - Bottom-Right Front Rail (Z = +RAIL_OFFSET, X = -t): Purple Output y(t) = (x * h)(t)
 * - Bottom-Left Front Margin (X = -RAIL_OFFSET, Z = tau): tau ground ticks
 */
const CAMERA_PRESETS: {
  id: CameraPresetId;
  label: string;
  pos: [number, number, number];
  target: [number, number, number];
}[] = [
  {
    id: 'orbit',
    label: '3D Orbit',
    pos: [-13.2, 8.8, 13.2],
    target: [0, -0.35, 0],
  },
  {
    id: 'tau-slice',
    label: 'τ-Slice View',
    pos: [-16.8, 3.6, 0],
    target: [0, 0.6, 0],
  },
  {
    id: 'output-yt',
    label: 'Output y(t)',
    pos: [0, 3.8, 17.5],
    target: [0, 0.6, 4.5],
  },
  {
    id: 'top-plane',
    label: 'Top (τ, t)',
    pos: [-0.02, 21.5, 0.02],
    target: [0, 0, 0],
  },
];

// Detect software WebGL once per module load and free probe context
const IS_SOFTWARE_GL = (() => {
  if (typeof document === 'undefined') return false;
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
})();

const _colorTmp = new THREE.Color();

function formatSigned(val: number, digits: number): string {
  const fixed = Math.abs(val).toFixed(digits);
  if (Math.abs(val) < 1e-6) return `+${(0).toFixed(digits)}`;
  return val >= 0 ? `+${fixed}` : `-${fixed}`;
}

/**
 * Creates a crisp dark rounded callout badge texture with colored glowing border
 * for camera-facing THREE.Sprite labels.
 */
function createCalloutBadgeTexture(
  title: string,
  subtitle: string,
  borderHex: string,
  subColorHex: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 148;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Subtle outer glow + crisp border
  ctx.save();
  ctx.shadowColor = borderHex;
  ctx.shadowBlur = 10;
  ctx.fillStyle = 'rgba(8, 13, 24, 0.94)';
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.roundRect(14, 14, 484, 120, 22);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Centered Title
  ctx.fillStyle = '#F8FAFC';
  ctx.font = '700 30px ui-sans-serif, system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, 56);

  // Centered Subtitle
  ctx.fillStyle = subColorHex;
  ctx.font = '500 22px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(subtitle, 256, 98);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a subtle ground axis tick label texture (-4s, -2s, tau=0, t=0, +2s, +4s)
 */
function createGroundTickTexture(
  label: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
  ctx.font = '600 26px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 80, 32);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createRibbonBufferGeometry(samples: number): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  const vertCount = (samples + 1) * 2;
  const positions = new Float32Array(vertCount * 3);
  const indices: number[] = [];
  for (let i = 0; i < samples; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setIndex(indices);
  return geom;
}

function updateVerticalRibbonGeometry(
  geom: THREE.BufferGeometry,
  samples: number,
  baseY: number,
  getPoint: (i: number, u: number) => { x: number; y: number; z: number }
) {
  const pos = geom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    const p = getPoint(i, u);
    pos.setXYZ(i * 2, p.x, baseY, p.z);
    pos.setXYZ(i * 2 + 1, p.x, p.y, p.z);
  }
  pos.needsUpdate = true;
  geom.computeVertexNormals();
  geom.computeBoundingSphere();
}

interface SceneHandles {
  requestRender: () => void;
  updateSignalsAndSurface: (
    xP: ContinuousSignalParams,
    hP: ContinuousSignalParams,
    tVal: number
  ) => void;
  updateTimeSlice: (
    xP: ContinuousSignalParams,
    hP: ContinuousSignalParams,
    tVal: number
  ) => void;
  triggerCameraPreset: (presetId: CameraPresetId) => void;
}

export default function ThreeConvolutionSimulator({
  xParams,
  hParams,
  onChangeX,
  onChangeH,
  tCurr,
}: ThreeConvolutionSimulatorProps) {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const handlesRef = useRef<SceneHandles | null>(null);

  const [activeCamPreset, setActiveCamPreset] = useState<CameraPresetId>('orbit');
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);

  const xParamsRef = useRef(xParams);
  const hParamsRef = useRef(hParams);
  const tCurrRef = useRef(tCurr);
  xParamsRef.current = xParams;
  hParamsRef.current = hParams;
  tCurrRef.current = tCurr;

  // Live formatted output value for top-left status capsule
  const yStatusText = useMemo(() => {
    if (xParams.preset === 'impulse' && hParams.preset === 'impulse') {
      const impT = xParams.shift + hParams.shift;
      const w = xParams.amplitude * hParams.amplitude;
      return `${formatSigned(w, 2)} δ(t − ${impT.toFixed(2)})`;
    }
    const yVal = evalContinuousConvolutionAtT(xParams, hParams, tCurr);
    return formatSigned(yVal, 3);
  }, [xParams, hParams, tCurr]);

  // Keyboard shortcut 'H' to toggle controls dock
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const initW = container.clientWidth || 1000;
    const initH = container.clientHeight || 680;

    const scene = new THREE.Scene();
    const bgHex = 0x080c14;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.Fog(bgHex, 28, 62);

    const camera = new THREE.PerspectiveCamera(36, initW / initH, 0.1, 120);
    camera.position.set(-13.2, 8.8, 13.2);

    const renderer = new THREE.WebGLRenderer({
      antialias: !IS_SOFTWARE_GL,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(
      IS_SOFTWARE_GL ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    renderer.shadowMap.enabled = !IS_SOFTWARE_GL;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.localClippingEnabled = true;
    renderer.setSize(initW, initH);

    // Hardware clipping plane at X = -tCurr: keeps X + tCurr >= 0 (i.e. t <= tCurr)
    // and cleanly slices away t > tCurr to expose the active cross-section face!
    const sliceClipPlane = new THREE.Plane(
      new THREE.Vector3(1, 0, 0),
      tCurrRef.current
    );

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Environment reflections for metallic rails & stanchions
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmremGenerator.dispose();

    // Balanced 3-Point Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xcbd5e1, 0x0f172a, 0.9);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.35);
    keyLight.position.set(-8, 18, 10);
    if (!IS_SOFTWARE_GL) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -10;
      keyLight.shadow.camera.right = 10;
      keyLight.shadow.camera.top = 10;
      keyLight.shadow.camera.bottom = -10;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.65);
    rimLight.position.set(14, 10, -12);
    scene.add(rimLight);

    // OrbitControls centered slightly lower so the 3D stage sits nicely above the bottom dock
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, -0.35, 0);
    controls.enableDamping = !IS_SOFTWARE_GL;
    controls.dampingFactor = 0.07;
    controls.minDistance = 7;
    controls.maxDistance = 38;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.update();

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const disposableTextures: THREE.Texture[] = [];

    // =========================================================================
    // 1. TWO-TIER ARCHITECTURAL PLATFORM, FROSTED GRID PLATE & METALLIC RAILS
    // =========================================================================
    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    // Outer dark charcoal-slate beveled slab
    const outerSlabGeo = new THREE.BoxGeometry(15.2, 0.34, 15.2);
    const outerSlabMat = new THREE.MeshStandardMaterial({
      color: 0x283142,
      roughness: 0.72,
      metalness: 0.25,
    });
    const outerSlab = new THREE.Mesh(outerSlabGeo, outerSlabMat);
    outerSlab.position.set(0, -0.19, 0);
    outerSlab.receiveShadow = true;
    stageGroup.add(outerSlab);

    // Subtle outer rim highlight
    const slabEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(outerSlabGeo),
      new THREE.LineBasicMaterial({
        color: 0x475569,
        transparent: true,
        opacity: 0.45,
      })
    );
    slabEdges.position.copy(outerSlab.position);
    stageGroup.add(slabEdges);

    // Inner raised frosted cool-slate coordinate plate (12 x 12)
    const innerPlateGeo = new THREE.BoxGeometry(12.0, 0.06, 12.0);
    const innerPlateMat = new THREE.MeshStandardMaterial({
      color: 0x6b7c93,
      roughness: 0.52,
      metalness: 0.14,
      transparent: true,
      opacity: 0.85,
    });
    const innerPlate = new THREE.Mesh(innerPlateGeo, innerPlateMat);
    innerPlate.position.set(0, 0.01, 0);
    innerPlate.receiveShadow = true;
    stageGroup.add(innerPlate);

    // Coordinate Grid Lines on top of the frosted inner plate
    const gridHelper = new THREE.GridHelper(12, 12, 0xcbd5e1, 0x94a3b8);
    gridHelper.position.set(0, 0.045, 0);
    const gridMats = Array.isArray(gridHelper.material)
      ? gridHelper.material
      : [gridHelper.material];
    gridMats.forEach((gm) => {
      gm.transparent = true;
      gm.opacity = 0.32;
      gm.polygonOffset = true;
      gm.polygonOffsetFactor = -1;
      gm.polygonOffsetUnits = -1;
    });
    stageGroup.add(gridHelper);

    const RAIL_OFFSET = 6.55;
    const RAIL_Y = 0.14;
    const AMP_SCALE = 1.25;

    // Helper to build cylindrical metallic rail + 2 end-cap stanchion pedestals
    const buildMetallicRail = (
      alongAxis: 'x' | 'z',
      fixedCoord: number
    ) => {
      const railGroup = new THREE.Group();
      const metalMat = new THREE.MeshStandardMaterial({
        color: 0x64748b,
        roughness: 0.32,
        metalness: 0.78,
      });
      const darkCapMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.45,
        metalness: 0.6,
      });

      const rodGeo = new THREE.CylinderGeometry(0.04, 0.04, 12.2, 16);
      const rod = new THREE.Mesh(rodGeo, metalMat);
      if (alongAxis === 'x') {
        rod.rotation.z = Math.PI / 2;
        rod.position.set(0, RAIL_Y, fixedCoord);
      } else {
        rod.rotation.x = Math.PI / 2;
        rod.position.set(fixedCoord, RAIL_Y, 0);
      }
      railGroup.add(rod);

      // End stanchions at -6.1 and +6.1
      [-6.1, 6.1].forEach((endPos) => {
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(0.11, 0.13, 0.24, 18),
          darkCapMat
        );
        const capRing = new THREE.Mesh(
          new THREE.CylinderGeometry(0.13, 0.13, 0.04, 18),
          metalMat
        );
        if (alongAxis === 'x') {
          post.position.set(endPos, 0.1, fixedCoord);
          capRing.position.set(endPos, 0.22, fixedCoord);
        } else {
          post.position.set(fixedCoord, 0.1, endPos);
          capRing.position.set(fixedCoord, 0.22, endPos);
        }
        railGroup.add(post, capRing);
      });

      stageGroup.add(railGroup);
    };

    // 3 Perimeter Metallic Rails matching the reference screenshot:
    // 1) Top-Right Back Rail: X = +RAIL_OFFSET, Z = tau (Input Signal x(tau))
    buildMetallicRail('z', RAIL_OFFSET);
    // 2) Top-Left Back Rail: Z = -RAIL_OFFSET, X = -tau_ref (Impulse h(tau))
    buildMetallicRail('x', -RAIL_OFFSET);
    // 3) Bottom-Right Front Rail: Z = +RAIL_OFFSET, X = -t (Output y(t))
    buildMetallicRail('x', RAIL_OFFSET);

    // Subtle ground tick labels along Bottom-Left (tau) and Bottom-Right (t)
    const tickValues = [-4, -2, 0, 2, 4];
    tickValues.forEach((v) => {
      // tau tick along Bottom-Left margin (X = -5.65, Z = v)
      const tauLabel = v === 0 ? 'τ=0' : v > 0 ? `+${v}s` : `${v}s`;
      const tauTex = createGroundTickTexture(tauLabel, maxAniso);
      disposableTextures.push(tauTex);
      const tauMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(1.1, 0.44),
        new THREE.MeshBasicMaterial({
          map: tauTex,
          transparent: true,
          depthWrite: false,
        })
      );
      tauMesh.rotation.x = -Math.PI / 2;
      tauMesh.rotation.z = Math.PI / 4;
      tauMesh.position.set(-5.55, 0.055, v);
      stageGroup.add(tauMesh);

      // t tick along Bottom-Right margin (Z = +5.65, X = -v)
      const tLabel = v === 0 ? 't=0' : v > 0 ? `+${v}s` : `${v}s`;
      const tTex = createGroundTickTexture(tLabel, maxAniso);
      disposableTextures.push(tTex);
      const tMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(1.1, 0.44),
        new THREE.MeshBasicMaterial({
          map: tTex,
          transparent: true,
          depthWrite: false,
        })
      );
      tMesh.rotation.x = -Math.PI / 2;
      tMesh.rotation.z = -Math.PI / 4;
      tMesh.position.set(-v, 0.055, 5.55);
      stageGroup.add(tMesh);
    });

    // =========================================================================
    // 2. PERIMETER SIGNAL WALLS: x(tau) CYAN, h(tau) CORAL, y(t) PURPLE
    // =========================================================================
    const WALL_SAMPLES = 240;

    const makeImpulseStem3D = (hex: number) => {
      const grp = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: 0.35,
        roughness: 0.25,
        metalness: 0.3,
      });
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, 1, 16),
        mat
      );
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.32, 20), mat);
      grp.add(shaft, cone);
      grp.visible = false;
      return { grp, shaft, cone };
    };

    // 2A) Input Signal x(tau) along Top-Right Back Rail (X = +RAIL_OFFSET, Z = tau)
    const xRibbonGeo = createRibbonBufferGeometry(WALL_SAMPLES);
    const xRibbonMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x0891b2,
      emissiveIntensity: 0.32,
      transparent: true,
      opacity: 0.45,
      roughness: 0.25,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const xRibbonMesh = new THREE.Mesh(xRibbonGeo, xRibbonMat);
    xRibbonMesh.renderOrder = 2;
    scene.add(xRibbonMesh);

    const xLineGeo = new THREE.BufferGeometry();
    xLineGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array((WALL_SAMPLES + 1) * 3), 3)
    );
    const xLine = new THREE.Line(
      xLineGeo,
      new THREE.LineBasicMaterial({ color: 0x38bdf8 })
    );
    scene.add(xLine);
    const xImpulse3D = makeImpulseStem3D(0x38bdf8);
    scene.add(xImpulse3D.grp);

    // 2B) Impulse Response h(tau) along Top-Left Reference Rail (Z = -RAIL_OFFSET, X = -tau_ref)
    const hRibbonGeo = createRibbonBufferGeometry(WALL_SAMPLES);
    const hRibbonMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 0.32,
      transparent: true,
      opacity: 0.46,
      roughness: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const hRibbonMesh = new THREE.Mesh(hRibbonGeo, hRibbonMat);
    hRibbonMesh.renderOrder = 2;
    scene.add(hRibbonMesh);

    const hLineGeo = new THREE.BufferGeometry();
    hLineGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array((WALL_SAMPLES + 1) * 3), 3)
    );
    const hLine = new THREE.Line(
      hLineGeo,
      new THREE.LineBasicMaterial({ color: 0xfb923c })
    );
    scene.add(hLine);
    const hImpulse3D = makeImpulseStem3D(0xf97316);
    scene.add(hImpulse3D.grp);

    // 2C) Output Signal y(t) = (x * h)(t) along Bottom-Right Rail (Z = +RAIL_OFFSET, X = -t)
    const yRibbonGeo = createRibbonBufferGeometry(WALL_SAMPLES);
    const yRibbonMat = new THREE.MeshStandardMaterial({
      color: 0x8b5cf6,
      emissive: 0x6d28d9,
      emissiveIntensity: 0.38,
      transparent: true,
      opacity: 0.56,
      roughness: 0.25,
      side: THREE.DoubleSide,
      depthWrite: false,
      clippingPlanes: [sliceClipPlane],
    });
    const yRibbonMesh = new THREE.Mesh(yRibbonGeo, yRibbonMat);
    yRibbonMesh.renderOrder = 3;
    scene.add(yRibbonMesh);

    const yLineGeo = new THREE.BufferGeometry();
    yLineGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array((WALL_SAMPLES + 1) * 3), 3)
    );
    // Subtle full-span preview curve + vivid clipped swept curve
    const yPreviewLine = new THREE.Line(
      yLineGeo,
      new THREE.LineBasicMaterial({
        color: 0x8b5cf6,
        transparent: true,
        opacity: 0.35,
      })
    );
    scene.add(yPreviewLine);

    const yLine = new THREE.Line(
      yLineGeo,
      new THREE.LineBasicMaterial({
        color: 0xd8b4fe,
        clippingPlanes: [sliceClipPlane],
      })
    );
    scene.add(yLine);
    const yImpulse3D = makeImpulseStem3D(0xa855f7);
    scene.add(yImpulse3D.grp);

    // Synced Golden Sphere Output Marker + Stem on Bottom-Right y(t) Rail
    const yMarkerGroup = new THREE.Group();
    const goldSphereMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.55,
      roughness: 0.2,
      metalness: 0.25,
    });
    const yMarkerSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.17, 24, 24),
      goldSphereMat
    );
    const yMarkerStem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 1, 12),
      new THREE.MeshBasicMaterial({ color: 0xfef08a })
    );
    const yMarkerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.23, 0.028, 12, 28),
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        roughness: 0.25,
        metalness: 0.7,
      })
    );
    yMarkerGroup.add(yMarkerStem, yMarkerSphere, yMarkerRing);
    scene.add(yMarkerGroup);

    // =========================================================================
    // 3. TRANSLUCENT CREAM-TO-GOLD 3D INTEGRAND SURFACE x(tau)*h(t - tau)
    // =========================================================================
    const SURF_RES = 112;
    const surfGeo = new THREE.PlaneGeometry(12, 12, SURF_RES, SURF_RES);
    surfGeo.rotateX(-Math.PI / 2);
    const surfPosCount = surfGeo.attributes.position!.count;
    // RGBA vertex colors so zero regions fade cleanly onto the frosted slate grid plate!
    const surfColors = new Float32Array(surfPosCount * 4);
    surfGeo.setAttribute('color', new THREE.BufferAttribute(surfColors, 4));

    const surfMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      transparent: true,
      roughness: 0.34,
      metalness: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
      clippingPlanes: [sliceClipPlane],
    });
    const surfMesh = new THREE.Mesh(surfGeo, surfMat);
    surfMesh.renderOrder = 4;
    scene.add(surfMesh);

    // Parallel Cross-Section Slice Contour Ribs across t <= tCurr (every 0.3s)
    // so the middle yellow 3D graph visibly reads as stacked tau-slices!
    const RIB_COUNT = 41; // t = -6.0, -5.7, ..., +6.0
    const RIB_TAU_SEGMENTS = 96;
    const ribLineGeo = new THREE.BufferGeometry();
    const ribVertCount = RIB_COUNT * RIB_TAU_SEGMENTS * 2;
    ribLineGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(ribVertCount * 3), 3)
    );
    ribLineGeo.setAttribute(
      'color',
      new THREE.BufferAttribute(new Float32Array(ribVertCount * 4), 4)
    );
    const ribLines = new THREE.LineSegments(
      ribLineGeo,
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        clippingPlanes: [sliceClipPlane],
      })
    );
    ribLines.renderOrder = 5;
    scene.add(ribLines);

    // =========================================================================
    // 4. ACTIVE SLICE AT TIME t (X = -tCurr): SLIDER BLOCK, LASER LINE & EXPOSED CUT FACE
    // =========================================================================
    const sliceGroup = new THREE.Group();
    scene.add(sliceGroup);

    // Amber Slider Block riding on the Top-Left Rail at Z = -RAIL_OFFSET
    const sliderBlockMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.3,
    });
    const sliderBlock = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.18, 0.28),
      sliderBlockMat
    );
    sliderBlock.position.set(0, RAIL_Y, -RAIL_OFFSET);
    sliceGroup.add(sliderBlock);

    // Straight Amber Laser Line across the entire platform from Top-Left Rail to Bottom-Right Rail
    const sliceLaserGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.07, -RAIL_OFFSET),
      new THREE.Vector3(0, 0.07, RAIL_OFFSET),
    ]);
    const sliceLaserLine = new THREE.Line(
      sliceLaserGeo,
      new THREE.LineBasicMaterial({ color: 0xf59e0b })
    );
    sliceGroup.add(sliceLaserLine);

    // Cyan projected x(tau) outline on the Active Slice (matching screenshot!)
    const sliceXOutlineGeo = new THREE.BufferGeometry();
    sliceXOutlineGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array((WALL_SAMPLES + 1) * 3), 3)
    );
    const sliceXOutline = new THREE.Line(
      sliceXOutlineGeo,
      new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.82,
      })
    );
    sliceGroup.add(sliceXOutline);

    // Exposed Golden-Amber Cross-Section Cut Face x(tau)*h(t - tau) at X = -tCurr
    const sliceOverlapGeo = createRibbonBufferGeometry(WALL_SAMPLES);
    const sliceOverlapMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.52,
      transparent: true,
      opacity: 0.72,
      roughness: 0.2,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const sliceOverlapMesh = new THREE.Mesh(sliceOverlapGeo, sliceOverlapMat);
    sliceOverlapMesh.renderOrder = 6;
    sliceGroup.add(sliceOverlapMesh);

    // Vertical integration hatch lines on the exposed slice face
    const HATCH_COUNT = 61;
    const sliceHatchGeo = new THREE.BufferGeometry();
    sliceHatchGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(HATCH_COUNT * 2 * 3), 3)
    );
    const sliceHatchLines = new THREE.LineSegments(
      sliceHatchGeo,
      new THREE.LineBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.42,
      })
    );
    sliceHatchLines.renderOrder = 7;
    sliceGroup.add(sliceHatchLines);

    // Crisp Glowing Golden-Yellow Product Ridge Curve on the Exposed Cut Face
    const sliceProdLineGeo = new THREE.BufferGeometry();
    sliceProdLineGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array((WALL_SAMPLES + 1) * 3), 3)
    );
    const sliceProdLine = new THREE.Line(
      sliceProdLineGeo,
      new THREE.LineBasicMaterial({ color: 0xfde047 })
    );
    sliceProdLine.renderOrder = 8;
    sliceGroup.add(sliceProdLine);

    // =========================================================================
    // 5. FOUR BILLBOARDED 3D CALLOUT BADGES WITH LEADER LINES
    // =========================================================================
    const createCalloutWithLeader = (
      title: string,
      subtitle: string,
      borderHex: string,
      subHex: string,
      scaleW = 3.25
    ) => {
      const tex = createCalloutBadgeTexture(
        title,
        subtitle,
        borderHex,
        subHex,
        maxAniso
      );
      disposableTextures.push(tex);
      const spriteMat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        depthTest: false,
      });
      const sprite = new THREE.Sprite(spriteMat);
      sprite.scale.set(scaleW, scaleW * (148 / 512), 1);
      sprite.renderOrder = 12;

      const leaderGeo = new THREE.BufferGeometry();
      leaderGeo.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(6), 3)
      );
      const leaderLine = new THREE.Line(
        leaderGeo,
        new THREE.LineBasicMaterial({
          color: 0x94a3b8,
          transparent: true,
          opacity: 0.65,
        })
      );
      leaderLine.renderOrder = 11;

      scene.add(sprite, leaderLine);

      const setPositions = (
        badgePos: [number, number, number],
        anchorPos: [number, number, number]
      ) => {
        sprite.position.set(badgePos[0], badgePos[1], badgePos[2]);
        const lp = leaderGeo.attributes.position as THREE.BufferAttribute;
        lp.setXYZ(0, badgePos[0], badgePos[1] - 0.38, badgePos[2]);
        lp.setXYZ(1, anchorPos[0], anchorPos[1], anchorPos[2]);
        lp.needsUpdate = true;
      };

      return { sprite, leaderLine, setPositions };
    };

    const calloutInputX = createCalloutWithLeader(
      'Input Signal x(τ)',
      'Along τ-axis',
      '#0EA5E9',
      '#7DD3FC',
      3.15
    );
    const calloutImpulseH = createCalloutWithLeader(
      'Impulse h(τ)',
      'Reference shape',
      '#EF4444',
      '#FCA5A5',
      3.05
    );
    const calloutActiveSlice = createCalloutWithLeader(
      'Active Slice t',
      'x(τ) · h(t − τ)',
      '#F59E0B',
      '#FCD34D',
      3.15
    );
    const calloutOutputY = createCalloutWithLeader(
      'Output y(t) = (x * h)(t)',
      'Integral along slice',
      '#818CF8',
      '#C7D2FE',
      3.55
    );

    const setImpulseStem3D = (
      imp: { grp: THREE.Group; shaft: THREE.Mesh; cone: THREE.Mesh },
      visible: boolean,
      wx: number,
      wz: number,
      amp: number
    ) => {
      imp.grp.visible = visible;
      if (!visible) return;
      imp.grp.position.set(wx, RAIL_Y, wz);
      const signedH = amp * AMP_SCALE;
      const mag = Math.max(0.28, Math.abs(signedH));
      const sign = signedH >= 0 ? 1 : -1;
      const shaftLen = Math.max(0.08, mag - 0.26);
      imp.shaft.scale.set(1, shaftLen, 1);
      imp.shaft.position.y = sign * (shaftLen / 2);
      imp.cone.position.y = sign * (shaftLen + 0.14);
      imp.cone.rotation.x = sign >= 0 ? 0 : Math.PI;
    };

    // Update perimeter walls + 3D integrand surface
    const updateSignalsAndSurface = (
      xP: ContinuousSignalParams,
      hP: ContinuousSignalParams,
      tVal: number
    ) => {
      // 1) Input Signal x(tau) along Top-Right Back Rail (X = +RAIL_OFFSET, Z = tau)
      const xIsImp = xP.preset === 'impulse';
      xRibbonMesh.visible = !xIsImp;
      xLine.visible = !xIsImp;
      setImpulseStem3D(
        xImpulse3D,
        xIsImp && xP.shift >= CONT_MIN && xP.shift <= CONT_MAX,
        RAIL_OFFSET,
        xP.shift,
        xP.amplitude
      );

      let xPeakZ = xP.shift;
      let xPeakY = RAIL_Y + Math.abs(xP.amplitude) * AMP_SCALE;

      if (!xIsImp) {
        xPeakY = RAIL_Y + 0.3;
        const xLPos = xLineGeo.attributes.position as THREE.BufferAttribute;
        updateVerticalRibbonGeometry(
          xRibbonGeo,
          WALL_SAMPLES,
          RAIL_Y,
          (i, u) => {
            const tau = CONT_MIN + u * (CONT_MAX - CONT_MIN);
            const yv = RAIL_Y + evalContinuousOrdinary(xP, tau) * AMP_SCALE;
            xLPos.setXYZ(i, RAIL_OFFSET, yv, tau);
            if (yv > xPeakY) {
              xPeakY = yv;
              xPeakZ = tau;
            }
            return { x: RAIL_OFFSET, y: yv, z: tau };
          }
        );
        xLPos.needsUpdate = true;
      }

      calloutInputX.setPositions(
        [RAIL_OFFSET + 0.3, Math.max(2.6, xPeakY + 1.55), xPeakZ - 0.3],
        [RAIL_OFFSET, xPeakY, xPeakZ]
      );

      // 2) Impulse Response h(tau) along Top-Left Back Rail (Z = -RAIL_OFFSET, X = -tau_ref)
      const hIsImp = hP.preset === 'impulse';
      hRibbonMesh.visible = !hIsImp;
      hLine.visible = !hIsImp;
      setImpulseStem3D(
        hImpulse3D,
        hIsImp && hP.shift >= CONT_MIN && hP.shift <= CONT_MAX,
        -hP.shift,
        -RAIL_OFFSET,
        hP.amplitude
      );

      let hPeakX = -hP.shift;
      let hPeakY = RAIL_Y + Math.abs(hP.amplitude) * AMP_SCALE;

      if (!hIsImp) {
        hPeakY = RAIL_Y + 0.3;
        const hLPos = hLineGeo.attributes.position as THREE.BufferAttribute;
        updateVerticalRibbonGeometry(
          hRibbonGeo,
          WALL_SAMPLES,
          RAIL_Y,
          (i, u) => {
            const tauRef = CONT_MIN + u * (CONT_MAX - CONT_MIN);
            const wx = -tauRef;
            const yv = RAIL_Y + evalContinuousOrdinary(hP, tauRef) * AMP_SCALE;
            hLPos.setXYZ(i, wx, yv, -RAIL_OFFSET);
            if (yv > hPeakY) {
              hPeakY = yv;
              hPeakX = wx;
            }
            return { x: wx, y: yv, z: -RAIL_OFFSET };
          }
        );
        hLPos.needsUpdate = true;
      }

      calloutImpulseH.setPositions(
        [hPeakX + 0.4, Math.max(3.1, hPeakY + 1.9), -RAIL_OFFSET - 0.3],
        [hPeakX, hPeakY, -RAIL_OFFSET]
      );

      // 3) Output Signal y(t) along Bottom-Right Rail (Z = +RAIL_OFFSET, X = -t)
      const outIsImp = xIsImp && hIsImp;
      const outImpTime = xP.shift + hP.shift;
      const outImpWeight = xP.amplitude * hP.amplitude;

      yRibbonMesh.visible = !outIsImp;
      yPreviewLine.visible = !outIsImp;
      yLine.visible = !outIsImp;
      setImpulseStem3D(
        yImpulse3D,
        outIsImp && outImpTime >= CONT_MIN && outImpTime <= CONT_MAX,
        -outImpTime,
        RAIL_OFFSET,
        outImpWeight
      );

      if (!outIsImp) {
        const yLPos = yLineGeo.attributes.position as THREE.BufferAttribute;
        updateVerticalRibbonGeometry(
          yRibbonGeo,
          WALL_SAMPLES,
          RAIL_Y,
          (i, u) => {
            const tSample = CONT_MIN + u * (CONT_MAX - CONT_MIN);
            const wx = -tSample;
            const yv =
              RAIL_Y + evalContinuousConvolutionAtT(xP, hP, tSample) * AMP_SCALE;
            yLPos.setXYZ(i, wx, yv, RAIL_OFFSET);
            return { x: wx, y: yv, z: RAIL_OFFSET };
          }
        );
        yLPos.needsUpdate = true;
      }

      // 4) Full 3D Integrand Surface z_height = x(tau) * h(t - tau)
      // World Z = tau, World X = -t => t = -X
      const sPos = surfGeo.attributes.position as THREE.BufferAttribute;
      const sCol = surfGeo.attributes.color as THREE.BufferAttribute;
      let maxAbs = 0.25;
      const rawVals = new Float32Array(sPos.count);

      for (let idx = 0; idx < sPos.count; idx++) {
        const wx = sPos.getX(idx);
        const wz = sPos.getZ(idx);
        const tau = wz;
        const tCoord = -wx;
        const prod =
          evalContinuousFor3DSurface(xP, tau) *
          evalContinuousFor3DSurface(hP, tCoord - tau);
        rawVals[idx] = prod;
        if (Math.abs(prod) > maxAbs) maxAbs = Math.abs(prod);
      }

      for (let idx = 0; idx < sPos.count; idx++) {
        const prod = rawVals[idx]!;
        const yHeight = 0.055 + prod * AMP_SCALE;
        sPos.setY(idx, yHeight);

        const norm = Math.min(1, Math.abs(prod) / maxAbs);
        if (norm < 0.02) {
          // Transparent over zero regions so the frosted slate grid shows cleanly
          sCol.setXYZW(idx, 0.75, 0.8, 0.86, 0.0);
        } else if (prod >= 0) {
          // Soft Pearl/Cream base -> Warm Golden-Amber Ridge
          _colorTmp.setRGB(
            0.88 + 0.1 * norm,
            0.84 - 0.16 * norm * norm,
            0.74 - 0.56 * norm
          );
          const alpha = Math.min(0.62, 0.12 + 0.5 * Math.pow(norm, 0.7));
          sCol.setXYZW(idx, _colorTmp.r, _colorTmp.g, _colorTmp.b, alpha);
        } else {
          // Cool Cyan-Indigo for negative lobes
          _colorTmp.setRGB(0.22, 0.62, 0.96);
          const alpha = Math.min(0.6, 0.12 + 0.48 * Math.pow(norm, 0.7));
          sCol.setXYZW(idx, _colorTmp.r, _colorTmp.g, _colorTmp.b, alpha);
        }
      }
      sPos.needsUpdate = true;
      sCol.needsUpdate = true;
      surfGeo.computeVertexNormals();

      // Update parallel cross-section slice contour ribs across t in [-6, +6]
      const rPos = ribLineGeo.attributes.position as THREE.BufferAttribute;
      const rCol = ribLineGeo.attributes.color as THREE.BufferAttribute;
      let rVert = 0;
      for (let r = 0; r < RIB_COUNT; r++) {
        const tSlice = CONT_MIN + (r / (RIB_COUNT - 1)) * (CONT_MAX - CONT_MIN);
        const wx = -tSlice;
        for (let s = 0; s < RIB_TAU_SEGMENTS; s++) {
          const tau0 =
            CONT_MIN + (s / RIB_TAU_SEGMENTS) * (CONT_MAX - CONT_MIN);
          const tau1 =
            CONT_MIN + ((s + 1) / RIB_TAU_SEGMENTS) * (CONT_MAX - CONT_MIN);

          const p0 =
            evalContinuousFor3DSurface(xP, tau0) *
            evalContinuousFor3DSurface(hP, tSlice - tau0);
          const p1 =
            evalContinuousFor3DSurface(xP, tau1) *
            evalContinuousFor3DSurface(hP, tSlice - tau1);

          const y0 = 0.058 + p0 * AMP_SCALE;
          const y1 = 0.058 + p1 * AMP_SCALE;

          rPos.setXYZ(rVert, wx, y0, tau0);
          rPos.setXYZ(rVert + 1, wx, y1, tau1);

          const mag = Math.max(Math.abs(p0), Math.abs(p1));
          const norm = Math.min(1, mag / maxAbs);
          const alpha = norm < 0.025 ? 0 : 0.18 + 0.45 * norm;
          if (p0 + p1 >= 0) {
            rCol.setXYZW(rVert, 0.98, 0.76, 0.24, alpha);
            rCol.setXYZW(rVert + 1, 0.98, 0.76, 0.24, alpha);
          } else {
            rCol.setXYZW(rVert, 0.35, 0.75, 0.98, alpha);
            rCol.setXYZW(rVert + 1, 0.35, 0.75, 0.98, alpha);
          }
          rVert += 2;
        }
      }
      rPos.needsUpdate = true;
      rCol.needsUpdate = true;

      updateTimeSlice(xP, hP, tVal);
    };

    // Update Active Slice at X = -tCurr, Hardware Clipping Plane, Output Sphere Marker, and Dynamic Callouts
    const updateTimeSlice = (
      xP: ContinuousSignalParams,
      hP: ContinuousSignalParams,
      tVal: number
    ) => {
      const clampedT = Math.max(CONT_MIN, Math.min(CONT_MAX, tVal));
      const sliceX = -clampedT;
      sliceGroup.position.x = sliceX;

      // Advance hardware clipping plane so 3D surface is sliced cleanly right at X = -clampedT
      sliceClipPlane.constant = clampedT;

      const xOutPos = sliceXOutlineGeo.attributes.position as THREE.BufferAttribute;
      const prodPos = sliceProdLineGeo.attributes.position as THREE.BufferAttribute;

      updateVerticalRibbonGeometry(
        sliceOverlapGeo,
        WALL_SAMPLES,
        0.06,
        (i, u) => {
          const tau = CONT_MIN + u * (CONT_MAX - CONT_MIN);
          const xv = evalContinuousFor3DSurface(xP, tau);
          const hv = evalContinuousFor3DSurface(hP, clampedT - tau);
          const xY = 0.06 + xv * AMP_SCALE;
          const pY = 0.06 + xv * hv * AMP_SCALE;

          xOutPos.setXYZ(i, -0.012, xY, tau);
          prodPos.setXYZ(i, 0.012, pY, tau);
          return { x: 0, y: pY, z: tau };
        }
      );
      xOutPos.needsUpdate = true;
      prodPos.needsUpdate = true;

      // Update vertical integration hatch stems on the exposed cross-section cut face
      const hatchPos = sliceHatchGeo.attributes.position as THREE.BufferAttribute;
      for (let hIdx = 0; hIdx < HATCH_COUNT; hIdx++) {
        const tau =
          CONT_MIN + (hIdx / (HATCH_COUNT - 1)) * (CONT_MAX - CONT_MIN);
        const prod =
          evalContinuousFor3DSurface(xP, tau) *
          evalContinuousFor3DSurface(hP, clampedT - tau);
        if (Math.abs(prod) > 0.015) {
          hatchPos.setXYZ(hIdx * 2, 0.008, 0.06, tau);
          hatchPos.setXYZ(hIdx * 2 + 1, 0.008, 0.06 + prod * AMP_SCALE, tau);
        } else {
          hatchPos.setXYZ(hIdx * 2, 0, 0.06, tau);
          hatchPos.setXYZ(hIdx * 2 + 1, 0, 0.06, tau);
        }
      }
      hatchPos.needsUpdate = true;

      // Active Slice Callout anchored to the Amber Slider Block on the Top-Left Rail
      calloutActiveSlice.setPositions(
        [sliceX - 0.15, 2.35, -RAIL_OFFSET + 0.35],
        [sliceX, RAIL_Y + 0.1, -RAIL_OFFSET]
      );

      // Synced Golden Sphere Marker on Bottom-Right Output y(t) Rail
      const outIsImp = xP.preset === 'impulse' && hP.preset === 'impulse';
      const impT = xP.shift + hP.shift;
      const rawY = outIsImp
        ? Math.abs(clampedT - impT) < 0.08
          ? xP.amplitude * hP.amplitude
          : 0
        : evalContinuousConvolutionAtT(xP, hP, clampedT);

      const sphereY = RAIL_Y + rawY * AMP_SCALE;
      yMarkerGroup.position.set(sliceX, 0, RAIL_OFFSET);
      yMarkerSphere.position.y = sphereY;
      yMarkerRing.position.y = sphereY;

      const stemLen = Math.abs(sphereY - RAIL_Y);
      yMarkerStem.visible = stemLen > 0.03;
      if (stemLen > 0.03) {
        yMarkerStem.scale.set(1, stemLen, 1);
        yMarkerStem.position.y = (RAIL_Y + sphereY) / 2;
      }

      calloutOutputY.setPositions(
        [sliceX + 0.55, Math.max(2.3, sphereY + 1.85), RAIL_OFFSET - 0.2],
        [sliceX, sphereY + 0.16, RAIL_OFFSET]
      );
    };

    // Smooth Exponential Damping for Camera Presets
    let camTransition: {
      pos: THREE.Vector3;
      target: THREE.Vector3;
    } | null = null;

    controls.addEventListener('start', () => {
      camTransition = null;
    });

    let frameId = 0;
    let isDisposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let prevTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (isDisposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function requestRender() {
      if (isDisposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((now) => {
        if (isDisposed) return;
        renderDirty = false;
        const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
        prevTime = now;

        let needsMoreFrames = false;

        if (camTransition) {
          const lambda = 7.0;
          camera.position.x = THREE.MathUtils.damp(
            camera.position.x,
            camTransition.pos.x,
            lambda,
            dt
          );
          camera.position.y = THREE.MathUtils.damp(
            camera.position.y,
            camTransition.pos.y,
            lambda,
            dt
          );
          camera.position.z = THREE.MathUtils.damp(
            camera.position.z,
            camTransition.pos.z,
            lambda,
            dt
          );
          controls.target.x = THREE.MathUtils.damp(
            controls.target.x,
            camTransition.target.x,
            lambda,
            dt
          );
          controls.target.y = THREE.MathUtils.damp(
            controls.target.y,
            camTransition.target.y,
            lambda,
            dt
          );
          controls.target.z = THREE.MathUtils.damp(
            controls.target.z,
            camTransition.target.z,
            lambda,
            dt
          );

          if (
            camera.position.distanceToSquared(camTransition.pos) < 0.0008 &&
            controls.target.distanceToSquared(camTransition.target) < 0.0008
          ) {
            camera.position.copy(camTransition.pos);
            controls.target.copy(camTransition.target);
            camTransition = null;
          } else {
            needsMoreFrames = true;
          }
        }

        const controlsChanged = controls.update();
        if (controls.enableDamping && controlsChanged) {
          needsMoreFrames = true;
        }

        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty || needsMoreFrames) {
            requestRender();
          }
        };

        if (IS_SOFTWARE_GL) afterDraw(done);
        else done();
      });
    }

    controls.addEventListener('change', () => {
      requestRender();
    });

    const triggerCameraPreset = (presetId: CameraPresetId) => {
      const found = CAMERA_PRESETS.find((c) => c.id === presetId);
      if (!found) return;
      camTransition = {
        pos: new THREE.Vector3(...found.pos),
        target: new THREE.Vector3(...found.target),
      };
      prevTime = performance.now();
      requestRender();
    };

    updateSignalsAndSurface(
      xParamsRef.current,
      hParamsRef.current,
      tCurrRef.current
    );
    if (!IS_SOFTWARE_GL) {
      renderer.compile(scene, camera);
    }
    requestRender();

    handlesRef.current = {
      requestRender,
      updateSignalsAndSurface,
      updateTimeSlice,
      triggerCameraPreset,
    };

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = entry.contentRect.width;
        const h = entry.contentRect.height;
        if (w > 0 && h > 0) {
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
          requestRender();
        }
      }
    });
    resizeObserver.observe(container);

    return () => {
      isDisposed = true;
      handlesRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.dispose();

      disposableTextures.forEach((t) => t.dispose());
      envRT.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) {
          (obj as THREE.Mesh).geometry.dispose();
        }
        const mat = (obj as THREE.Mesh).material;
        if (mat) {
          if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
          else mat.dispose();
        }
      });
      renderer.dispose();
      container.innerHTML = '';
    };
  }, []);

  // Sync waveform parameter changes
  useEffect(() => {
    const h = handlesRef.current;
    if (!h) return;
    h.updateSignalsAndSurface(xParams, hParams, tCurrRef.current);
    h.requestRender();
  }, [xParams, hParams]);

  // Sync slice time tCurr changes
  useEffect(() => {
    const h = handlesRef.current;
    if (!h) return;
    h.updateTimeSlice(xParamsRef.current, hParamsRef.current, tCurr);
    h.requestRender();
  }, [tCurr]);

  const xUsesWidth = xParams.preset !== 'impulse';
  const xUsesFreq = xParams.preset === 'sine' || xParams.preset === 'sinc';
  const hUsesWidth = hParams.preset !== 'impulse';
  const hUsesDecay = hParams.preset === 'exp-decay';
  const hUsesFreq = hParams.preset === 'sinc' || hParams.preset === 'sine';

  return (
    <div className="relative w-full h-[640px] sm:h-[680px] rounded-xl overflow-hidden border border-slate-800/90 bg-[#080C14] select-none shadow-lg">
      {/* Isolated WebGL Canvas Mount */}
      <div
        ref={canvasMountRef}
        className="w-full h-full cursor-grab active:cursor-grabbing"
      />

      {/* Top-Left Live Readout */}
      <div className="absolute top-3.5 left-3.5 z-10 pointer-events-none">
        <div className="bg-[#0C1220]/90 backdrop-blur-xs border border-slate-700/75 rounded-xl px-3.5 py-2 pointer-events-auto text-xs flex flex-wrap items-center gap-x-2.5 gap-y-1 shadow-md">
          <span className="font-semibold text-white">3D Space (τ, t)</span>
          <span className="text-slate-600">·</span>
          <span className="font-mono tabular-nums font-semibold text-[#F59E0B]">
            t = {formatSigned(tCurr, 2)} s
          </span>
          <span className="text-slate-600">·</span>
          <span className="font-mono tabular-nums font-semibold text-[#A5B4FC]">
            y(t) = {yStatusText}
          </span>
        </div>
      </div>

      {/* Top-Right Compact Camera Presets */}
      <div className="absolute top-3.5 right-3.5 z-10">
        <div className="bg-[#0C1220]/90 backdrop-blur-xs border border-slate-700/75 rounded-xl p-1 flex flex-wrap items-center gap-1 shadow-md">
          <Eye className="w-3.5 h-3.5 text-slate-400 ml-1.5 mr-0.5 shrink-0" />
          {CAMERA_PRESETS.map((cam) => {
            const active = activeCamPreset === cam.id;
            return (
              <button
                key={cam.id}
                type="button"
                onClick={() => {
                  setActiveCamPreset(cam.id);
                  handlesRef.current?.triggerCameraPreset(cam.id);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                {cam.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Collapsible Compact Bottom Signal Strip */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 w-[96%] max-w-[980px] pointer-events-none flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockCollapsed((prev) => !prev)}
          className="pointer-events-auto inline-flex items-center gap-1.5 px-3.5 py-1 rounded-t-lg bg-[#141C2B]/90 border border-b-0 border-slate-700/75 text-xs font-medium text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5 text-slate-300" />
              <span>Signal Controls</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5 text-slate-300" />
              <span>Hide Signals</span>
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="pointer-events-auto w-full bg-[#0E1523]/92 backdrop-blur-xs border border-slate-700/75 rounded-xl px-4 py-3 shadow-2xl text-slate-100">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-6">
              {/* Left: Input x(tau) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#38BDF8] whitespace-nowrap shrink-0">
                    Input x(τ)
                  </span>
                  <div className="flex items-center gap-1 overflow-x-auto">
                    {X_PRESETS.map((p) => {
                      const active = xParams.preset === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => onChangeX({ ...xParams, preset: p.id })}
                          className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-[#0EA5E9] text-slate-950 font-semibold'
                              : 'bg-[#1B2538] text-slate-300 hover:text-white'
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => onChangeX(DEFAULT_X_CONT)}
                      title="Reset x(τ)"
                      className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-[#1B2538] transition-colors shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <label className="flex items-center gap-2 text-[11px]">
                    <span className="font-mono text-slate-400 shrink-0">A</span>
                    <input
                      type="range"
                      data-ai="input amplitude"
                      min={-2.5}
                      max={2.5}
                      step={0.05}
                      value={xParams.amplitude}
                      onChange={(e) =>
                        onChangeX({ ...xParams, amplitude: parseFloat(e.target.value) })
                      }
                      className="w-full slider-3d-cyan cursor-pointer"
                    />
                    <span className="font-mono tabular-nums text-slate-200 w-9 text-right shrink-0">
                      {xParams.amplitude.toFixed(1)}
                    </span>
                  </label>

                  <label className="flex items-center gap-2 text-[11px]">
                    <span className="font-mono text-slate-400 shrink-0">t₀</span>
                    <input
                      type="range"
                      data-ai="input shift" data-unit="s"
                      min={-4.0}
                      max={4.0}
                      step={0.05}
                      value={xParams.shift}
                      onChange={(e) =>
                        onChangeX({ ...xParams, shift: parseFloat(e.target.value) })
                      }
                      className="w-full slider-3d-cyan cursor-pointer"
                    />
                    <span className="font-mono tabular-nums text-slate-200 w-9 text-right shrink-0">
                      {xParams.shift.toFixed(1)}s
                    </span>
                  </label>

                  {xUsesWidth && (
                    <label className="flex items-center gap-2 text-[11px]">
                      <span className="font-mono text-slate-400 shrink-0">W</span>
                      <input
                        type="range"
                        data-ai="input width" data-unit="s"
                        min={0.4}
                        max={5.0}
                        step={0.1}
                        value={xParams.width}
                        onChange={(e) =>
                          onChangeX({ ...xParams, width: parseFloat(e.target.value) })
                        }
                        className="w-full slider-3d-cyan cursor-pointer"
                      />
                      <span className="font-mono tabular-nums text-slate-200 w-9 text-right shrink-0">
                        {xParams.width.toFixed(1)}s
                      </span>
                    </label>
                  )}

                  {xUsesFreq && (
                    <label className="flex items-center gap-2 text-[11px]">
                      <span className="font-mono text-slate-400 shrink-0">f</span>
                      <input
                        type="range"
                        data-ai="input frequency" data-unit="Hz"
                        min={0.25}
                        max={3.0}
                        step={0.05}
                        value={xParams.frequency}
                        onChange={(e) =>
                          onChangeX({ ...xParams, frequency: parseFloat(e.target.value) })
                        }
                        className="w-full slider-3d-cyan cursor-pointer"
                      />
                      <span className="font-mono tabular-nums text-slate-200 w-10 text-right shrink-0">
                        {xParams.frequency.toFixed(1)}Hz
                      </span>
                    </label>
                  )}
                </div>
              </div>

              {/* Right: Impulse Response h(tau) */}
              <div className="space-y-2 lg:border-l lg:border-slate-800 lg:pl-6">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#FB923C] whitespace-nowrap shrink-0">
                    Impulse h(τ)
                  </span>
                  <div className="flex items-center gap-1 overflow-x-auto">
                    {H_PRESETS.map((p) => {
                      const active = hParams.preset === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => onChangeH({ ...hParams, preset: p.id })}
                          className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-[#F97316] text-slate-950 font-semibold'
                              : 'bg-[#1B2538] text-slate-300 hover:text-white'
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => onChangeH(DEFAULT_H_CONT)}
                      title="Reset h(τ)"
                      className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-[#1B2538] transition-colors shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <label className="flex items-center gap-2 text-[11px]">
                    <span className="font-mono text-slate-400 shrink-0">A</span>
                    <input
                      type="range"
                      data-ai="response amplitude"
                      min={-2.5}
                      max={2.5}
                      step={0.05}
                      value={hParams.amplitude}
                      onChange={(e) =>
                        onChangeH({ ...hParams, amplitude: parseFloat(e.target.value) })
                      }
                      className="w-full slider-3d-orange cursor-pointer"
                    />
                    <span className="font-mono tabular-nums text-slate-200 w-9 text-right shrink-0">
                      {hParams.amplitude.toFixed(1)}
                    </span>
                  </label>

                  <label className="flex items-center gap-2 text-[11px]">
                    <span className="font-mono text-slate-400 shrink-0">t₀</span>
                    <input
                      type="range"
                      data-ai="response shift" data-unit="s"
                      min={-4.0}
                      max={4.0}
                      step={0.05}
                      value={hParams.shift}
                      onChange={(e) =>
                        onChangeH({ ...hParams, shift: parseFloat(e.target.value) })
                      }
                      className="w-full slider-3d-orange cursor-pointer"
                    />
                    <span className="font-mono tabular-nums text-slate-200 w-9 text-right shrink-0">
                      {hParams.shift.toFixed(1)}s
                    </span>
                  </label>

                  {hUsesWidth && (
                    <label className="flex items-center gap-2 text-[11px]">
                      <span className="font-mono text-slate-400 shrink-0">W</span>
                      <input
                        type="range"
                        data-ai="response width" data-unit="s"
                        min={0.4}
                        max={5.0}
                        step={0.1}
                        value={hParams.width}
                        onChange={(e) =>
                          onChangeH({ ...hParams, width: parseFloat(e.target.value) })
                        }
                        className="w-full slider-3d-orange cursor-pointer"
                      />
                      <span className="font-mono tabular-nums text-slate-200 w-9 text-right shrink-0">
                        {hParams.width.toFixed(1)}s
                      </span>
                    </label>
                  )}

                  {hUsesDecay && (
                    <label className="flex items-center gap-2 text-[11px]">
                      <span className="font-mono text-slate-400 shrink-0">α</span>
                      <input
                        type="range"
                        data-ai="decay rate"
                        min={0.2}
                        max={3.0}
                        step={0.05}
                        value={hParams.decayRate}
                        onChange={(e) =>
                          onChangeH({ ...hParams, decayRate: parseFloat(e.target.value) })
                        }
                        className="w-full slider-3d-orange cursor-pointer"
                      />
                      <span className="font-mono tabular-nums text-slate-200 w-9 text-right shrink-0">
                        {hParams.decayRate.toFixed(1)}
                      </span>
                    </label>
                  )}

                  {hUsesFreq && (
                    <label className="flex items-center gap-2 text-[11px]">
                      <span className="font-mono text-slate-400 shrink-0">f</span>
                      <input
                        type="range"
                        data-ai="response frequency" data-unit="Hz"
                        min={0.25}
                        max={3.0}
                        step={0.05}
                        value={hParams.frequency}
                        onChange={(e) =>
                          onChangeH({ ...hParams, frequency: parseFloat(e.target.value) })
                        }
                        className="w-full slider-3d-orange cursor-pointer"
                      />
                      <span className="font-mono tabular-nums text-slate-200 w-10 text-right shrink-0">
                        {hParams.frequency.toFixed(1)}Hz
                      </span>
                    </label>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
