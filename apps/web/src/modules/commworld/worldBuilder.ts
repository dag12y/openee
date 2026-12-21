import * as THREE from 'three';
import {
  BUILDING_OBSTACLES,
  isInsideBuilding,
  isOnRoad,
  ROAD_LOOP_HALF_X,
  ROAD_LOOP_HALF_Z,
  ROAD_WIDTH,
  sampleCarPose,
  terrainHeightAt,
  WORLD_HALF_SIZE,
} from './terrain';
import { CommEquipmentId, STATION_POS, TOWER_APEX_Y, TOWER_POS } from './state';
import { ProceduralTextureSet, RackTextureKey } from './textures';

export interface AnimatedActorRefs {
  terrain: THREE.Mesh;
  presenterHead: THREE.Object3D;
  presenterArmR: THREE.Object3D;
  vuBars: THREE.Mesh[];
  towerBeacon: THREE.Mesh;
  cars: {
    group: THREE.Group;
    wheels: THREE.Object3D[];
    loopOffset: number;
    speed: number;
    isReceiverCar: boolean;
  }[];
  pedestrians: {
    group: THREE.Group;
    legL: THREE.Object3D;
    legR: THREE.Object3D;
    armL: THREE.Object3D;
    armR: THREE.Object3D;
    waypoints: THREE.Vector3[];
    progress: number;
    speed: number;
  }[];
  stationRoof: THREE.Object3D;
  stationFrontWall: THREE.Object3D;
  houseRoofs: THREE.Object3D[];
  equipmentMeshes: Map<CommEquipmentId, THREE.Object3D>;
  interactiveObjects: THREE.Object3D[];
  receiverAnchors: {
    residential: THREE.Object3D;
    car: THREE.Object3D;
    portable: THREE.Object3D;
    remote: THREE.Object3D;
  };
  equipmentDialKnobs: THREE.Object3D[];
  parkFlag: THREE.Mesh;
}

function tagInteractive(obj: THREE.Object3D, eqId: CommEquipmentId, out: THREE.Object3D[]) {
  obj.userData.equipmentId = eqId;
  obj.traverse((child) => {
    child.userData.equipmentId = eqId;
    if ((child as THREE.Mesh).isMesh) {
      child.layers.enable(1);
    }
  });
  out.push(obj);
}

function makeContactShadow(textures: ProceduralTextureSet, radiusX: number, radiusZ: number, opacity = 0.55): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radiusX * 2, radiusZ * 2), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.025;
  return mesh;
}

/** Bake soft contact shading into the grass once, including on devices without shadow maps. */
function shadeMeadow(map: THREE.CanvasTexture, trees: readonly { x: number; z: number; scale: number }[]) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 2048;
  const ctx = canvas.getContext('2d')!;
  const tile = canvas.width / map.repeat.x;
  for (let row = 0; row < map.repeat.y; row++) {
    for (let col = 0; col < map.repeat.x; col++) {
      ctx.drawImage(map.image, col * tile, row * tile, tile + 1, tile + 1);
    }
  }
  const scale = canvas.width / (2 * WORLD_HALF_SIZE);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(scale, scale);
  ctx.fillStyle = 'rgba(12,35,48,0.5)';
  ctx.shadowColor = 'rgba(8,26,43,0.72)';
  ctx.shadowBlur = 1.6 * scale;
  for (const { x, z, halfW, halfD } of BUILDING_OBSTACLES) {
    ctx.fillRect(x - halfW, z - halfD, halfW * 2 + 0.9, halfD * 2);
  }
  for (const {x, z, scale: size} of trees) {
    ctx.beginPath();
    ctx.ellipse(x + size, z - size * 0.6, size * 2.4, size * 1.3, -0.54, 0, Math.PI * 2);
    ctx.fill();
  }
  map.image = canvas;
  map.repeat.set(1, 1);
  map.needsUpdate = true;
}

/** One faceted mountain silhouette outside the simulated terrain and probe area. */
function buildDistantPeaks(): THREE.Mesh {
  const segments = 256;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const stone = new THREE.Color('#56718c');
  const snow = new THREE.Color('#f2f8ff');
  const color = new THREE.Color();
  for (let i = 0; i < segments; i++) {
    const a = 2 * Math.PI * i / segments;
    const height = 29 + 8 * Math.sin(9 * a) + 5 * Math.cos(19 * a) + 3 * Math.sin(47 * a);
    const radius = 191 + 8 * Math.sin(13 * a);
    const line = 32 + 3 * Math.sin(73 * a);
    const ridge = a + 0.04 * Math.cos(12 * a);
    for (const [r, y, angle] of [
      [radius - 47, -6, a + 0.10],
      [radius - 27, height * 0.62, ridge + 0.04],
      [radius - 9, Math.min(line, height - 1), ridge],
      [radius, height, a],
    ] as const) {
      positions.push(r * Math.cos(angle), y, r * Math.sin(angle));
      color.copy(stone).lerp(snow, THREE.MathUtils.smoothstep(y, line, line + 2));
      colors.push(color.r, color.g, color.b);
    }
    for (let row = 0; row < 3; row++) {
      const v = i * 4 + row;
      const next = ((i + 1) % segments) * 4 + row;
      indices.push(v, next, v + 1, next, next + 1, v + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true }));
}

/** Build the continuous undulating terrain mesh with elevation + slope-based biome vertex colors and bump relief. */
export function buildTerrainMesh(textures: ProceduralTextureSet, segments = 112): THREE.Mesh {
  const size = WORLD_HALF_SIZE * 2;
  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, terrainHeightAt(x, z));
  }
  geo.computeVertexNormals();

  const norms = geo.attributes.normal as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const meadow = new THREE.Color('#c4d894');
  const hillside = new THREE.Color('#83aa89');
  const rock = new THREE.Color('#928c7e');
  const cliff = new THREE.Color('#736e63');
  const snow = new THREE.Color('#d3d8df');

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const slope = 1 - Math.max(0, Math.min(1, norms.getY(i)));

    if (y < 1.2) {
      c.copy(meadow);
      // Subtle radial meadow warmth around the park center
      const d = Math.hypot(x - 4, z - 4);
      if (d < 16) c.lerp(new THREE.Color('#95bb6d'), (1 - d / 16) * 0.35);
    } else if (y < 9) {
      c.copy(meadow).lerp(hillside, (y - 1.2) / 7.8);
    } else if (y < 17.5) {
      c.copy(hillside).lerp(rock, (y - 9) / 8.5);
    } else {
      c.copy(rock).lerp(snow, Math.min(1, (y - 17.5) / 10));
    }
    // Expose warm-gray cliff rock on steeper slopes
    if (slope > 0.14) {
      c.lerp(cliff, Math.min(0.88, (slope - 0.14) / 0.28));
    }
    // Broad bands of meadow and scrub follow the contours of the valley.
    const patch = Math.sin(x * 0.23 + z * 0.14) * Math.cos(z * 0.27 + y * 0.21);
    c.multiplyScalar(0.96 + 0.16 * patch);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.MeshStandardMaterial({
    map: textures.grassMap,
    bumpMap: textures.grassBump,
    bumpScale: 0.22,
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.02,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'commworld-terrain';
  return mesh;
}

/** Build the rounded-rectangle asphalt loop road, raised curbs, continuous corner dashes, crosswalks, signs & streetlights. */
export function buildRoadNetwork(textures: ProceduralTextureSet): THREE.Group {
  const group = new THREE.Group();
  const hx = ROAD_LOOP_HALF_X;
  const hz = ROAD_LOOP_HALF_Z;
  const r = 7;

  const makeRoundedShape = (halfX: number, halfZ: number, rad: number) => {
    const s = new THREE.Shape();
    s.moveTo(-halfX + rad, -halfZ);
    s.lineTo(halfX - rad, -halfZ);
    s.quadraticCurveTo(halfX, -halfZ, halfX, -halfZ + rad);
    s.lineTo(halfX, halfZ - rad);
    s.quadraticCurveTo(halfX, halfZ, halfX - rad, halfZ);
    s.lineTo(-halfX + rad, halfZ);
    s.quadraticCurveTo(-halfX, halfZ, -halfX, halfZ - rad);
    s.lineTo(-halfX, -halfZ + rad);
    s.quadraticCurveTo(-halfX, -halfZ, -halfX + rad, -halfZ);
    return s;
  };

  // Sidewalk ring slightly below asphalt
  const swOuter = makeRoundedShape(hx + ROAD_WIDTH / 2 + 2.0, hz + ROAD_WIDTH / 2 + 2.0, r + 3.0);
  const swInner = makeRoundedShape(hx - ROAD_WIDTH / 2 - 2.0, hz - ROAD_WIDTH / 2 - 2.0, r - 2.8);
  swOuter.holes.push(swInner);
  const swGeo = new THREE.ShapeGeometry(swOuter, 24);
  swGeo.rotateX(-Math.PI / 2);
  const swMat = new THREE.MeshStandardMaterial({
    map: textures.sidewalkMap,
    bumpMap: textures.sidewalkBump,
    bumpScale: 0.08,
    color: '#d8dce2',
    roughness: 0.88,
  });
  const swMesh = new THREE.Mesh(swGeo, swMat);
  swMesh.position.y = 0.07;
  swMesh.receiveShadow = true;
  group.add(swMesh);

  // Thin raised curb lip edging inner and outer road sides
  const curbMat = new THREE.MeshStandardMaterial({ color: '#b9c0c9', roughness: 0.82 });
  const buildCurb = (outer: number, inner: number, radO: number, radI: number) => {
    const o = makeRoundedShape(hx + outer, hz + outer, radO);
    const inn = makeRoundedShape(hx + inner, hz + inner, radI);
    o.holes.push(inn);
    const g = new THREE.ExtrudeGeometry(o, { depth: 0.08, bevelEnabled: false, curveSegments: 24 });
    g.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(g, curbMat);
    m.position.y = 0.14;
    m.receiveShadow = true;
    return m;
  };
  group.add(buildCurb(ROAD_WIDTH / 2 + 0.25, ROAD_WIDTH / 2 - 0.02, r + 1.65, r + 1.38));
  group.add(buildCurb(-ROAD_WIDTH / 2 + 0.02, -ROAD_WIDTH / 2 - 0.25, r - 1.38, r - 1.65));

  // Asphalt road surface with aggregate bump
  const rdOuter = makeRoundedShape(hx + ROAD_WIDTH / 2, hz + ROAD_WIDTH / 2, r + 1.4);
  const rdInner = makeRoundedShape(hx - ROAD_WIDTH / 2, hz - ROAD_WIDTH / 2, r - 1.4);
  rdOuter.holes.push(rdInner);
  const rdGeo = new THREE.ShapeGeometry(rdOuter, 24);
  rdGeo.rotateX(-Math.PI / 2);
  const rdMat = new THREE.MeshStandardMaterial({
    map: textures.asphaltMap,
    bumpMap: textures.asphaltBump,
    bumpScale: 0.09,
    roughness: 0.88,
    metalness: 0.04,
  });
  const rdMesh = new THREE.Mesh(rdGeo, rdMat);
  rdMesh.position.y = 0.1;
  rdMesh.receiveShadow = true;
  group.add(rdMesh);

  // Recover the centerline from the vehicle path, leaving gaps at crossings.
  const dashCount = 62;
  const dashGeo = new THREE.BoxGeometry(0.22, 0.025, 1.68);
  const dashMat = new THREE.MeshStandardMaterial({ color: '#f0ca4a', roughness: 0.7 });
  const dashes = new THREE.InstancedMesh(dashGeo, dashMat, dashCount);
  const dummy = new THREE.Object3D();
  let painted = 0;
  for (let i = 0; i < dashCount; i++) {
    const pose = sampleCarPose(i / dashCount);
    if (Math.abs(pose.x - 4) < 3 || Math.abs(pose.z) < 3) continue;
    const nx = -Math.cos(pose.headingRad);
    const nz = Math.sin(pose.headingRad);
    dummy.position.set(pose.x - nx * 1.25, 0.15, pose.z - nz * 1.25);
    dummy.rotation.set(0, pose.headingRad, 0);
    dummy.updateMatrix();
    dashes.setMatrixAt(painted++, dummy.matrix);
  }
  dashes.count = painted;
  dashes.instanceMatrix.needsUpdate = true;
  dashes.computeBoundingSphere();
  group.add(dashes);

  // Zebra crosswalks on all 4 loop sides
  const stripeMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.76 });
  const addCrosswalk = (cx: number, cz: number, rotY: number) => {
    const cw = new THREE.Group();
    for (let s = -2; s <= 2; s++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.022, ROAD_WIDTH - 0.6), stripeMat);
      bar.position.set(s * 0.9, 0.155, 0);
      cw.add(bar);
    }
    cw.position.set(cx, 0, cz);
    cw.rotation.y = rotY;
    group.add(cw);
  };
  addCrosswalk(4, hz, 0);
  addCrosswalk(4, -hz, 0);
  addCrosswalk(hx, 0, Math.PI / 2);
  addCrosswalk(-hx, 0, Math.PI / 2);

  // Central park paved stone paths leading to the gazebo
  const parkPathMat = new THREE.MeshStandardMaterial({
    map: textures.sidewalkMap,
    bumpMap: textures.sidewalkBump,
    bumpScale: 0.06,
    color: '#d2cabd',
    roughness: 0.9,
  });
  const pCross1 = new THREE.Mesh(new THREE.BoxGeometry(22, 0.08, 2.4), parkPathMat);
  pCross1.position.set(4, 0.05, 4);
  pCross1.receiveShadow = true;
  const pCross2 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.08, 39), parkPathMat);
  pCross2.position.set(4, 0.044, 0);
  pCross2.receiveShadow = true;
  group.add(pCross1, pCross2);

  // Shared forecourt and paths from the shop entrances to the south sidewalk.
  for (const [x, z, width, depth] of [
    [-14, 17.6, 22, 2.9], [-19.8, 15.1, 2, 2.2], [-7.8, 16, 2, 0.5],
    [-19.8, 19.4, 2, 0.9], [-7.8, 19.4, 2, 0.9],
  ] as const) {
    const path = new THREE.Mesh(new THREE.BoxGeometry(width, 0.06, depth), parkPathMat);
    path.position.set(x, 0.04, z);
    path.receiveShadow = true;
    group.add(path);
  }

  // Station driveway connecting to loop road
  const drive = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.09, 6.2), rdMat);
  drive.position.set(-24, 0.09, -11);
  drive.receiveShadow = true;
  group.add(drive);

  // Streetlights with curved neck arms
  const poleMat = new THREE.MeshStandardMaterial({ color: '#272f3b', roughness: 0.42, metalness: 0.78 });
  const lampMat = new THREE.MeshStandardMaterial({
    color: '#fff7d6',
    emissive: '#ffe082',
    emissiveIntensity: 0.7,
    roughness: 0.22,
  });
  const lightCoords: [number, number, number][] = [
    [-20, hz + 3.8, Math.PI],
    [0, hz + 3.8, Math.PI],
    [20, hz + 3.8, Math.PI],
    [-20, -hz - 3.8, 0],
    [4, -hz - 3.8, 0],
    [22, -hz - 3.8, 0],
    [hx + 3.8, -10, -Math.PI / 2],
    [hx + 3.8, 10, -Math.PI / 2],
    [-hx - 3.8, -8, Math.PI / 2],
    [-hx - 3.8, 10, Math.PI / 2],
  ];
  for (const [lx, lz, rot] of lightCoords) {
    const post = new THREE.Group();
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.55, 10), poleMat);
    plinth.position.y = 0.275;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.12, 5.1, 10), poleMat);
    shaft.position.y = 3.0;
    shaft.castShadow = true;
    const neckCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 5.3, 0),
      new THREE.Vector3(0, 5.75, 0.45),
      new THREE.Vector3(0, 5.6, 1.15),
    ]);
    const arm = new THREE.Mesh(new THREE.TubeGeometry(neckCurve, 10, 0.055, 6, false), poleMat);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.58), poleMat);
    housing.position.set(0, 5.52, 1.25);
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.44), lampMat);
    bulb.position.set(0, 5.44, 1.25);
    post.add(plinth, shaft, arm, housing, bulb);
    post.position.set(lx, terrainHeightAt(lx, lz), lz);
    post.rotation.y = rot;
    group.add(post);
  }

  // Subtle roadside stop/street signs near crosswalks
  const signPoleMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.8, roughness: 0.3 });
  const stopFaceMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.5 });
  for (const [sx, sz, srot] of [
    [6.6, hz + 3.4, 0],
    [-hx - 3.4, 3.2, Math.PI / 2],
  ] as const) {
    const sign = new THREE.Group();
    const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.3, 6), signPoleMat);
    sp.position.y = 1.15;
    const oct = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.05, 8), stopFaceMat);
    oct.rotation.x = Math.PI / 2;
    oct.position.y = 2.3;
    sign.add(sp, oct);
    sign.position.set(sx, terrainHeightAt(sx, sz), sz);
    sign.rotation.y = srot;
    group.add(sign);
  }

  return group;
}

/** Build the enterable Radio Broadcasting Station with Recording Studio + TX Control Room interiors. */
function buildBroadcastStation(
  textures: ProceduralTextureSet,
  refs: Pick<
    AnimatedActorRefs,
    'presenterHead' | 'presenterArmR' | 'vuBars' | 'stationRoof' | 'stationFrontWall' | 'equipmentMeshes' | 'interactiveObjects' | 'equipmentDialKnobs'
  >
): THREE.Group {
  const station = new THREE.Group();
  station.position.set(STATION_POS.x, 0, STATION_POS.z);

  const wallMat = new THREE.MeshStandardMaterial({ color: '#ece9e2', roughness: 0.78 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#242933', roughness: 0.45, metalness: 0.36 });
  const floorMat = new THREE.MeshStandardMaterial({
    map: textures.woodDeckMap,
    bumpMap: textures.woodDeckBump,
    bumpScale: 0.05,
    roughness: 0.7,
  });
  const acousticMat = new THREE.MeshStandardMaterial({ map: textures.acousticFoamMap, roughness: 0.96 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#bae6fd',
    roughness: 0.08,
    metalness: 0.05,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
  });
  const metalRackMat = new THREE.MeshStandardMaterial({ color: '#1b2029', roughness: 0.38, metalness: 0.72 });
  const accentBlue = new THREE.MeshStandardMaterial({ color: '#0284c7', emissive: '#0284c7', emissiveIntensity: 0.25, roughness: 0.35 });
  const accentGreen = new THREE.MeshStandardMaterial({ color: '#10b981', emissive: '#10b981', emissiveIntensity: 0.35, roughness: 0.35 });
  const accentAmber = new THREE.MeshStandardMaterial({ color: '#d97706', emissive: '#d97706', emissiveIntensity: 0.25, roughness: 0.35 });

  // Contact shadow & foundation slab (18 x 13 m)
  station.add(makeContactShadow(textures, 10.6, 8.0, 0.36));
  const slab = new THREE.Mesh(new THREE.BoxGeometry(18.6, 0.36, 13.6), trimMat);
  slab.position.y = 0.18;
  slab.receiveShadow = true;
  slab.castShadow = true;
  station.add(slab);

  const floor = new THREE.Mesh(new THREE.BoxGeometry(17.4, 0.08, 12.4), floorMat);
  floor.position.y = 0.38;
  floor.receiveShadow = true;
  station.add(floor);

  // Subtle floor cable tray stripe in TX room
  const controlFloorMat = new THREE.MeshStandardMaterial({ color: '#2b323d', roughness: 0.8 });
  const controlFloor = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.09, 12.2), controlFloorMat);
  controlFloor.position.set(4.35, 0.385, 0);
  controlFloor.receiveShadow = true;
  station.add(controlFloor);

  // Back & side exterior walls
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(18, 5.0, 0.42), wallMat);
  backWall.position.set(0, 2.86, -6.2);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.42, 5.0, 12.8), wallMat);
  leftWall.position.set(-8.8, 2.86, 0);
  leftWall.castShadow = true;
  leftWall.receiveShadow = true;
  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.42, 5.0, 12.8), wallMat);
  rightWall.position.set(8.8, 2.86, 0);
  rightWall.castShadow = true;
  rightWall.receiveShadow = true;
  station.add(backWall, leftWall, rightWall);

  // Acoustic panels + warm vertical timber slats lining Recording Studio
  const acBack = new THREE.Mesh(new THREE.BoxGeometry(7.8, 3.6, 0.14), acousticMat);
  acBack.position.set(-4.5, 2.9, -5.9);
  const acLeft = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.6, 10.6), acousticMat);
  acLeft.position.set(-8.5, 2.9, 0);
  station.add(acBack, acLeft);

  const slatMat = new THREE.MeshStandardMaterial({ color: '#9c6e44', roughness: 0.72 });
  for (let i = 0; i < 6; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.6, 0.1), slatMat);
    slat.position.set(-7.6 + i * 1.24, 2.9, -5.78);
    station.add(slat);
  }

  // Studio wall clock
  const studioClock = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.42, 0.08, 20),
    new THREE.MeshStandardMaterial({ map: textures.clockFaceMap, roughness: 0.35 })
  );
  studioClock.rotation.x = Math.PI / 2;
  studioClock.position.set(-4.5, 4.35, -5.88);
  station.add(studioClock);

  // Interior overhead studio track lighting rail (stays visible during cutaway!)
  const railMat = new THREE.MeshStandardMaterial({ color: '#181c24', metalness: 0.75, roughness: 0.35 });
  const rail = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.1, 0.16), railMat);
  rail.position.set(0, 5.1, -1.6);
  const lampGlowMat = new THREE.MeshStandardMaterial({ color: '#fef3c4', emissive: '#fde68a', emissiveIntensity: 1.0 });
  for (const lx of [-5.2, -3.2, 2.6, 5.2]) {
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.28, 10), railMat);
    can.position.set(lx, 4.94, -1.6);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.12, 10), lampGlowMat);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(lx, 4.79, -1.6);
    station.add(can, lens);
  }
  station.add(rail);

  // Glass partition between Recording Studio & TX Control Room
  const divBase = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.4, 12.0), trimMat);
  divBase.position.set(-0.2, 1.1, 0);
  const divGlass = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.9, 10.0), glassMat);
  divGlass.position.set(-0.2, 3.25, 0);
  divGlass.renderOrder = 3;
  station.add(divBase, divGlass);

  // Removable Front Facade Wall (hidden automatically in cutaway/interior view)
  const frontGroup = new THREE.Group();
  const fwLeft = new THREE.Mesh(new THREE.BoxGeometry(6.8, 5.0, 0.4), wallMat);
  fwLeft.position.set(-5.6, 2.86, 6.2);
  fwLeft.castShadow = true;
  const fwRight = new THREE.Mesh(new THREE.BoxGeometry(6.8, 5.0, 0.4), wallMat);
  fwRight.position.set(5.6, 2.86, 6.2);
  fwRight.castShadow = true;
  const fwTop = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.8, 0.4), wallMat);
  fwTop.position.set(0, 4.46, 6.2);
  const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(3.8, 3.1, 0.14), glassMat);
  doorGlass.position.set(0, 1.95, 6.2);
  const studioWin = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.2, 0.14), glassMat);
  studioWin.position.set(-5.6, 2.6, 6.42);
  // Crisp backlit "ON AIR" signboard texture!
  const signBox = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.85, 0.25), new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.4 }));
  signBox.position.set(0, 4.48, 6.52);
  const onAirFace = new THREE.Mesh(
    new THREE.PlaneGeometry(3.16, 0.72),
    new THREE.MeshBasicMaterial({ map: textures.onAirMap })
  );
  onAirFace.position.set(0, 4.48, 6.66);
  // Small green entry awning
  const entryAwning = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.14, 1.35), trimMat);
  entryAwning.position.set(0, 3.55, 6.95);
  frontGroup.add(fwLeft, fwRight, fwTop, doorGlass, studioWin, signBox, onAirFace, entryAwning);
  station.add(frontGroup);
  refs.stationFrontWall = frontGroup;

  // Removable Architectural Roof with trim fascia, skylight & HVAC
  const roofGroup = new THREE.Group();
  const roofSlab = new THREE.Mesh(new THREE.BoxGeometry(19.2, 0.45, 14.2), trimMat);
  roofSlab.position.y = 5.58;
  roofSlab.castShadow = true;
  roofSlab.receiveShadow = true;
  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(18.0, 0.18, 13.0), new THREE.MeshStandardMaterial({ color: '#3b4250', roughness: 0.8 }));
  roofCap.position.y = 5.88;
  const skylight = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.28, 4.2), glassMat);
  skylight.position.set(0, 5.95, 0);
  const acUnit = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.1, 1.8), new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.55, metalness: 0.3 }));
  acUnit.position.set(5.4, 6.42, -3.2);
  acUnit.castShadow = true;
  roofGroup.add(roofSlab, roofCap, skylight, acUnit);
  station.add(roofGroup);
  refs.stationRoof = roofGroup;

  // ===== RECORDING STUDIO INTERIOR (Left Room) =====
  const desk = new THREE.Group();
  const deskTop = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.18, 2.7), floorMat);
  deskTop.position.set(0, 1.25, 0);
  deskTop.castShadow = true;
  deskTop.receiveShadow = true;
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.2, 2.2), trimMat);
  legL.position.set(-2.5, 0.6, 0);
  const legR = legL.clone();
  legR.position.x = 2.5;
  const modesty = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.72, 0.1), trimMat);
  modesty.position.set(0, 0.76, 0.9);
  desk.add(deskTop, legL, legR, modesty);
  desk.position.set(-4.5, 0.4, -1.2);
  station.add(desk);

  // Nearfield Studio Monitor Speakers flanking desk
  const spkMat = new THREE.MeshStandardMaterial({ color: '#181c22', roughness: 0.55, metalness: 0.25 });
  const coneMat = new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.45 });
  for (const sx of [-6.95, -2.05]) {
    const spk = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.82, 0.54), spkMat);
    const woofer = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.06, 14), coneMat);
    woofer.rotation.x = Math.PI / 2;
    woofer.position.set(0, -0.1, 0.26);
    const tweeter = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 12), trimMat);
    tweeter.rotation.x = Math.PI / 2;
    tweeter.position.set(0, 0.22, 0.26);
    spk.add(box, woofer, tweeter);
    spk.position.set(sx, 2.15, -1.7);
    spk.rotation.y = sx < -4.5 ? 0.28 : -0.28;
    station.add(spk);
  }

  // Live Studio Computer Monitor
  const monStand = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.16, 0.55, 8), trimMat);
  monStand.position.set(-3.4, 1.9, -1.7);
  const monFrame = new THREE.Mesh(new THREE.BoxGeometry(2.14, 1.18, 0.12), trimMat);
  monFrame.position.set(-3.4, 2.45, -1.7);
  const monScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(1.96, 0.99),
    new THREE.MeshBasicMaterial({ map: textures.studioMonitorMap })
  );
  monScreen.position.set(-3.4, 2.45, -1.62);
  station.add(monStand, monFrame, monScreen);

  // Audio Mixing Console (interactive)
  const consoleGroup = new THREE.Group();
  consoleGroup.position.set(-5.6, 1.72, -0.7);
  const conBase = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.24, 1.2), metalRackMat);
  conBase.rotation.x = 0.2;
  consoleGroup.add(conBase);
  for (let i = 0; i < 6; i++) {
    const fader = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.24), i % 2 === 0 ? accentBlue : accentAmber);
    fader.position.set(-0.75 + i * 0.3, 0.18, 0.1);
    consoleGroup.add(fader);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.35, 0.08), accentGreen.clone());
    bar.position.set(-0.75 + i * 0.3, 0.28, -0.4);
    consoleGroup.add(bar);
    refs.vuBars.push(bar);
  }
  station.add(consoleGroup);
  refs.equipmentMeshes.set('mixing-console', consoleGroup);
  tagInteractive(consoleGroup, 'mixing-console', refs.interactiveObjects);

  // Studio Condenser Microphone on boom arm (interactive)
  const micGroup = new THREE.Group();
  micGroup.position.set(-4.6, 1.65, -0.6);
  const arm1 = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.15, 8), trimMat);
  arm1.position.set(0, 0.55, 0.15);
  arm1.rotation.z = -0.35;
  const micBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.12, 0.42, 12),
    new THREE.MeshStandardMaterial({ color: '#cfd5dd', roughness: 0.22, metalness: 0.9 })
  );
  micBody.position.set(0.22, 1.05, 0.32);
  micBody.rotation.z = Math.PI / 2;
  const popFilter = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.22, 0.03, 14),
    new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.9 })
  );
  popFilter.rotation.z = Math.PI / 2;
  popFilter.position.set(0.02, 1.05, 0.32);
  micGroup.add(arm1, micBody, popFilter);
  station.add(micGroup);
  refs.equipmentMeshes.set('presenter-mic', micGroup);
  tagInteractive(micGroup, 'presenter-mic', refs.interactiveObjects);

  // Full Articulated Radio Presenter + Swivel 5-star Caster Chair
  const presenter = new THREE.Group();
  presenter.position.set(-4.6, 0.42, -3.15);
  const chairHub = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.62, 10), trimMat);
  chairHub.position.y = 0.36;
  presenter.add(chairHub);
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.62), trimMat);
    spoke.position.set(Math.sin(a) * 0.28, 0.08, Math.cos(a) * 0.28);
    spoke.rotation.y = a;
    const wheel = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), metalRackMat);
    wheel.position.set(Math.sin(a) * 0.56, 0.06, Math.cos(a) * 0.56);
    presenter.add(spoke, wheel);
  }
  const chairSeat = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.16, 0.88), trimMat);
  chairSeat.position.y = 0.72;
  const chairBack = new THREE.Mesh(new THREE.BoxGeometry(0.88, 1.18, 0.16), trimMat);
  chairBack.position.set(0, 1.38, -0.4);
  const jacketMat = new THREE.MeshStandardMaterial({ color: '#334e7b', roughness: 0.72 });
  const skinMat = new THREE.MeshStandardMaterial({ color: '#d7a885', roughness: 0.68 });
  const jeansMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.85 });

  // Seated legs & shoes
  for (const lx of [-0.2, 0.2]) {
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.68), jeansMat);
    thigh.position.set(lx, 0.88, 0.28);
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.68, 0.2), jeansMat);
    shin.position.set(lx, 0.45, 0.54);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.34), trimMat);
    shoe.position.set(lx, 0.06, 0.62);
    presenter.add(thigh, shin, shoe);
  }

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.08, 0.42), jacketMat);
  torso.position.set(0, 1.46, 0);
  torso.castShadow = true;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.22, 10), skinMat);
  neck.position.set(0, 2.02, 0.02);

  const head = new THREE.Group();
  head.position.set(0, 2.3, 0.05);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 12), skinMat);
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.335, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
    new THREE.MeshStandardMaterial({ color: '#2b221e', roughness: 0.85 })
  );
  hair.position.y = 0.04;
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#111827' });
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.036, 6, 6), eyeMat);
  eyeL.position.set(-0.1, 0.02, 0.29);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.1;
  const hpBand = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.042, 8, 18, Math.PI), trimMat);
  const hpEarL = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 12), accentBlue);
  hpEarL.rotation.z = Math.PI / 2;
  hpEarL.position.set(-0.35, 0, 0);
  const hpEarR = hpEarL.clone();
  hpEarR.position.x = 0.35;
  head.add(skull, hair, eyeL, eyeR, hpBand, hpEarL, hpEarR);

  // BOTH arms pivoted at shoulders
  const armL = new THREE.Group();
  armL.position.set(-0.48, 1.88, 0.02);
  const armLMesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.68, 0.2), jacketMat);
  armLMesh.position.set(0, -0.32, 0.12);
  const handL = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), skinMat);
  handL.position.set(0, -0.66, 0.22);
  armL.rotation.x = -0.78;
  armL.add(armLMesh, handL);

  const armR = new THREE.Group();
  armR.position.set(0.48, 1.88, 0.02);
  const armRMesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.68, 0.2), jacketMat);
  armRMesh.position.set(0, -0.32, 0.12);
  const handR = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), skinMat);
  handR.position.set(0, -0.66, 0.22);
  armR.rotation.x = -0.6;
  armR.add(armRMesh, handR);

  presenter.add(chairSeat, chairBack, torso, neck, head, armL, armR);
  station.add(presenter);
  refs.presenterHead = head;
  refs.presenterArmR = armR;

  // ===== TRANSMISSION CONTROL ROOM (Right Room: x in [0.5, 8.2]) =====
  const rackSpecs: { id: RackTextureKey; x: number; z: number }[] = [
    { id: 'msg-generator', x: 2.0, z: -4.2 },
    { id: 'carrier-generator', x: 4.1, z: -4.2 },
    { id: 'modulator', x: 6.2, z: -4.2 },
    { id: 'amplifier', x: 2.8, z: 0.7 },
    { id: 'transmitter', x: 5.7, z: 0.7 },
  ];

  for (const spec of rackSpecs) {
    const rack = new THREE.Group();
    rack.position.set(spec.x, 0.42, spec.z);
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.62, 3.2, 1.28), metalRackMat);
    body.position.y = 1.6;
    body.castShadow = true;
    body.receiveShadow = true;
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(1.48, 0.74),
      new THREE.MeshBasicMaterial({ map: textures.rackFaceMaps[spec.id] })
    );
    face.position.set(0, 2.55, 0.648);
    const dial1 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.12, 12),
      new THREE.MeshStandardMaterial({ color: '#e5e7eb', metalness: 0.78, roughness: 0.22 })
    );
    dial1.rotation.x = Math.PI / 2;
    dial1.position.set(-0.38, 1.72, 0.66);
    const dial2 = dial1.clone();
    dial2.position.x = 0.38;
    refs.equipmentDialKnobs.push(dial1, dial2);

    const meterScreen = new THREE.Mesh(
      new THREE.BoxGeometry(1.22, 0.42, 0.06),
      new THREE.MeshStandardMaterial({ color: '#0f172a', emissive: '#0ea5e9', emissiveIntensity: 0.38, roughness: 0.28 })
    );
    meterScreen.position.set(0, 1.15, 0.64);
    rack.add(body, face, dial1, dial2, meterScreen);
    station.add(rack);
    refs.equipmentMeshes.set(spec.id, rack);
    tagInteractive(rack, spec.id, refs.interactiveObjects);
  }

  // Overhead signal-chain patch cables linking MSG -> OSC -> MOD -> AMP -> TX -> coax!
  const addCable = (pts: THREE.Vector3[], color: string, rad = 0.065) => {
    const curve = new THREE.CatmullRomCurve3(pts);
    const mesh = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 16, rad, 8, false),
      new THREE.MeshStandardMaterial({ color, roughness: 0.38, metalness: 0.45 })
    );
    station.add(mesh);
  };
  addCable([new THREE.Vector3(2.0, 3.62, -4.2), new THREE.Vector3(3.05, 4.1, -4.2), new THREE.Vector3(4.1, 3.62, -4.2)], '#38bdf8');
  addCable([new THREE.Vector3(4.1, 3.62, -4.2), new THREE.Vector3(5.15, 4.1, -4.2), new THREE.Vector3(6.2, 3.62, -4.2)], '#f59e0b');
  addCable([new THREE.Vector3(6.2, 3.62, -4.2), new THREE.Vector3(4.6, 4.3, -1.8), new THREE.Vector3(2.8, 3.62, 0.7)], '#8b5cf6');
  addCable([new THREE.Vector3(2.8, 3.62, 0.7), new THREE.Vector3(4.25, 4.15, 0.7), new THREE.Vector3(5.7, 3.62, 0.7)], '#10b981');
  addCable(
    [new THREE.Vector3(5.7, 3.62, 0.7), new THREE.Vector3(8.0, 4.6, -4.2), new THREE.Vector3(8.0, 4.6, -8.0)],
    '#111827',
    0.13
  );

  return station;
}

/** Build the tall lattice steel Broadcasting Antenna Tower with guy wires and aviation beacon. */
function buildAntennaTower(refs: Pick<AnimatedActorRefs, 'towerBeacon' | 'equipmentMeshes' | 'interactiveObjects'>): THREE.Group {
  const tower = new THREE.Group();
  const baseY = terrainHeightAt(TOWER_POS.x, TOWER_POS.z);
  tower.position.set(TOWER_POS.x, baseY, TOWER_POS.z);

  const steelMat = new THREE.MeshStandardMaterial({ color: '#cfd6df', roughness: 0.3, metalness: 0.85 });
  const redSteelMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.42, metalness: 0.4 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.9 });

  const pad = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.7, 5.6), concreteMat);
  pad.position.y = 0.35;
  pad.receiveShadow = true;
  pad.castShadow = true;
  tower.add(pad);

  const height = TOWER_APEX_Y - baseY - 4.0;
  const rBottom = 2.0;
  const rTop = 0.42;
  const legCorners = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];

  const addBeam = (a: THREE.Vector3, b: THREE.Vector3, radius: number, mat: THREE.Material) => {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 6), mat);
    beam.position.copy(a).add(b).multiplyScalar(0.5);
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    beam.castShadow = true;
    tower.add(beam);
  };

  for (const [cx, cz] of legCorners) {
    addBeam(
      new THREE.Vector3(cx! * rBottom, 0.7, cz! * rBottom),
      new THREE.Vector3(cx! * rTop, height, cz! * rTop),
      0.13,
      steelMat
    );
  }

  const levels = 7;
  for (let i = 0; i < levels; i++) {
    const t0 = i / levels;
    const t1 = (i + 1) / levels;
    const y0 = 0.7 + t0 * (height - 0.7);
    const y1 = 0.7 + t1 * (height - 0.7);
    const r0 = rBottom + (rTop - rBottom) * t0;
    const r1 = rBottom + (rTop - rBottom) * t1;
    const tierMat = i % 2 === 0 ? redSteelMat : steelMat;
    for (let k = 0; k < 4; k++) {
      const [x0, z0] = legCorners[k]!;
      const [x1, z1] = legCorners[(k + 1) % 4]!;
      const pA = new THREE.Vector3(x0! * r0, y0, z0! * r0);
      const pB = new THREE.Vector3(x1! * r0, y0, z1! * r0);
      const pC = new THREE.Vector3(x1! * r1, y1, z1! * r1);
      addBeam(pA, pB, 0.11, tierMat);
      addBeam(pA, pC, 0.075, tierMat);
      addBeam(pB, new THREE.Vector3(x0! * r1, y1, z0! * r1), 0.075, tierMat);
    }
  }

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.24, 4.4, 8), redSteelMat);
  mast.position.y = height + 2.0;
  mast.castShadow = true;
  tower.add(mast);

  const dish = new THREE.Mesh(
    new THREE.SphereGeometry(0.95, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.42),
    new THREE.MeshStandardMaterial({ color: '#f3f4f6', roughness: 0.35, metalness: 0.5, side: THREE.DoubleSide })
  );
  dish.position.set(0.95, height * 0.72, 0.9);
  dish.rotation.set(0, -Math.PI * 0.25, -Math.PI * 0.5);
  tower.add(dish);

  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.34, 12, 12),
    new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 1.5, roughness: 0.2 })
  );
  beacon.position.y = height + 4.25;
  tower.add(beacon);
  refs.towerBeacon = beacon;

  const wireMat = new THREE.LineBasicMaterial({ color: '#475569', transparent: true, opacity: 0.65 });
  for (let a = 0; a < 3; a++) {
    const ang = (a * Math.PI * 2) / 3 + 0.3;
    const gx = Math.cos(ang) * 10.5;
    const gz = Math.sin(ang) * 10.5;
    const anchorY = terrainHeightAt(TOWER_POS.x + gx, TOWER_POS.z + gz) - baseY;
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, height * 0.8, 0),
      new THREE.Vector3(gx, anchorY, gz),
    ]);
    tower.add(new THREE.Line(geo, wireMat));
  }

  refs.equipmentMeshes.set('antenna-tower', tower);
  tagInteractive(tower, 'antenna-tower', refs.interactiveObjects);
  return tower;
}

/** Build a composite residential house with porch, windows/sills/mullions, chimney cap, yard hedges, and optional interior room. */
function buildHouse(
  x: number,
  z: number,
  w: number,
  d: number,
  h: number,
  wallColor: string,
  roofColor: string,
  textures: ProceduralTextureSet,
  withReceiverRadio = false
): { group: THREE.Group; roof: THREE.Object3D; anchor?: THREE.Object3D } {
  const g = new THREE.Group();
  g.position.set(x, terrainHeightAt(x, z), z);
  g.add(makeContactShadow(textures, w * 0.62, d * 0.62, 0.32));

  const wallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.82 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#f4f3ef', roughness: 0.62 });
  const winMat = new THREE.MeshStandardMaterial({ color: '#4e80ab', roughness: 0.14, metalness: 0.38 });
  const roofMat = new THREE.MeshStandardMaterial({
    map: textures.roofTileMap,
    bumpMap: textures.roofTileBump,
    bumpScale: 0.14,
    color: roofColor,
    roughness: 0.82,
  });
  const doorMat = new THREE.MeshStandardMaterial({ color: '#6b4226', roughness: 0.72 });

  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.38, 0.46, d + 0.38),
    new THREE.MeshStandardMaterial({ color: '#8a8d91', roughness: 0.92 })
  );
  plinth.position.y = 0.23;
  g.add(plinth);

  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
  body.position.y = h / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Front door, awning, steps & mailbox
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.12, 2.05, 0.14), doorMat);
  door.position.set(-w * 0.18, 1.2, d / 2 + 0.04);
  const step = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.22, 0.95), new THREE.MeshStandardMaterial({ color: '#a1a1aa', roughness: 0.9 }));
  step.position.set(-w * 0.18, 0.11, d / 2 + 0.5);
  const awning = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.14, 1.0), roofMat);
  awning.position.set(-w * 0.18, 2.42, d / 2 + 0.48);
  awning.rotation.x = 0.15;
  g.add(door, step, awning);

  // Framed windows with sills & cross mullions
  for (const zSign of [1, -1]) {
    for (const xOff of [-w * 0.25, w * 0.25]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.28, 1.18, 0.12), winMat);
      win.position.set(xOff, h * 0.63, zSign * (d / 2 + 0.03));
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.48, 1.38, 0.06), trimMat);
      frame.position.set(xOff, h * 0.63, zSign * (d / 2 + 0.01));
      const sill = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.1, 0.22), trimMat);
      sill.position.set(xOff, h * 0.63 - 0.68, zSign * (d / 2 + 0.08));
      const mullV = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.2, 0.16), trimMat);
      mullV.position.set(xOff, h * 0.63, zSign * (d / 2 + 0.04));
      g.add(frame, win, sill, mullV);
    }
  }

  // Front hedge shrubs flanking entrance
  const hedgeMat = new THREE.MeshStandardMaterial({ color: '#4d7c43', roughness: 0.9 });
  for (const hx of [-w * 0.36, w * 0.32]) {
    const hedge = new THREE.Mesh(new THREE.SphereGeometry(0.62, 10, 8), hedgeMat);
    hedge.scale.set(1.4, 0.72, 0.85);
    hedge.position.set(hx, 0.42, d / 2 + 0.72);
    hedge.castShadow = true;
    g.add(hedge);
  }

  // Pitched hipped roof group with chimney cap
  const roof = new THREE.Group();
  const roofGeo = new THREE.ConeGeometry(Math.hypot(w, d) * 0.58, 2.9, 4);
  roofGeo.rotateY(Math.PI / 4);
  const roofMesh = new THREE.Mesh(roofGeo, roofMat);
  roofMesh.position.y = h + 1.4;
  roofMesh.castShadow = true;
  roofMesh.receiveShadow = true;
  const chim = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.8, 0.72), new THREE.MeshStandardMaterial({ color: '#786b60', roughness: 0.92 }));
  chim.position.set(w * 0.22, h + 1.65, -d * 0.16);
  chim.castShadow = true;
  const chimCap = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.14, 0.92), trimMat);
  chimCap.position.set(w * 0.22, h + 2.58, -d * 0.16);
  roof.add(chim, chimCap, roofMesh);

  // Rooftop Yagi/dipole antenna
  const antMat = new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.28, metalness: 0.85 });
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 3.0, 6), antMat);
  mast.position.set(-w * 0.18, h + 2.8, d * 0.12);
  const cross1 = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.8, 6), antMat);
  cross1.rotation.z = Math.PI / 2;
  cross1.position.set(-w * 0.18, h + 3.9, d * 0.12);
  const cross2 = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.15, 6), antMat);
  cross2.rotation.z = Math.PI / 2;
  cross2.position.set(-w * 0.18, h + 3.4, d * 0.12);
  roof.add(mast, cross1, cross2);
  g.add(roof);

  let anchor: THREE.Object3D | undefined;
  if (withReceiverRadio) {
    // Porch mailbox
    const mbPost = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.0, 0.08), trimMat);
    mbPost.position.set(w * 0.42, 0.5, d / 2 + 1.1);
    const mbBox = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.42), new THREE.MeshStandardMaterial({ color: '#2563eb', roughness: 0.45 }));
    mbBox.position.set(w * 0.42, 1.08, d / 2 + 1.1);
    g.add(mbPost, mbBox);

    // Porch glowing table radio badge
    const radioBox = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.45, 0.36), new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.4, metalness: 0.4 }));
    radioBox.position.set(w * 0.22, 1.45, d / 2 + 0.32);
    const dial = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 0.05), new THREE.MeshStandardMaterial({ color: '#10b981', emissive: '#10b981', emissiveIntensity: 0.85 }));
    dial.position.set(w * 0.22, 1.5, d / 2 + 0.5);
    g.add(radioBox, dial);

    anchor = new THREE.Object3D();
    anchor.position.set(-w * 0.18, h + 4.1, d * 0.12);
    g.add(anchor);
  }

  return { group: g, roof, ...(anchor ? { anchor } : {}) };
}

/** Build a commercial storefront building (flat parapet roof, big glazed display window, striped fabric awning, planters). */
function buildShop(
  x: number,
  z: number,
  w: number,
  d: number,
  h: number,
  wallColor: string,
  awningMap: THREE.CanvasTexture,
  textures: ProceduralTextureSet
): { group: THREE.Group; roof: THREE.Object3D } {
  const g = new THREE.Group();
  g.position.set(x, terrainHeightAt(x, z), z);
  g.add(makeContactShadow(textures, w * 0.62, d * 0.62, 0.32));

  const wallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.78 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.5, metalness: 0.2 });
  const shopGlass = new THREE.MeshStandardMaterial({
    color: '#fef3c7',
    emissive: '#fbbf24',
    emissiveIntensity: 0.16,
    roughness: 0.12,
    metalness: 0.3,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
  body.position.y = h / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Large glazed front storefront display windows + door
  const displayL = new THREE.Mesh(new THREE.BoxGeometry(w * 0.42, 2.4, 0.1), shopGlass);
  displayL.position.set(-w * 0.2, 1.5, d / 2 + 0.04);
  const displayR = new THREE.Mesh(new THREE.BoxGeometry(w * 0.28, 2.4, 0.1), shopGlass);
  displayR.position.set(w * 0.28, 1.5, d / 2 + 0.04);
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.4, 0.12), trimMat);
  door.position.set(w * 0.04, 1.3, d / 2 + 0.04);
  g.add(displayL, displayR, door);

  // Upper floor windows
  for (const wx of [-w * 0.25, w * 0.25]) {
    const uwin = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.15, 0.08), new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.2, metalness: 0.4 }));
    uwin.position.set(wx, h * 0.72, d / 2 + 0.04);
    g.add(uwin);
  }

  // Striped fabric awning
  const awning = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.88, 0.18, 1.65),
    new THREE.MeshStandardMaterial({ map: awningMap, roughness: 0.88 })
  );
  awning.position.set(0, 2.95, d / 2 + 0.78);
  awning.rotation.x = 0.28;
  awning.castShadow = true;
  g.add(awning);

  // Wooden window planter boxes
  const plantMat = new THREE.MeshStandardMaterial({ color: '#4d7c43', roughness: 0.9 });
  const boxMat = new THREE.MeshStandardMaterial({ color: '#78563a', roughness: 0.85 });
  for (const px of [-w * 0.34, w * 0.34]) {
    const planter = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.42, 0.55), boxMat);
    planter.position.set(px, 0.21, d / 2 + 0.55);
    const bush = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 6), plantMat);
    bush.scale.set(1.5, 0.8, 0.8);
    bush.position.set(px, 0.55, d / 2 + 0.55);
    g.add(planter, bush);
  }

  // Flat parapet commercial roof + HVAC
  const roof = new THREE.Group();
  const parapet = new THREE.Mesh(new THREE.BoxGeometry(w + 0.42, 0.6, d + 0.42), trimMat);
  parapet.position.y = h + 0.28;
  parapet.castShadow = true;
  const hvac = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.72, 1.1), new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.35, roughness: 0.5 }));
  hvac.position.set(w * 0.22, h + 0.82, -d * 0.12);
  roof.add(parapet, hvac);
  g.add(roof);

  return { group: g, roof };
}

/** Build the Town Hall with stepped plinth, classical columns, pediment + analog clock, and bell cupola. */
function buildTownHall(
  x: number,
  z: number,
  w: number,
  d: number,
  h: number,
  textures: ProceduralTextureSet
): { group: THREE.Group; roof: THREE.Object3D } {
  const g = new THREE.Group();
  g.position.set(x, terrainHeightAt(x, z), z);
  g.add(makeContactShadow(textures, w * 0.64, d * 0.66, 0.34));

  const stoneMat = new THREE.MeshStandardMaterial({ color: '#e8e4dc', roughness: 0.76 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.6 });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.68, metalness: 0.22 });

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 1.0, 0.65, d + 1.6), new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.88 }));
  plinth.position.set(0, 0.32, 0.4);
  plinth.receiveShadow = true;
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), stoneMat);
  body.position.y = h / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(plinth, body);

  // 4 Classical front columns supporting portico
  for (let i = 0; i < 4; i++) {
    const cx = -w * 0.34 + (i * (w * 0.68)) / 3;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, h * 0.78, 12), trimMat);
    col.position.set(cx, h * 0.39 + 0.5, d / 2 + 0.85);
    col.castShadow = true;
    g.add(col);
  }
  const entablature = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.55, 1.8), trimMat);
  entablature.position.set(0, h * 0.82 + 0.5, d / 2 + 0.55);
  g.add(entablature);

  // Portico analog clock face
  const clockDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.86, 0.86, 0.14, 24),
    new THREE.MeshStandardMaterial({ map: textures.clockFaceMap, roughness: 0.3 })
  );
  clockDisc.rotation.x = Math.PI / 2;
  clockDisc.position.set(0, h * 0.82 + 0.5, d / 2 + 1.48);
  g.add(clockDisc);

  // Roof + central bell cupola
  const roof = new THREE.Group();
  const roofMesh = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.45, d + 0.6), roofMat);
  roofMesh.position.y = h + 0.22;
  roofMesh.castShadow = true;
  const cupolaBase = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.25, 1.6, 8), trimMat);
  cupolaBase.position.y = h + 1.2;
  const cupolaCap = new THREE.Mesh(new THREE.ConeGeometry(1.45, 1.6, 8), new THREE.MeshStandardMaterial({ color: '#2b5f4f', roughness: 0.55, metalness: 0.35 }));
  cupolaCap.position.y = h + 2.8;
  roof.add(roofMesh, cupolaBase, cupolaCap);
  g.add(roof);

  return { group: g, roof };
}

/** Build the rustic Remote Cabin with timber walls, sloped gable roof, wooden porch & firewood stack. */
function buildRemoteCabin(
  x: number,
  z: number,
  w: number,
  d: number,
  h: number,
  textures: ProceduralTextureSet
): { group: THREE.Group; roof: THREE.Object3D } {
  const g = new THREE.Group();
  g.position.set(x, terrainHeightAt(x, z), z);
  g.add(makeContactShadow(textures, w * 0.72, d * 0.76, 0.36));

  const logMat = new THREE.MeshStandardMaterial({
    map: textures.woodDeckMap,
    bumpMap: textures.woodDeckBump,
    bumpScale: 0.14,
    color: '#a97950',
    roughness: 0.88,
  });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#4c3222', roughness: 0.86 });
  const winMat = new THREE.MeshStandardMaterial({ color: '#fef08a', emissive: '#f59e0b', emissiveIntensity: 0.28, roughness: 0.2 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), logMat);
  body.position.y = h / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Wooden front porch deck & posts
  const porch = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.26, 2.0), logMat);
  porch.position.set(0, 0.13, d / 2 + 0.9);
  for (const px of [-w * 0.44, w * 0.44]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, h * 0.85, 8), roofMat);
    post.position.set(px, h * 0.42, d / 2 + 1.65);
    g.add(post);
  }
  // Glowing cabin window & door
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.0, 0.12), roofMat);
  door.position.set(-0.9, 1.1, d / 2 + 0.04);
  const win = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.0, 0.12), winMat);
  win.position.set(1.1, 1.6, d / 2 + 0.04);
  g.add(porch, door, win);

  // Sloped overhanging roof + antenna mast
  const roof = new THREE.Group();
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-(w / 2 + 0.8), 0);
  roofShape.lineTo(0, 2.35);
  roofShape.lineTo(w / 2 + 0.8, 0);
  roofShape.closePath();
  const rGeo = new THREE.ExtrudeGeometry(roofShape, { depth: d + 2.5, bevelEnabled: false });
  rGeo.translate(0, h - 0.1, -(d / 2 + 0.45));
  const rMesh = new THREE.Mesh(rGeo, roofMat);
  rMesh.castShadow = true;
  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.07, 4.2, 6),
    new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.85, roughness: 0.28 })
  );
  mast.position.set(0, h + 3.1, 0);
  roof.add(rMesh, mast);
  g.add(roof);

  return { group: g, roof };
}

type VehicleKind = 'sedan' | 'suv' | 'van';

/** Build a beveled ExtrudeGeometry vehicle (sedan / SUV / van) with bumpers, mirrors, glass, headlights & contact shadow. */
function buildVehicle(
  bodyColor: string,
  kind: VehicleKind,
  isReceiverCar: boolean,
  textures: ProceduralTextureSet
): { group: THREE.Group; wheels: THREE.Object3D[]; anchor: THREE.Object3D } {
  const car = new THREE.Group();
  car.add(makeContactShadow(textures, 1.25, kind === 'van' ? 2.5 : 2.3, 0.55));

  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.24, metalness: 0.58 });
  const glassMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.1, metalness: 0.78 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#1f242c', roughness: 0.75 });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.92 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.22, metalness: 0.88 });

  // Extruded side profile along Z (mapped from X then rotated so front faces +Z)
  const profile = new THREE.Shape();
  if (kind === 'sedan') {
    profile.moveTo(-2.1, 0.35);
    profile.lineTo(2.1, 0.35);
    profile.lineTo(2.08, 0.84);
    profile.lineTo(1.22, 0.94);
    profile.lineTo(0.62, 1.48);
    profile.lineTo(-0.88, 1.48);
    profile.lineTo(-1.38, 0.96);
    profile.lineTo(-2.08, 0.86);
    profile.closePath();
  } else if (kind === 'suv') {
    profile.moveTo(-2.15, 0.38);
    profile.lineTo(2.12, 0.38);
    profile.lineTo(2.12, 1.02);
    profile.lineTo(1.18, 1.08);
    profile.lineTo(0.75, 1.72);
    profile.lineTo(-1.82, 1.72);
    profile.lineTo(-2.15, 1.15);
    profile.closePath();
  } else {
    // Delivery van
    profile.moveTo(-2.3, 0.38);
    profile.lineTo(2.15, 0.38);
    profile.lineTo(2.15, 1.06);
    profile.lineTo(1.55, 1.88);
    profile.lineTo(-2.22, 1.9);
    profile.lineTo(-2.3, 1.2);
    profile.closePath();
  }

  const width = 1.68;
  const extrudeGeo = new THREE.ExtrudeGeometry(profile, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.08,
    bevelSegments: 2,
  });
  extrudeGeo.center();
  // Rotate so profile X (+2.1 front) aligns with +Z
  extrudeGeo.rotateY(-Math.PI / 2);
  const body = new THREE.Mesh(extrudeGeo, bodyMat);
  body.position.y = kind === 'sedan' ? 0.92 : kind === 'suv' ? 1.05 : 1.14;
  body.castShadow = true;
  body.receiveShadow = true;
  car.add(body);

  // Side window band & windshield inset
  const winY = kind === 'sedan' ? 1.2 : kind === 'suv' ? 1.38 : 1.44;
  const winLen = kind === 'sedan' ? 1.9 : kind === 'suv' ? 2.5 : 1.25;
  const winZ = kind === 'van' ? 0.85 : -0.15;
  const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.44, winLen), glassMat);
  sideGlass.position.set(0, winY, winZ);
  car.add(sideGlass);

  // Bumpers, grille & side mirrors
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.18, 0.22), trimMat);
  frontBumper.position.set(0, 0.44, kind === 'van' ? 2.24 : 2.12);
  const rearBumper = frontBumper.clone();
  rearBumper.position.z = kind === 'van' ? -2.26 : -2.12;
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.22, 0.08), trimMat);
  grille.position.set(0, 0.66, kind === 'van' ? 2.24 : 2.14);
  for (const mx of [-1.02, 1.02]) {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.16), bodyMat);
    mirror.position.set(mx, 1.06, kind === 'van' ? 1.35 : 0.72);
    car.add(mirror);
  }
  car.add(frontBumper, rearBumper, grille);

  // Headlights & taillights
  const hlMat = new THREE.MeshStandardMaterial({ color: '#fef9c3', emissive: '#fef08a', emissiveIntensity: 0.95 });
  const tlMat = new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#dc2626', emissiveIntensity: 0.85 });
  const zFront = kind === 'van' ? 2.25 : 2.14;
  const zRear = kind === 'van' ? -2.28 : -2.14;
  for (const lx of [-0.62, 0.62]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.15, 0.08), hlMat);
    hl.position.set(lx, 0.72, zFront);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.15, 0.08), tlMat);
    tl.position.set(lx, 0.74, zRear);
    car.add(hl, tl);
  }

  // Whip antenna for receiver car
  const anchor = new THREE.Object3D();
  anchor.position.set(0.45, 2.35, -0.55);
  car.add(anchor);
  if (isReceiverCar) {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.12, 8), trimMat);
    base.position.set(0.45, 1.56, -0.55);
    const whip = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.028, 1.45, 6), rimMat);
    whip.position.set(0.45, 2.28, -0.55);
    const tip = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 10, 10),
      new THREE.MeshStandardMaterial({ color: '#0ea5e9', emissive: '#0ea5e9', emissiveIntensity: 1.1 })
    );
    tip.position.set(0.45, 3.02, -0.55);
    car.add(base, whip, tip);
  }

  // 4 rotating wheels with spoke rims
  const wheels: THREE.Object3D[] = [];
  const wheelZ = kind === 'van' ? 1.42 : 1.28;
  for (const [wx, wz] of [
    [-0.95, wheelZ],
    [0.95, wheelZ],
    [-0.95, -wheelZ],
    [0.95, -wheelZ],
  ] as const) {
    const wGroup = new THREE.Group();
    wGroup.position.set(wx, 0.36, wz);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.26, 16), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.28, 10), rimMat);
    rim.rotation.z = Math.PI / 2;
    wGroup.add(tire, rim);
    car.add(wGroup);
    wheels.push(wGroup);
  }

  return { group: car, wheels, anchor };
}

/** Build an articulated pedestrian with proper shoulder/hip pivots, neck, hair, shoes, hands & contact shadow. */
function buildPedestrian(
  shirtColor: string,
  pantsColor: string,
  hairColor: string,
  skinColor: string,
  textures: ProceduralTextureSet,
  withPortableRadio = false
) {
  const g = new THREE.Group();
  g.add(makeContactShadow(textures, 0.42, 0.42, 0.42));

  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.7 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.8 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantsColor, roughness: 0.85 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.78 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.88 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.58, 0.26), shirtMat);
  torso.position.y = 1.15;
  torso.castShadow = true;

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.14, 8), skinMat);
  neck.position.y = 1.48;

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 12), skinMat);
  head.position.y = 1.7;
  head.castShadow = true;
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.21, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat);
  hair.position.y = 1.73;

  const eyeMat = new THREE.MeshBasicMaterial({ color: '#111827' });
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 6), eyeMat);
  eyeL.position.set(-0.068, 1.71, 0.18);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.068;

  // Proper hip pivot groups
  const legL = new THREE.Group();
  legL.position.set(-0.12, 0.84, 0);
  const legLMesh = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.72, 0.17), pantsMat);
  legLMesh.position.y = -0.36;
  legLMesh.castShadow = true;
  const shoeL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.26), shoeMat);
  shoeL.position.set(0, -0.78, 0.04);
  legL.add(legLMesh, shoeL);

  const legR = new THREE.Group();
  legR.position.set(0.12, 0.84, 0);
  const legRMesh = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.72, 0.17), pantsMat);
  legRMesh.position.y = -0.36;
  legRMesh.castShadow = true;
  const shoeR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.26), shoeMat);
  shoeR.position.set(0, -0.78, 0.04);
  legR.add(legRMesh, shoeR);

  // Proper shoulder pivot groups
  const armL = new THREE.Group();
  armL.position.set(-0.31, 1.38, 0);
  const armLMesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.54, 0.13), shirtMat);
  armLMesh.position.y = -0.27;
  const handL = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), skinMat);
  handL.position.y = -0.56;
  armL.add(armLMesh, handL);

  const armR = new THREE.Group();
  armR.position.set(0.31, 1.38, 0);
  const armRMesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.54, 0.13), shirtMat);
  armRMesh.position.y = -0.27;
  const handR = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), skinMat);
  handR.position.y = -0.56;
  armR.add(armRMesh, handR);

  g.add(torso, neck, head, hair, eyeL, eyeR, legL, legR, armL, armR);

  let anchor: THREE.Object3D | undefined;
  if (withPortableRadio) {
    const radio = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.22, 0.14),
      new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.35 })
    );
    radio.position.set(0.05, -0.54, 0.16);
    const dial = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.06, 0.02),
      new THREE.MeshBasicMaterial({ color: '#22c55e' })
    );
    dial.position.set(0.05, -0.52, 0.235);
    const ant = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.015, 0.62, 6),
      new THREE.MeshStandardMaterial({ color: '#e5e7eb', metalness: 0.85, roughness: 0.2 })
    );
    ant.position.set(0.16, -0.14, 0.16);
    armR.add(radio, dial, ant);
    armR.rotation.x = -0.45;
    anchor = new THREE.Object3D();
    anchor.position.set(0.47, 1.72, 0.26);
    g.add(anchor);
  }

  return { group: g, legL, legR, armL, armR, anchor };
}

/** Build a seated park listener placed on a bench. */
function buildSeatedPerson(shirtColor: string, pantsColor: string, hairColor: string, skinColor: string): THREE.Group {
  const g = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.72 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.8 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantsColor, roughness: 0.85 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.88 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.56, 0.25), shirtMat);
  torso.position.set(0, 0.88, -0.04);
  torso.castShadow = true;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 10), skinMat);
  head.position.set(0, 1.38, -0.02);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
  hair.position.set(0, 1.4, -0.02);
  for (const lx of [-0.11, 0.11]) {
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.14, 0.42), pantsMat);
    thigh.position.set(lx, 0.58, 0.18);
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.48, 0.14), pantsMat);
    shin.position.set(lx, 0.28, 0.34);
    g.add(thigh, shin);
  }
  g.add(torso, head, hair);
  return g;
}

/** Populate the town park (gazebo, benches, pond, flowers, conifers, broadleaf trees, shrubs & boulders). */
function buildNatureAndPark(textures: ProceduralTextureSet): { group: THREE.Group; parkFlag: THREE.Mesh } {
  const group = new THREE.Group();

  // Park Gazebo at (4, 0, 4) with railings
  const gaz = new THREE.Group();
  gaz.position.set(4, 0.06, 4);
  const deck = new THREE.Mesh(
    new THREE.CylinderGeometry(3.4, 3.65, 0.38, 8),
    new THREE.MeshStandardMaterial({ map: textures.woodDeckMap, bumpMap: textures.woodDeckBump, bumpScale: 0.05, roughness: 0.76 })
  );
  deck.position.y = 0.19;
  deck.receiveShadow = true;
  const colMat = new THREE.MeshStandardMaterial({ color: '#f4f3ef', roughness: 0.58 });
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI * 2) / 6;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 2.8, 8), colMat);
    col.position.set(Math.cos(a) * 2.8, 1.7, Math.sin(a) * 2.8);
    col.castShadow = true;
    gaz.add(col);
    // Skip front entrance rail
    if (i !== 1) {
      const aNext = ((i + 1) * Math.PI * 2) / 6;
      const mx = (Math.cos(a) + Math.cos(aNext)) * 1.4;
      const mz = (Math.sin(a) + Math.sin(aNext)) * 1.4;
      const rail = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.12, 0.12), colMat);
      rail.position.set(mx, 1.05, mz);
      rail.rotation.y = -((a + aNext) * 0.5) + Math.PI / 2;
      gaz.add(rail);
    }
  }
  const gazRoof = new THREE.Mesh(new THREE.ConeGeometry(4.0, 1.9, 8), new THREE.MeshStandardMaterial({ color: '#2b5f4f', roughness: 0.68 }));
  gazRoof.position.y = 4.02;
  gazRoof.castShadow = true;
  gaz.add(deck, gazRoof);

  const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.6, 6), colMat);
  flagPole.position.y = 5.42;
  const parkFlag = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.48, 0.05), new THREE.MeshStandardMaterial({ color: '#6d28d9', roughness: 0.7 }));
  parkFlag.position.set(0.48, 5.96, 0);
  gaz.add(flagPole, parkFlag);
  group.add(gaz);

  // Small park pond with stone rim near south-east corner of park
  const pond = new THREE.Group();
  pond.position.set(11.2, 0.06, 12.2);
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(3.2, 24),
    new THREE.MeshPhysicalMaterial({ color: '#3b82b6', roughness: 0.08, metalness: 0.2, clearcoat: 1.0 })
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.04;
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(3.25, 0.28, 8, 28),
    new THREE.MeshStandardMaterial({ color: '#8f969e', roughness: 0.92 })
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.05;
  // Two stone bowls and a central jet, with concentric ripples in the pool.
  const spray = new THREE.MeshBasicMaterial({color: '#b6f3fa', transparent: true, opacity: 0.78});
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.38, 1.8, 10), rim.material);
  column.position.y = 0.9;
  pond.add(water, rim, column);
  for (const [y, radius] of [[0.9, 1.15], [1.8, 0.65]] as const) {
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.45, 0.35, 12), rim.material);
    bowl.position.y = y;
    const ripple = new THREE.Mesh(new THREE.RingGeometry(radius * 2, radius * 2 + 0.07, 36), spray);
    ripple.rotation.x = -Math.PI / 2;
    ripple.position.y = 0.06;
    pond.add(bowl, ripple);
  }
  const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.16, 1, 8), spray);
  jet.position.y = 2.45;
  pond.add(jet);
  group.add(pond);

  // Park benches + 2 seated listeners
  const benchMat = new THREE.MeshStandardMaterial({ color: '#78563a', roughness: 0.8 });
  const benchPos: [number, number, number, boolean][] = [
    [9.5, 4, -Math.PI / 2, true],
    [-1.5, 4, Math.PI / 2, true],
    [4, 9.5, Math.PI, false],
  ];
  benchPos.forEach(([bx, bz, brot, hasPerson], idx) => {
    const b = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 0.65), benchMat);
    seat.position.y = 0.5;
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.56, 0.1), benchMat);
    back.position.set(0, 0.84, -0.26);
    for (const lx of [-0.82, 0.82]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.5, 0.58), new THREE.MeshStandardMaterial({ color: '#272c35', roughness: 0.5 }));
      leg.position.set(lx, 0.25, 0);
      b.add(leg);
    }
    b.add(seat, back);
    if (hasPerson) {
      const listener = idx === 0
        ? buildSeatedPerson('#0f766e', '#1e293b', '#3b2f2f', '#e0b08d')
        : buildSeatedPerson('#be123c', '#334155', '#1c1917', '#c68d67');
      listener.position.set(idx === 0 ? -0.35 : 0.3, 0.02, 0);
      b.add(listener);
    }
    b.position.set(bx, 0.05, bz);
    b.rotation.y = brot;
    group.add(b);
  });

  // Deterministic PRNG
  let seed = 4219;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Colorful flower beds circling the gazebo
  const flowerPositions: { x: number; z: number; tint: number }[] = [];
  for (let i = 0; i < 42; i++) {
    const a = (i / 42) * Math.PI * 2 + rand() * 0.12;
    const rad = 4.6 + rand() * 1.1;
    flowerPositions.push({ x: 4 + Math.cos(a) * rad, z: 4 + Math.sin(a) * rad, tint: rand() });
  }
  const flGeo = new THREE.DodecahedronGeometry(0.18, 0);
  const flMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.72 });
  const flowers = new THREE.InstancedMesh(flGeo, flMat, flowerPositions.length);
  const dummy = new THREE.Object3D();
  const fCol = new THREE.Color();
  const palette = ['#f43f5e', '#f59e0b', '#ec4899', '#a855f7', '#fef08a'];
  flowerPositions.forEach((f, i) => {
    dummy.position.set(f.x, 0.2, f.z);
    dummy.scale.setScalar(0.75 + f.tint * 0.5);
    dummy.updateMatrix();
    flowers.setMatrixAt(i, dummy.matrix);
    fCol.set(palette[i % palette.length]!);
    flowers.setColorAt(i, fCol);
  });
  flowers.instanceMatrix.needsUpdate = true;
  if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;
  flowers.computeBoundingSphere();
  group.add(flowers);

  // Split trees into Conifers (mountains/outer woods) and Broadleaf Deciduous trees (town/park)!
  const conifers: { x: number; z: number; scale: number; tint: number }[] = [];
  const broadleaf: { x: number; z: number; scale: number; tint: number }[] = [];
  for (let i = 0; i < 350; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = 12 + Math.pow(rand(), 0.75) * 94;
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    if (Math.hypot(x - 4, z - 4) < 8.6) continue;
    if (Math.hypot(x - 11.2, z - 12.2) < 4.8) continue;
    if (Math.hypot(x - TOWER_POS.x, z - TOWER_POS.z) < 8) continue;
    if (Math.hypot(x - 60, z + 28) < 6.8) continue;
    if (isOnRoad(x, z, 3.8)) continue;
    if (isInsideBuilding(x, z, 2.3)) continue;
    const y = terrainHeightAt(x, z);
    if (y > 20.5) continue;
    const entry = { x, z, scale: 0.75 + rand() * 0.65, tint: rand() };
    if (y > 3.5 || rand() > 0.45) conifers.push(entry);
    else broadleaf.push(entry);
  }

  // Small stands of younger trees break up the uniform spacing on the hills.
  const matureCount = conifers.length;
  for (let i = 0; i < matureCount; i++) {
    const parent = conifers[i]!;
    if (terrainHeightAt(parent.x, parent.z) < 3) continue;
    for (let j = 0; j < 4; j++) {
      const a = rand() * Math.PI * 2;
      const radius = 2.5 + rand() * 4;
      const x = parent.x + Math.cos(a) * radius;
      const z = parent.z + Math.sin(a) * radius;
      if (isOnRoad(x, z) || isInsideBuilding(x, z, 4) || terrainHeightAt(x, z) > 21) continue;
      conifers.push({ x, z, scale: 0.48 + rand() * 0.55, tint: rand() });
    }
  }
  shadeMeadow(textures.grassMap, [...conifers, ...broadleaf]);

  const trunkMat = new THREE.MeshStandardMaterial({ color: '#6b4f3a', roughness: 0.92 });
  const foliageMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86 });

  // Conifers
  const cTrunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 2.4, 6);
  cTrunkGeo.translate(0, 1.2, 0);
  const cone1Geo = new THREE.ConeGeometry(1.85, 4.2, 7);
  cone1Geo.translate(0, 3.2, 0);
  const cone2Geo = new THREE.ConeGeometry(1.15, 2.8, 7);
  cone2Geo.translate(0, 5.2, 0);
  const cTrunks = new THREE.InstancedMesh(cTrunkGeo, trunkMat, conifers.length);
  const cCan1 = new THREE.InstancedMesh(cone1Geo, foliageMat, conifers.length);
  const cCan2 = new THREE.InstancedMesh(cone2Geo, foliageMat, conifers.length);
  cTrunks.castShadow = true;
  cCan1.castShadow = true;
  cCan2.castShadow = true;
  cCan1.receiveShadow = true;

  const c1 = new THREE.Color();
  const c2 = new THREE.Color();
  conifers.forEach((t, i) => {
    const gy = terrainHeightAt(t.x, t.z);
    dummy.position.set(t.x, gy, t.z);
    dummy.rotation.set(0, t.tint * Math.PI * 2, 0);
    dummy.scale.setScalar(t.scale);
    dummy.updateMatrix();
    cTrunks.setMatrixAt(i, dummy.matrix);
    cCan1.setMatrixAt(i, dummy.matrix);
    cCan2.setMatrixAt(i, dummy.matrix);
    c1.setHSL(0.38 + (t.tint - 0.5) * 0.08, 0.43, 0.19 + t.tint * 0.09, THREE.SRGBColorSpace);
    c2.setHSL(0.36 + (t.tint - 0.5) * 0.08, 0.45, 0.28 + t.tint * 0.08, THREE.SRGBColorSpace);
    cCan1.setColorAt(i, c1);
    cCan2.setColorAt(i, c2);
  });
  [cTrunks, cCan1, cCan2].forEach((m) => {
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  });
  if (cCan1.instanceColor) cCan1.instanceColor.needsUpdate = true;
  if (cCan2.instanceColor) cCan2.instanceColor.needsUpdate = true;
  group.add(cTrunks, cCan1, cCan2);

  // Broadleaf deciduous trees
  const bTrunkGeo = new THREE.CylinderGeometry(0.16, 0.26, 2.2, 7);
  bTrunkGeo.translate(0, 1.1, 0);
  const crownGeo = new THREE.IcosahedronGeometry(1.65, 1);
  crownGeo.scale(1, 0.85, 1);
  crownGeo.translate(0, 3.6, 0);
  const bTrunks = new THREE.InstancedMesh(bTrunkGeo, trunkMat, broadleaf.length);
  const bCrowns = new THREE.InstancedMesh(crownGeo, foliageMat, broadleaf.length);
  bTrunks.castShadow = true;
  bCrowns.castShadow = true;
  bCrowns.receiveShadow = true;
  broadleaf.forEach((t, i) => {
    const gy = terrainHeightAt(t.x, t.z);
    dummy.position.set(t.x, gy, t.z);
    dummy.rotation.set(0, t.tint * Math.PI * 2, 0);
    dummy.scale.setScalar(t.scale);
    dummy.updateMatrix();
    bTrunks.setMatrixAt(i, dummy.matrix);
    bCrowns.setMatrixAt(i, dummy.matrix);
    c1.setHSL(0.24 + (t.tint - 0.5) * 0.1, 0.50, 0.32 + t.tint * 0.1, THREE.SRGBColorSpace);
    bCrowns.setColorAt(i, c1);
  });
  [bTrunks, bCrowns].forEach((m) => {
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  });
  if (bCrowns.instanceColor) bCrowns.instanceColor.needsUpdate = true;
  group.add(bTrunks, bCrowns);

  // Scattered granite boulders along hills & East Ridge
  const boulderGeo = new THREE.DodecahedronGeometry(1.0, 0);
  const boulderMat = new THREE.MeshStandardMaterial({ color: '#868077', roughness: 0.94, metalness: 0.04 });
  const bouldersList: { x: number; z: number; sx: number; sy: number; sz: number; ry: number }[] = [];
  for (let i = 0; i < 42; i++) {
    const x = (rand() - 0.5) * 180;
    const z = (rand() - 0.5) * 160;
    const y = terrainHeightAt(x, z);
    if (y < 2.5 || isOnRoad(x, z, 4)) continue;
    bouldersList.push({ x, z, sx: 0.8 + rand() * 1.9, sy: 0.5 + rand() * 1.1, sz: 0.8 + rand() * 1.8, ry: rand() * Math.PI });
  }
  const boulders = new THREE.InstancedMesh(boulderGeo, boulderMat, bouldersList.length);
  boulders.castShadow = true;
  boulders.receiveShadow = true;
  bouldersList.forEach((b, i) => {
    const gy = terrainHeightAt(b.x, b.z);
    dummy.position.set(b.x, gy + b.sy * 0.2, b.z);
    dummy.rotation.set(rand() * 0.3, b.ry, rand() * 0.3);
    dummy.scale.set(b.sx, b.sy, b.sz);
    dummy.updateMatrix();
    boulders.setMatrixAt(i, dummy.matrix);
  });
  boulders.instanceMatrix.needsUpdate = true;
  boulders.computeBoundingSphere();
  group.add(boulders);

  return { group, parkFlag };
}

/** Assemble the entire CommWorld 3D town and return references for animation & raycasting. */
export function buildCommWorldTown(scene: THREE.Scene, textures: ProceduralTextureSet): AnimatedActorRefs {
  const world = new THREE.Group();
  world.name = 'commworld-town';

  const refs: AnimatedActorRefs = {
    terrain: buildTerrainMesh(textures),
    presenterHead: new THREE.Object3D(),
    presenterArmR: new THREE.Object3D(),
    vuBars: [],
    towerBeacon: new THREE.Mesh(),
    cars: [],
    pedestrians: [],
    stationRoof: new THREE.Object3D(),
    stationFrontWall: new THREE.Object3D(),
    houseRoofs: [],
    equipmentMeshes: new Map(),
    interactiveObjects: [],
    receiverAnchors: {
      residential: new THREE.Object3D(),
      car: new THREE.Object3D(),
      portable: new THREE.Object3D(),
      remote: new THREE.Object3D(),
    },
    equipmentDialKnobs: [],
    parkFlag: new THREE.Mesh(),
  };

  world.add(refs.terrain, buildDistantPeaks());
  world.add(buildRoadNetwork(textures));
  world.add(buildBroadcastStation(textures, refs));
  world.add(buildAntennaTower(refs));

  // Distinct building types matching BUILDING_OBSTACLES identically!
  const houseStyles: { id: string; color: string; roof: string; rx?: boolean }[] = [
    { id: 'house-1', color: '#f3efe6', roof: '#9a4734', rx: true },
    { id: 'house-2', color: '#e3e8ee', roof: '#4c5563' },
    { id: 'house-3', color: '#efe5d5', roof: '#7c5333' },
    { id: 'house-4', color: '#e4dfd7', roof: '#3d5148' },
  ];

  for (const style of houseStyles) {
    const obs = BUILDING_OBSTACLES.find((b) => b.id === style.id);
    if (!obs) continue;
    const built = buildHouse(obs.x, obs.z, obs.halfW * 2, obs.halfD * 2, obs.height, style.color, style.roof, textures, Boolean(style.rx));
    world.add(built.group);
    refs.houseRoofs.push(built.roof);
    if (style.id === 'house-1' && built.anchor) {
      refs.receiverAnchors.residential = built.anchor;
      refs.equipmentMeshes.set('rx-residential', built.group);
      tagInteractive(built.group, 'rx-residential', refs.interactiveObjects);
    }
  }

  // Commercial shops with striped awnings
  const shop1 = BUILDING_OBSTACLES.find((b) => b.id === 'shop-1');
  if (shop1) {
    const built = buildShop(shop1.x, shop1.z, shop1.halfW * 2, shop1.halfD * 2, shop1.height, '#f4ebe1', textures.awningBakeryMap, textures);
    world.add(built.group);
    refs.houseRoofs.push(built.roof);
  }
  const shop2 = BUILDING_OBSTACLES.find((b) => b.id === 'shop-2');
  if (shop2) {
    const built = buildShop(shop2.x, shop2.z, shop2.halfW * 2, shop2.halfD * 2, shop2.height, '#dfe7ec', textures.awningBookMap, textures);
    world.add(built.group);
    refs.houseRoofs.push(built.roof);
  }

  // Town Hall with columns & clock
  const civic = BUILDING_OBSTACLES.find((b) => b.id === 'civic');
  if (civic) {
    const built = buildTownHall(civic.x, civic.z, civic.halfW * 2, civic.halfD * 2, civic.height, textures);
    world.add(built.group);
    refs.houseRoofs.push(built.roof);
  }

  // Rustic Remote Cabin
  const remote = BUILDING_OBSTACLES.find((b) => b.id === 'remote-cabin');
  if (remote) {
    const built = buildRemoteCabin(remote.x, remote.z, remote.halfW * 2, remote.halfD * 2, remote.height, textures);
    const remAnchor = new THREE.Object3D();
    remAnchor.position.set(0, remote.height + 5.1, 0);
    built.group.add(remAnchor);
    refs.receiverAnchors.remote = remAnchor;
    refs.equipmentMeshes.set('rx-remote', built.group);
    tagInteractive(built.group, 'rx-remote', refs.interactiveObjects);
    world.add(built.group);
    refs.houseRoofs.push(built.roof);
  }

  // Park, Gazebo, Pond, Flowers, Trees & Boulders
  const nature = buildNatureAndPark(textures);
  world.add(nature.group);
  refs.parkFlag = nature.parkFlag;

  // 3 Distinct Extruded Vehicles (Receiver Sedan, SUV, Delivery Van)
  const carSpecs: { color: string; kind: VehicleKind; isRx: boolean; speed: number; offset: number }[] = [
    { color: '#0284c7', kind: 'sedan', isRx: true, speed: 0.036, offset: 0 },
    { color: '#dc2626', kind: 'suv', isRx: false, speed: 0.033, offset: 0.34 },
    { color: '#f59e0b', kind: 'van', isRx: false, speed: 0.029, offset: 0.67 },
  ];
  for (const spec of carSpecs) {
    const built = buildVehicle(spec.color, spec.kind, spec.isRx, textures);
    world.add(built.group);
    refs.cars.push({
      group: built.group,
      wheels: built.wheels,
      loopOffset: spec.offset,
      speed: spec.speed,
      isReceiverCar: spec.isRx,
    });
    if (spec.isRx) {
      refs.receiverAnchors.car = built.anchor;
      refs.equipmentMeshes.set('rx-car', built.group);
      tagInteractive(built.group, 'rx-car', refs.interactiveObjects);
    }
  }

  // 6 Articulated Pedestrians (ped[0] holds the Park Portable Radio!)
  const pedSpecs = [
    {
      shirt: '#6d28d9',
      pants: '#1e293b',
      hair: '#2b221e',
      skin: '#d8ab88',
      radio: true,
      speed: 0.045,
      pts: [new THREE.Vector3(1.5, 0.08, 9), new THREE.Vector3(9, 0.08, 6.5)],
    },
    {
      shirt: '#0ea5e9',
      pants: '#334155',
      hair: '#4a3525',
      skin: '#e0b898',
      radio: false,
      speed: 0.055,
      pts: [
        new THREE.Vector3(-12, 0.08, 19),
        new THREE.Vector3(12, 0.08, 19),
        new THREE.Vector3(12, 0.08, 14),
        new THREE.Vector3(-12, 0.08, 14),
      ],
    },
    {
      shirt: '#d97706',
      pants: '#27272a',
      hair: '#1f1a17',
      skin: '#c48f6b',
      radio: false,
      speed: 0.05,
      pts: [
        new THREE.Vector3(10, 0.08, -17),
        new THREE.Vector3(28, 0.08, -17),
        new THREE.Vector3(28, 0.08, -4),
        new THREE.Vector3(10, 0.08, -4),
      ],
    },
    {
      shirt: '#e11d48',
      pants: '#1e293b',
      hair: '#5c3c24',
      skin: '#e2bb9a',
      radio: false,
      speed: 0.048,
      pts: [
        new THREE.Vector3(-25, 0.08, 18),
        new THREE.Vector3(-14, 0.08, 18),
        new THREE.Vector3(-14, 0.08, 15.5),
        new THREE.Vector3(-25, 0.08, 15.5),
      ],
    },
    {
      shirt: '#059669',
      pants: '#3f3f46',
      hair: '#18181b',
      skin: '#a97450',
      radio: false,
      speed: 0.042,
      pts: [
        new THREE.Vector3(-1.5, 0.08, -4),
        new THREE.Vector3(8.5, 0.08, -4),
        new THREE.Vector3(8.5, 0.08, 1.5),
        new THREE.Vector3(-1.5, 0.08, 1.5),
      ],
    },
  ];

  pedSpecs.forEach((p, idx) => {
    const built = buildPedestrian(p.shirt, p.pants, p.hair, p.skin, textures, p.radio);
    built.group.position.copy(p.pts[0]!);
    world.add(built.group);
    refs.pedestrians.push({
      group: built.group,
      legL: built.legL,
      legR: built.legR,
      armL: built.armL,
      armR: built.armR,
      waypoints: p.pts,
      progress: idx * 0.21,
      speed: p.speed,
    });
    if (p.radio && built.anchor) {
      refs.receiverAnchors.portable = built.anchor;
      refs.equipmentMeshes.set('rx-portable', built.group);
      tagInteractive(built.group, 'rx-portable', refs.interactiveObjects);
    }
  });

  scene.add(world);
  return refs;
}
