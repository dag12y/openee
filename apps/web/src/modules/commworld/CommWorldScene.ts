import * as THREE from 'three';
import { stations } from './broadcast';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CommEquipmentId,
  CommReceiverId,
  CommWorldSnapshot,
  RECEIVERS,
  STATION_POS,
  TOWER_APEX_Y,
  TOWER_POS,
} from './state';
import {
  buildCoverageHeatmapCanvas,
  evaluatePropagation,
  PropagationSample,
  sampleCarPose, patternGain,
  terrainHeightAt,
} from './terrain';
import {
  AnimatedActorRefs,
  buildCommWorldTown,
} from './worldBuilder';
import {
  createProceduralTextures,
  makeStationBadgeTexture,
  ProceduralTextureSet,
  updateStudioMonitorTexture,
} from './textures';
import { buildXRayReceiverAssembly, XRayAssemblyRefs } from './xrayModel';

export interface SceneCallbacks {
  onSelectEquipment: (id: CommEquipmentId) => void;
  onProbeLocation: (x: number, z: number, sample: PropagationSample) => void;
  onCarPoseUpdate: (x: number, z: number, vx: number, vz: number) => void;
  onCameraPoseUpdate: (x: number, z: number, targetX: number, targetZ: number) => void;
  onReceiverProjection?: (x: number, y: number, view: DOMRectReadOnly | null) => void;
  onWebGLFailed: (reason: string) => void;
}

export interface CommWorldController {
  applySnapshot: (snap: CommWorldSnapshot) => void;
  updateLiveWaveform: (samples: Float32Array | null, label: string, accentHex: string) => void;
  jumpCameraToWorldXZ: (x: number, z: number) => void;
  getCarPosition: () => { x: number; z: number };
  dispose: () => void;
}

// Pre-allocated GC-free math temporaries
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();
const _color = new THREE.Color();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function mountCommWorldScene(
  container: HTMLElement,
  initialSnap: CommWorldSnapshot,
  callbacks: SceneCallbacks
): CommWorldController {
  const isSoftwareGl = detectSoftwareGl();

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
  } catch (err) {
    callbacks.onWebGLFailed(err instanceof Error ? err.message : 'WebGL initialization failed.');
    return {
      applySnapshot: () => {},
      updateLiveWaveform: () => {},
      jumpCameraToWorldXZ: () => {},
      getCarPosition: () => ({ x: 0, z: 22 }),
      dispose: () => {},
    };
  }

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.setPixelRatio(
    isSoftwareGl
      ? 1
      : initialSnap.graphicsQuality === 'low'
      ? 1
      : Math.min(window.devicePixelRatio, initialSnap.graphicsQuality === 'high' ? 2 : 1.5)
  );
  renderer.shadowMap.enabled = !isSoftwareGl && initialSnap.graphicsQuality !== 'low';
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setSize(container.clientWidth || 800, container.clientHeight || 600);
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const skyColor = new THREE.Color('#c8dff0');
  scene.background = skyColor;
  scene.fog = new THREE.FogExp2('#c8dff0', 0.0052);

  // Mandatory Studio/Outdoor PMREM Environment Reflection
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  // The studio reflection map is a fill light outdoors. Keep sunlit faces distinct.
  scene.environmentIntensity = 0.24;
  pmrem.dispose();

  // Warm Key Sun + Cool Sky/Ground Fill + Subtle Rim
  const hemiLight = new THREE.HemisphereLight('#d8ecff', '#98a683', 1.05);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight('#fff1d5', 2.25);
  sunLight.position.set(-64, 72, 38);
  sunLight.castShadow = renderer.shadowMap.enabled;
  sunLight.shadow.mapSize.set(1024, 1024);
  const d = 62;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 200;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.03;
  scene.add(sunLight);

  const rimLight = new THREE.DirectionalLight('#93c5fd', 0.45);
  rimLight.position.set(-60, 40, -55);
  scene.add(rimLight);

  const camera = new THREE.PerspectiveCamera(
    46,
    (container.clientWidth || 800) / Math.max(1, container.clientHeight || 600),
    0.25,
    460
  );
  const overviewPosition = new THREE.Vector3(30, 38, 72);
  const overviewTarget = new THREE.Vector3(-1, 6, -2);
  camera.position.copy(overviewPosition);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = !isSoftwareGl;
  controls.dampingFactor = 0.06;
  controls.maxPolarAngle = Math.PI * 0.48;
  controls.minDistance = 4;
  controls.maxDistance = 140;
  controls.target.copy(overviewTarget);

  const textures: ProceduralTextureSet = createProceduralTextures(
    isSoftwareGl ? 1 : renderer.capabilities.getMaxAnisotropy()
  );

  // Build World Town
  const town: AnimatedActorRefs = buildCommWorldTown(scene, textures);

  const tower = town.equipmentMeshes.get('antenna-tower')!;
  const apex = new THREE.Vector3();

  // Procedural Atmospheric Sky Dome (gradient + soft sun disc + horizon haze)
  const skyDomeGeo = new THREE.SphereGeometry(240, 32, 20);
  const skyDomeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color('#4a8fd4') },
      horizonColor: { value: new THREE.Color('#d8eaf6') },
      sunDir: { value: sunLight.position.clone().normalize() },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDir;
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(vWorldPos - cameraPosition);
        float h = pow(clamp(dir.y, 0.0, 1.0), 0.58);
        vec3 col = mix(horizonColor, topColor, h);
        float sunDot = max(dot(dir, sunDir), 0.0);
        col += vec3(1.0, 0.94, 0.78) * pow(sunDot, 18.0) * 0.32;
        col += vec3(1.0, 0.98, 0.9) * smoothstep(0.996, 0.9992, sunDot) * 0.85;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyDomeGeo, skyDomeMat);
  scene.add(skyDome);

  // Soft Drifting Layered Clouds
  const cloudsGroup = new THREE.Group();
  const cloudSprites: { sprite: THREE.Sprite; baseX: number; speed: number }[] = [];
  const cloudConfigs: [number, number, number, number, number, number][] = [
    [-75, 58, -55, 34, 15, 1.1],
    [15, 66, -72, 42, 18, 0.85],
    [82, 54, -22, 32, 14, 1.3],
    [-40, 62, 65, 38, 16, 0.95],
    [52, 68, 55, 36, 15, 0.75],
    [-12, 60, -25, 28, 12, 1.15],
  ];
  for (const [cx, cy, cz, sx, sy, spd] of cloudConfigs) {
    const cMat = new THREE.SpriteMaterial({
      map: textures.cloudMap,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      fog: false,
    });
    const sp = new THREE.Sprite(cMat);
    sp.position.set(cx, cy, cz);
    sp.scale.set(sx, sy, 1);
    cloudsGroup.add(sp);
    cloudSprites.push({ sprite: sp, baseX: cx, speed: spd });
  }
  scene.add(cloudsGroup);

  // Composite Concrete & Steel RF Shielding Barrier (replaces plain translucent box)
  const barrier = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({
    map: textures.barrierMap,
    roughness: 0.78,
    metalness: 0.15,
  });
  const steelMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.42, metalness: 0.78 });
  const barrierCore = new THREE.Mesh(new THREE.BoxGeometry(5.2, 22, 12), wallMat);
  barrierCore.castShadow = true;
  barrierCore.receiveShadow = true;
  barrier.add(barrierCore);
  for (const bz of [-4.8, 0, 4.8]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(6.0, 22.4, 0.65), steelMat);
    beam.position.set(0, 0, bz);
    beam.castShadow = true;
    barrier.add(beam);
  }
  const barrierCap = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.55, 12.6), steelMat);
  barrierCap.position.y = 11.15;
  barrier.add(barrierCap);
  const beaconMatWarn = new THREE.MeshStandardMaterial({ color: '#f59e0b', emissive: '#f59e0b', emissiveIntensity: 1.2 });
  for (const bz of [-5.2, 5.2]) {
    const bLight = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 10), beaconMatWarn);
    bLight.position.set(0, 11.75, bz);
    barrier.add(bLight);
  }

  // Detailed Competing City Station Masts with concrete pad, dipole crossarms & floating frequency badges
  const masts = new THREE.Group();
  const badgeTextures: THREE.CanvasTexture[] = [];
  const mastSteelMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.82, roughness: 0.32 });
  const mastRedMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.48, metalness: 0.35 });
  const padMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.9 });
  for (const station of stations) {
    const y = terrainHeightAt(station.x, station.z);
    const g = new THREE.Group();
    g.position.set(station.x, y, station.z);
    const pad = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.6, 3.2), padMat);
    pad.position.y = 0.3;
    pad.receiveShadow = true;
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.62, 10, 6), mastRedMat);
    lower.position.y = 5.4;
    lower.castShadow = true;
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.32, 8, 6), mastSteelMat);
    upper.position.y = 14.2;
    upper.castShadow = true;
    const cross1 = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 0.14), mastSteelMat);
    cross1.position.y = 16.5;
    const cross2 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 0.12), mastSteelMat);
    cross2.position.y = 14.8;
    const light = new THREE.Mesh(
      new THREE.SphereGeometry(0.65, 12, 12),
      new THREE.MeshBasicMaterial({ color: '#06b6d4' })
    );
    light.position.y = 18.6;
    const badgeTex = makeStationBadgeTexture(station.name, `${(station.hz / 1000).toFixed(0)} kHz`);
    badgeTextures.push(badgeTex);
    const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: badgeTex, transparent: true, depthWrite: false }));
    badge.position.set(0, 21.8, 0);
    badge.scale.set(11.5, 2.85, 1);
    g.add(pad, lower, upper, cross1, cross2, light, badge);
    masts.add(g);
  }
  // Polar field magnitude revolved around the antenna boresight.
  const lobe = new THREE.SphereGeometry(1, 40, 24);
  const vertices = lobe.getAttribute('position');
  for (let i = 0; i < vertices.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(vertices, i);
    v.multiplyScalar(22 * patternGain(Math.acos(v.x)));
    vertices.setXYZ(i, v.x, v.y, v.z);
  }
  const pattern = new THREE.Mesh(lobe, new THREE.MeshBasicMaterial({
    color: '#0891b2', wireframe: true, transparent: true, opacity: 0.22, depthWrite: false,
  }));
  scene.add(pattern, barrier, masts);

  // Build X-Ray Receiver Assembly placed in clean floating showcase space above world
  const xray: XRayAssemblyRefs = buildXRayReceiverAssembly();
  xray.group.position.set(0, 72, 0);
  scene.add(xray.group);

  // Subtle floating studio light dedicated to X-Ray showcase
  const xrayLight = new THREE.PointLight('#ffffff', 2.4, 38);
  xrayLight.position.set(0, 78, 12);
  xrayLight.visible = false;
  scene.add(xrayLight);

  // ===== Conceptual EM Wavefront Rings (from tower apex) =====
  const waveGroup = new THREE.Group();
  const NUM_RINGS = 10;
  const waveRings: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
  const ringGeo = new THREE.TorusGeometry(1, 0.025, 8, 64);
  ringGeo.rotateX(Math.PI / 2);
  for (let i = 0; i < NUM_RINGS; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: '#0284c7',
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.position.set(TOWER_POS.x, TOWER_APEX_Y, TOWER_POS.z);
    waveGroup.add(mesh);
    waveRings.push({ mesh, mat });
  }
  scene.add(waveGroup);

  // Share the exact terrain triangles so coverage follows slopes without
  // bleeding over sidewalks, the road or the water in the park.
  let heatCanvas = buildCoverageHeatmapCanvas(initialSnap.params, 88);
  const heatTex = new THREE.CanvasTexture(heatCanvas);
  heatTex.colorSpace = THREE.SRGBColorSpace;
  const heatMat = new THREE.MeshBasicMaterial({
    map: heatTex,
    transparent: true,
    opacity: 0.60,
    toneMapped: false,
    depthWrite: false,
  });
  const heatMesh = new THREE.Mesh(town.terrain.geometry, heatMat);
  heatMesh.position.y = 0.018;
  heatMesh.visible = initialSnap.layers.coverageMap;
  heatMesh.renderOrder = 2;
  scene.add(heatMesh);

  // ===== Active Signal Ray & Multipath Reflection Arcs =====
  const losLineGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(TOWER_POS.x, TOWER_APEX_Y, TOWER_POS.z),
    new THREE.Vector3(16, 9, -10),
  ]);
  const losLineMat = new THREE.LineBasicMaterial({ color: '#10b981', transparent: true, opacity: 0.9 });
  const losLine = new THREE.Line(losLineGeo, losLineMat);
  scene.add(losLine);

  const multipathGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(TOWER_POS.x, TOWER_APEX_Y, TOWER_POS.z),
    new THREE.Vector3(0, 0.4, -18),
    new THREE.Vector3(16, 9, -10),
  ]);
  const multipathMat = new THREE.LineDashedMaterial({
    color: '#eab308',
    dashSize: 1.4,
    gapSize: 0.9,
    transparent: true,
    opacity: 0.75,
  });
  const multipathLine = new THREE.Line(multipathGeo, multipathMat);
  scene.add(multipathLine);

  // Obstruction marker sphere
  const obsMarker = new THREE.Mesh(
    new THREE.SphereGeometry(0.85, 14, 14),
    new THREE.MeshBasicMaterial({ color: '#ef4444', transparent: true, opacity: 0.85 })
  );
  obsMarker.visible = false;
  scene.add(obsMarker);

  // Selection highlight ring
  const highlightRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.2, 0.14, 8, 32),
    new THREE.MeshBasicMaterial({ color: '#6d28d9', transparent: true, opacity: 0.9 })
  );
  highlightRing.rotation.x = Math.PI / 2;
  highlightRing.visible = false;
  scene.add(highlightRing);

  // Atmospheric noise shimmer particles (visible when AWGN enabled)
  const NOISE_COUNT = 260;
  const noisePositions = new Float32Array(NOISE_COUNT * 3);
  for (let i = 0; i < NOISE_COUNT; i++) {
    noisePositions[i * 3] = (Math.random() - 0.5) * 110;
    noisePositions[i * 3 + 1] = 2 + Math.random() * 28;
    noisePositions[i * 3 + 2] = (Math.random() - 0.5) * 90;
  }
  const noiseGeo = new THREE.BufferGeometry();
  noiseGeo.setAttribute('position', new THREE.BufferAttribute(noisePositions, 3));
  const noiseMat = new THREE.PointsMaterial({
    color: '#f59e0b',
    size: 0.55,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const noisePoints = new THREE.Points(noiseGeo, noiseMat);
  scene.add(noisePoints);

  // Pre-warm shaders on GPU
  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  // ===== State & Camera Transition Controller =====
  let currentSnap = initialSnap;
  let lastHeatKey = '';
  let camTransitionActive = false;
  let userDraggedCamera = false;
  let tourAngle = 0.6;
  let carPhase = 0;
  let driveTime = 0;
  let walkYaw = 0;
  let walkPitch = 0;
  const keysPressed = new Set<string>();
  let carPos = { x: 0, z: 22 };
  let velocity = {x:0, z:0};
  let disposed = false;

  const getFocusWorldTarget = (eqId: CommEquipmentId | null): { pos: THREE.Vector3; camOffset: THREE.Vector3 } => {
    switch (eqId) {
      case 'presenter-mic':
      case 'mixing-console':
        return {
          pos: new THREE.Vector3(STATION_POS.x - 4.8, 2.0, STATION_POS.z - 1.2),
          camOffset: new THREE.Vector3(1.5, 2.2, 8.2),
        };
      case 'msg-generator':
      case 'carrier-generator':
      case 'modulator':
      case 'amplifier':
      case 'transmitter':
        return {
          pos: new THREE.Vector3(STATION_POS.x + 4.2, 2.2, STATION_POS.z - 2.0),
          camOffset: new THREE.Vector3(1.2, 2.6, 9.2),
        };
      case 'antenna-tower':
        return {
          pos: apex.clone().lerp(tower.position, 0.5),
          camOffset: new THREE.Vector3(24, 10, 26),
        };
      case 'rx-residential':
        return {
          pos: new THREE.Vector3(16, 4.5, -10),
          camOffset: new THREE.Vector3(14, 9, 18),
        };
      case 'rx-car':
        return {
          pos: new THREE.Vector3(carPos.x, 2, carPos.z),
          camOffset: new THREE.Vector3(10, 7, 14),
        };
      case 'rx-portable':
        return {
          pos: new THREE.Vector3(currentSnap.world.portableX, 2, currentSnap.world.portableZ),
          camOffset: new THREE.Vector3(10, 6, 13),
        };
      case 'rx-remote':
        return {
          pos: new THREE.Vector3(60, terrainHeightAt(60, -28) + 3, -28),
          camOffset: new THREE.Vector3(14, 9, 18),
        };
      default:
        return {
          pos: overviewTarget,
          camOffset: overviewPosition.clone().sub(overviewTarget),
        };
    }
  };

  const applyCameraModeTarget = (snap: CommWorldSnapshot) => {
    if (snap.xrayMode) {
      _desiredTarget.set(0, 72, 0);
      _desiredCamPos.set(0, 74.5, 19);
      camTransitionActive = true;
      return;
    }
    if (snap.cameraMode === 'aerial') {
      _desiredTarget.set(4, 2, -6);
      _desiredCamPos.set(6, 74, 88);
      camTransitionActive = true;
    } else if (snap.cameraMode === 'orbit') {
      _desiredTarget.copy(overviewTarget);
      _desiredCamPos.copy(overviewPosition);
      camTransitionActive = true;
    } else if (snap.cameraMode === 'walk') {
      const wx = -2;
      const wz = 18;
      _desiredCamPos.set(wx, terrainHeightAt(wx, wz) + 2.1, wz);
      _desiredTarget.set(wx - 4, terrainHeightAt(wx, wz) + 2.0, wz - 12);
      walkYaw = 0.25;
      walkPitch = 0;
      camTransitionActive = true;
    } else if (snap.cameraMode === 'focus') {
      const target = getFocusWorldTarget(snap.focusTargetId ?? snap.selectedEquipmentId);
      _desiredTarget.copy(target.pos);
      _desiredCamPos.copy(target.pos).add(target.camOffset);
      camTransitionActive = true;
    }
  };

  const rebuildHeatmapIfNeeded = (snap: CommWorldSnapshot) => {
    const key = JSON.stringify([snap.params, snap.world]);
    if (key === lastHeatKey) return;
    lastHeatKey = key;
    heatCanvas = buildCoverageHeatmapCanvas(snap.params, 84, snap.world);
    heatTex.image = heatCanvas;
    heatTex.needsUpdate = true;
  };

  const applySnapshot = (snap: CommWorldSnapshot) => {
    const prevMode = currentSnap.cameraMode;
    const prevFocus = currentSnap.focusTargetId;
    const prevXray = currentSnap.xrayMode;
    const moved = currentSnap.world !== snap.world && snap.cameraMode === "focus";
    currentSnap = snap;
    const w = snap.world;
    tower.position.set(w.towerX, terrainHeightAt(w.towerX, w.towerZ), w.towerZ);
    tower.scale.y = w.height / TOWER_APEX_Y;
    apex.copy(tower.position);
    apex.y += w.height;
    masts.visible = w.stations && !snap.xrayMode;
    barrier.visible = w.barrier && !snap.xrayMode;
    barrier.position.set(w.barrierX, terrainHeightAt(w.barrierX, w.barrierZ) + 11, w.barrierZ);
    pattern.visible = w.directional && !snap.xrayMode;
    pattern.position.copy(apex);
    pattern.rotation.y = -w.bearing * Math.PI / 180;
    waveGroup.position.set(w.towerX - TOWER_POS.x, apex.y - TOWER_APEX_Y, w.towerZ - TOWER_POS.z);

    // Graphics quality scaling
    if (!isSoftwareGl) {
      const targetPR = snap.graphicsQuality === 'low' ? 1 : Math.min(window.devicePixelRatio, snap.graphicsQuality === 'high' ? 2 : 1.5);
      renderer.setPixelRatio(targetPR);
      renderer.shadowMap.enabled = snap.graphicsQuality !== 'low';
      sunLight.castShadow = renderer.shadowMap.enabled;
    }

    // Station cutaway when explicitly toggled OR focusing inside station studio/control room
    const insideEq =
      snap.focusTargetId === 'presenter-mic' ||
      snap.focusTargetId === 'mixing-console' ||
      snap.focusTargetId === 'msg-generator' ||
      snap.focusTargetId === 'carrier-generator' ||
      snap.focusTargetId === 'modulator' ||
      snap.focusTargetId === 'amplifier' ||
      snap.focusTargetId === 'transmitter';
    const openRoof = snap.layers.stationCutaway || insideEq;
    town.stationRoof.visible = !openRoof;
    town.stationFrontWall.visible = !openRoof;

    // X-Ray showcase toggle
    xray.group.visible = snap.xrayMode;
    xrayLight.visible = snap.xrayMode;
    skyDome.visible = !snap.xrayMode;
    cloudsGroup.visible = !snap.xrayMode;
    xray.setExplodeFactor(snap.xrayMode ? 0.8 : 0.0, snap.xrayStageId);
    if (snap.xrayMode) {
      scene.background = new THREE.Color('#0f131a');
      scene.fog = new THREE.FogExp2('#0f131a', 0.002);
    } else {
      scene.background = skyColor;
      scene.fog = new THREE.FogExp2('#bcd5eb', 0.0038);
    }

    // Visibility layers
    waveGroup.visible = snap.layers.wavefronts && !snap.xrayMode;
    heatMesh.visible = snap.layers.coverageMap && !snap.xrayMode;
    losLine.visible = snap.layers.obstructionRays && !snap.xrayMode;
    multipathLine.visible = snap.layers.multipath && !snap.xrayMode;
    noisePoints.visible = snap.layers.noiseShimmer && snap.params.awgnEnabled && !snap.xrayMode;
    noiseMat.opacity = Math.min(0.85, 0.16 + snap.params.noiseLevel * 3.0);

    if (snap.layers.coverageMap) {
      rebuildHeatmapIfNeeded(snap);
    }

    if (moved || prevMode !== snap.cameraMode || prevFocus !== snap.focusTargetId || prevXray !== snap.xrayMode) {
      userDraggedCamera = false;
      applyCameraModeTarget(snap);
    }
  };

  // Stop scripted transition when user manually orbits
  controls.addEventListener('start', () => {
    camTransitionActive = false;
    userDraggedCamera = true;
  });

  // ===== Raycasting for Equipment & Terrain Coverage Probing =====
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let pointerDownXY = { x: 0, y: 0 };

  const onPointerDown = (ev: PointerEvent) => {
    pointerDownXY = { x: ev.clientX, y: ev.clientY };
  };

  const onPointerUp = (ev: PointerEvent) => {
    if (Math.hypot(ev.clientX - pointerDownXY.x, ev.clientY - pointerDownXY.y) > 6) return;
    if (currentSnap.xrayMode) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(pointer, camera);
    raycaster.layers.set(1);
    const hits = raycaster.intersectObjects(town.interactiveObjects, true);
    if (hits.length > 0) {
      const eqId = hits[0]!.object.userData.equipmentId as CommEquipmentId | undefined;
      if (eqId) {
        callbacks.onSelectEquipment(eqId);
        return;
      }
    }

    // Fallback: click terrain to probe real propagation SNR at that exact location!
    raycaster.layers.set(0);
    const tHits = raycaster.intersectObject(town.terrain, false);
    if (tHits.length > 0) {
      const pt = tHits[0]!.point;
      const prop = evaluatePropagation(pt.x, pt.z, 1.8, currentSnap.params, undefined, currentSnap.world);
      callbacks.onProbeLocation(pt.x, pt.z, prop);
    }
  };

  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointerup', onPointerUp);

  // First-person keyboard movement
  const onKeyDown = (ev: KeyboardEvent) => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes((ev.target as HTMLElement)?.tagName)) return;
    keysPressed.add(ev.code);
  };
  const onKeyUp = (ev: KeyboardEvent) => {
    keysPressed.delete(ev.code);
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  const onContextLost = (ev: Event) => {
    ev.preventDefault();
    callbacks.onWebGLFailed('WebGL rendering context was lost. Try lowering graphics quality or refreshing.');
  };
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);

  let viewport: DOMRectReadOnly;
  const canvasSize = new THREE.Vector2();
  const resizeObserver = new ResizeObserver(([entry]) => {
    if (disposed || !entry) return;
    const w = container.clientWidth || 800;
    const h = Math.max(1, container.clientHeight || 600);
    // The canvas fills the host. CSS padding reserves space for the course
    // panel inside it, so orbit, focus and pointer picking share one projection.
    const view = entry.contentRect;
    viewport = view;
    canvasSize.set(w, h);
    const visibleHeight = Math.max(view.height, h * 0.25);
    camera.zoom = Math.min(1, visibleHeight / h, view.width / (1.22 * h));
    camera.setViewOffset(w, h, (w - view.width) / 2 - view.x, (h - visibleHeight) / 2 - view.y, w, h);
    renderer.setSize(w, h);
  });
  resizeObserver.observe(container);

  // ===== Animation Loop (software-WebGL safe pacing) =====
  let frameId = 0;
  let lastTime = performance.now();
  let elapsed = 0;
  let lastPoseEmit = 0;

  const afterDraw = (cb: () => void) => {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (disposed) return;
      const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (status === gl.UNSIGNALED) {
        frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 80);
      }
    };
    frameId = window.setTimeout(poll, 5);
  };

  const getActiveRxAnchorWorld = (id: CommReceiverId, out: THREE.Vector3) => {
    const anchor = town.receiverAnchors[id];
    if (anchor) anchor.getWorldPosition(out);
    else out.set(16, 9, -10);
  };

  const tick = (now: number) => {
    if (disposed) return;
    const dt = Math.min(0.08, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    if (currentSnap.isSimulating) {
      elapsed += dt;
      driveTime += dt * currentSnap.world.speed;
    }

    // 1. Animate Cars smoothly around the loop road
    for (const c of town.cars) {
      const p = (((c.isReceiverCar ? driveTime : elapsed) * c.speed + c.loopOffset) % 1 + 1) % 1;
      const pose = sampleCarPose(p);
      c.group.position.set(pose.x, pose.y + 0.1, pose.z);
      c.group.rotation.y = pose.headingRad;
      for (const w of c.wheels) {
        w.rotation.x += dt * (currentSnap.isSimulating ? 6.5 * (c.isReceiverCar ? currentSnap.world.speed : 1) : 0);
      }
      if (c.isReceiverCar) {
        const next = sampleCarPose(p + c.speed * currentSnap.world.speed * 0.01);
        velocity = {x:(next.x - pose.x) * 100, z:(next.z - pose.z) * 100};
        carPhase = p;
        carPos = { x: pose.x, z: pose.z };
      }
    }

    // 2. Animate Pedestrians along park/sidewalk paths
    for (const ped of town.pedestrians) {
      if (ped.group === town.equipmentMeshes.get('rx-portable')) {
        const {portableX: x, portableZ: z} = currentSnap.world;
        ped.group.position.set(x, terrainHeightAt(x, z) + 0.08, z);
        continue;
      }
      const nPts = ped.waypoints.length;
      const raw = (elapsed * ped.speed + ped.progress) * nPts;
      const idx0 = Math.floor(raw) % nPts;
      const idx1 = (idx0 + 1) % nPts;
      const frac = raw - Math.floor(raw);
      _vA.copy(ped.waypoints[idx0]!).lerp(ped.waypoints[idx1]!, frac);
      ped.group.position.set(_vA.x, terrainHeightAt(_vA.x, _vA.z) + 0.08, _vA.z);
      _vB.subVectors(ped.waypoints[idx1]!, ped.waypoints[idx0]!);
      ped.group.rotation.y = Math.atan2(_vB.x, _vB.z);
      const stride = Math.sin(elapsed * 5.2 + ped.progress * 10) * 0.45;
      ped.legL.rotation.x = stride;
      ped.legR.rotation.x = -stride;
      ped.armL.rotation.x = -stride * 0.7;
      ped.armR.rotation.x = stride * 0.5;
    }

    // 3. Animate Studio Presenter, Console VU Bars, Tower Beacon, Flag & Rack Dials
    town.presenterHead.rotation.y = Math.sin(elapsed * 1.4) * 0.22;
    town.presenterHead.rotation.x = Math.sin(elapsed * 2.6) * 0.08;
    town.presenterArmR.rotation.x = -0.6 + Math.sin(elapsed * 3.1) * 0.16;
    town.vuBars.forEach((bar, i) => {
      const amp = 0.4 + 0.9 * Math.abs(Math.sin(elapsed * (3.5 + i * 0.9) + i)) * (0.5 + currentSnap.params.AmV * 0.5);
      bar.scale.y = Math.max(0.2, Math.min(2.0, amp));
    });
    const beaconMat = town.towerBeacon.material as THREE.MeshStandardMaterial;
    beaconMat.emissiveIntensity = 0.6 + 1.4 * Math.pow(0.5 + 0.5 * Math.sin(elapsed * 4.2), 3);
    town.parkFlag.rotation.y = Math.sin(elapsed * 2.8) * 0.18;
    town.equipmentDialKnobs.forEach((k, i) => {
      k.rotation.y = (currentSnap.params.fcHz / 1000 + i) * 0.6;
    });
    if (cloudsGroup.visible) {
      for (const cl of cloudSprites) {
        const span = 220;
        const wrapped = ((((cl.baseX + elapsed * cl.speed) + span * 0.5) % span) + span) % span - span * 0.5;
        cl.sprite.position.x = wrapped;
      }
    }

    // 4. Conceptual EM Wavefront Rings modulated by scheme & TX power
    if (waveGroup.visible) {
      const maxRadius = 24 + (currentSnap.params.txPowerW / 100) * 76;
      const schemeSpeed = currentSnap.params.scheme === 'FM' ? 0.42 : 0.34;
      for (let i = 0; i < NUM_RINGS; i++) {
        const wr = waveRings[i]!;
        const u = (elapsed * schemeSpeed + i / NUM_RINGS) % 1;
        const rad = Math.max(1.2, u * maxRadius);
        wr.mesh.scale.set(rad, 1, rad);
        wr.mesh.position.y = TOWER_APEX_Y - u * 18;
        // AM varies opacity with modulation depth; FM varies color hue subtly!
        const modPulse =
          currentSnap.params.scheme === 'AM'
            ? 0.55 + 0.45 * Math.min(1, currentSnap.params.mu) * Math.sin(elapsed * 6 - i * 0.8)
            : 0.85;
        wr.mat.opacity = Math.max(0, (1 - u) * 0.52 * modPulse);
        if (currentSnap.params.scheme === 'FM' || currentSnap.params.scheme === 'PM') {
          const fmShift = Math.sin(elapsed * 5 - i * 1.1) * (currentSnap.params.deltaFHz / 5000);
          _color.setHSL(0.55 + fmShift * 0.1, 0.82, 0.54);
          wr.mat.color.copy(_color);
        } else if (currentSnap.params.scheme === 'SSB' || currentSnap.params.scheme === 'VSB') {
          wr.mat.color.set('#10b981');
        } else if (currentSnap.params.scheme === 'DSB-SC') {
          wr.mat.color.set('#6d28d9');
        } else {
          wr.mat.color.set(currentSnap.params.mu > 1.01 ? '#ef4444' : '#0284c7');
        }
      }
    }

    // 5. Update LOS / Obstruction Ray & Multipath Arc to Active Receiver
    if (!currentSnap.xrayMode) {
      getActiveRxAnchorWorld(currentSnap.activeReceiverId, _vA);
      const rxMeta = RECEIVERS.find((r) => r.id === currentSnap.activeReceiverId)!;
      const prop = evaluatePropagation(
        _vA.x,
        _vA.z,
        rxMeta.antennaHeightM,
        currentSnap.params,
        rxMeta.id === 'residential' ? 'house-1' : rxMeta.id === 'remote' ? 'remote-cabin' : undefined, currentSnap.world
      );

      const posAttr = losLineGeo.attributes.position as THREE.BufferAttribute;
      posAttr.setXYZ(0, apex.x, apex.y, apex.z);
      posAttr.setXYZ(1, _vA.x, _vA.y, _vA.z);
      posAttr.needsUpdate = true;
      losLineMat.color.set(prop.colorHex);

      if (prop.isObstructed && prop.obstructionPoint && currentSnap.layers.obstructionRays) {
        obsMarker.visible = true;
        obsMarker.position.set(prop.obstructionPoint.x, prop.obstructionPoint.y + 0.6, prop.obstructionPoint.z);
      } else {
        obsMarker.visible = false;
      }

      if (multipathLine.visible) {
        const midX = (apex.x + _vA.x) * 0.5;
        const midZ = (apex.z + _vA.z) * 0.5;
        const mpAttr = multipathGeo.attributes.position as THREE.BufferAttribute;
        mpAttr.setXYZ(0, apex.x, apex.y, apex.z);
        mpAttr.setXYZ(1, midX, terrainHeightAt(midX, midZ) + 0.6, midZ);
        mpAttr.setXYZ(2, _vA.x, _vA.y, _vA.z);
        mpAttr.needsUpdate = true;
        multipathLine.computeLineDistances();
      }
    }

    // 6. Highlight selected equipment / active Follow-the-Signal stage
    if (currentSnap.selectedEquipmentId && !currentSnap.xrayMode) {
      const obj = town.equipmentMeshes.get(currentSnap.selectedEquipmentId);
      if (obj) {
        obj.getWorldPosition(_vC);
        highlightRing.visible = true;
        highlightRing.position.set(_vC.x, _vC.y + 0.55, _vC.z);
        const s = 1 + 0.08 * Math.sin(elapsed * 4);
        highlightRing.scale.set(s, s, s);
      } else {
        highlightRing.visible = false;
      }
    } else {
      highlightRing.visible = false;
    }

    // 7. Noise shimmer drift
    if (noisePoints.visible) {
      noisePoints.rotation.y = elapsed * 0.04;
    }

    // 8. X-Ray pulse beads
    if (xray.group.visible) {
      xray.updatePulse(elapsed);
    }

    // 9. Camera Choreography across all 6 Modes
    if (currentSnap.xrayMode) {
      if (camTransitionActive && !userDraggedCamera) {
        camera.position.lerp(_desiredCamPos, 1 - Math.exp(-5 * dt));
        controls.target.lerp(_desiredTarget, 1 - Math.exp(-5 * dt));
      }
      controls.update();
    } else if (currentSnap.cameraMode === 'tour') {
      tourAngle += dt * 0.2;
      _desiredCamPos.set(Math.cos(tourAngle) * 58, 28 + Math.sin(tourAngle * 2) * 8, Math.sin(tourAngle) * 58);
      _desiredTarget.set(-4, 5, -8);
      camera.position.lerp(_desiredCamPos, 1 - Math.exp(-2.8 * dt));
      controls.target.lerp(_desiredTarget, 1 - Math.exp(-2.8 * dt));
      controls.update();
    } else if (currentSnap.cameraMode === 'follow-car') {
      const pose = sampleCarPose(carPhase);
      const backX = -Math.sin(pose.headingRad) * 14;
      const backZ = -Math.cos(pose.headingRad) * 14;
      _desiredCamPos.set(pose.x + backX, pose.y + 7.5, pose.z + backZ);
      _desiredTarget.set(pose.x, pose.y + 1.5, pose.z);
      camera.position.lerp(_desiredCamPos, 1 - Math.exp(-4.5 * dt));
      controls.target.lerp(_desiredTarget, 1 - Math.exp(-6.0 * dt));
      controls.update();
    } else if (currentSnap.cameraMode === 'walk') {
      const moveSpeed = 14 * dt;
      if (keysPressed.has('KeyQ') || keysPressed.has('ArrowLeft')) walkYaw += dt * 1.8;
      if (keysPressed.has('KeyE') || keysPressed.has('ArrowRight')) walkYaw -= dt * 1.8;
      const fwdX = -Math.sin(walkYaw);
      const fwdZ = -Math.cos(walkYaw);
      const rgtX = Math.cos(walkYaw);
      const rgtZ = -Math.sin(walkYaw);
      let dx = 0;
      let dz = 0;
      if (keysPressed.has('KeyW') || keysPressed.has('ArrowUp')) {
        dx += fwdX * moveSpeed;
        dz += fwdZ * moveSpeed;
      }
      if (keysPressed.has('KeyS') || keysPressed.has('ArrowDown')) {
        dx -= fwdX * moveSpeed;
        dz -= fwdZ * moveSpeed;
      }
      if (keysPressed.has('KeyA')) {
        dx -= rgtX * moveSpeed;
        dz -= rgtZ * moveSpeed;
      }
      if (keysPressed.has('KeyD')) {
        dx += rgtX * moveSpeed;
        dz += rgtZ * moveSpeed;
      }
      const nx = Math.max(-90, Math.min(90, camera.position.x + dx));
      const nz = Math.max(-90, Math.min(90, camera.position.z + dz));
      camera.position.set(nx, terrainHeightAt(nx, nz) + 2.2, nz);
      controls.target.set(nx + fwdX * 10, camera.position.y - 0.15 + walkPitch, nz + fwdZ * 10);
      controls.update();
    } else {
      if (camTransitionActive && !userDraggedCamera) {
        camera.position.lerp(_desiredCamPos, 1 - Math.exp(-4.2 * dt));
        controls.target.lerp(_desiredTarget, 1 - Math.exp(-4.2 * dt));
        if (camera.position.distanceTo(_desiredCamPos) < 0.25) {
          camTransitionActive = false;
        }
      }
      controls.update();
    }

    renderer.render(scene, camera);

    if (viewport && currentSnap.layers.labels && !currentSnap.xrayMode && callbacks.onReceiverProjection) {
      // Project after rendering so the camera matrices include the latest orbit.
      getActiveRxAnchorWorld(currentSnap.activeReceiverId, _vB);
      _vB.project(camera);
      callbacks.onReceiverProjection(
        (1 + _vB.x) * canvasSize.x / 2,
        (1 - _vB.y) * canvasSize.y / 2,
        Math.abs(_vB.z) <= 1 ? viewport : null
      );
    }

    // Throttled pose telemetry for minimap & moving-car propagation readout (~8 Hz)
    if (now - lastPoseEmit > 125) {
      lastPoseEmit = now;
      callbacks.onCarPoseUpdate(carPos.x, carPos.z, velocity.x, velocity.z);
      callbacks.onCameraPoseUpdate(camera.position.x, camera.position.z, controls.target.x, controls.target.z);
    }

    if (isSoftwareGl) afterDraw(() => tick(performance.now()));
    else frameId = requestAnimationFrame(tick);
  };

  applySnapshot(initialSnap);
  frameId = requestAnimationFrame(tick);

  return {
    applySnapshot,
    updateLiveWaveform: (samples, label, accentHex) => {
      updateStudioMonitorTexture(textures, samples, label, accentHex);
    },
    jumpCameraToWorldXZ: (x, z) => {
      const gy = terrainHeightAt(x, z);
      _desiredTarget.set(x, gy + 2.5, z);
      _desiredCamPos.set(x + 16, gy + 22, z + 22);
      userDraggedCamera = false;
      camTransitionActive = true;
    },
    getCarPosition: () => carPos,
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      controls.dispose();
      for (const object of [pattern, skyDome]) {
        object.geometry.dispose();
        object.material.dispose();
      }
      for (const grp of [barrier, masts, cloudsGroup]) {
        grp.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.geometry.dispose();
            const mat = child.material;
            if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
            else mat.dispose();
          } else if (child instanceof THREE.Sprite) {
            child.material.dispose();
          }
        });
      }
      badgeTextures.forEach((t) => t.dispose());
      textures.dispose();
      envTex.dispose();
      heatTex.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
