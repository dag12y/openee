import * as THREE from 'three';
import {
  BUILDING_OBSTACLES,
  isInsideBuilding,
  isOnRoad,
  ROAD_LOOP_HALF_X,
  ROAD_LOOP_HALF_Z,
  ROAD_WIDTH,
  terrainHeightAt,
  WORLD_HALF_SIZE,
} from './terrain';
import { CommEquipmentId, STATION_POS, TOWER_APEX_Y, TOWER_POS } from './state';
import { ProceduralTextureSet } from './textures';

export interface AnimatedActorRefs {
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

/** Build the continuous undulating terrain mesh with natural mountain/meadow vertex colors. */
export function buildTerrainMesh(textures: ProceduralTextureSet, segments = 110): THREE.Mesh {
  const size = WORLD_HALF_SIZE * 2;
  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = terrainHeightAt(x, z);
    pos.setY(i, y);

    // Subtle elevation-based biome tint: lush town grass -> olive hills -> rocky alpine ridges
    if (y < 1.2) {
      c.set('#89ad69');
    } else if (y < 8.5) {
      const t = (y - 1.2) / 7.3;
      c.set('#89ad69').lerp(new THREE.Color('#6f8f54'), t);
    } else if (y < 17) {
      const t = (y - 8.5) / 8.5;
      c.set('#6f8f54').lerp(new THREE.Color('#807a6c'), t);
    } else {
      const t = Math.min(1, (y - 17) / 10);
      c.set('#807a6c').lerp(new THREE.Color('#c7ccd2'), t);
    }
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    map: textures.grassMap,
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.02,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'commworld-terrain';
  return mesh;
}

/** Build the rounded-rectangle asphalt loop road, sidewalks, lane dashes, and crosswalks. */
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
  const swOuter = makeRoundedShape(hx + ROAD_WIDTH / 2 + 1.8, hz + ROAD_WIDTH / 2 + 1.8, r + 2.8);
  const swInner = makeRoundedShape(hx - ROAD_WIDTH / 2 - 1.8, hz - ROAD_WIDTH / 2 - 1.8, r - 2.6);
  swOuter.holes.push(swInner);
  const swGeo = new THREE.ShapeGeometry(swOuter, 20);
  swGeo.rotateX(-Math.PI / 2);
  const swMat = new THREE.MeshStandardMaterial({
    map: textures.sidewalkMap,
    color: '#d4d8de',
    roughness: 0.88,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const swMesh = new THREE.Mesh(swGeo, swMat);
  swMesh.position.y = 0.06;
  swMesh.receiveShadow = true;
  group.add(swMesh);

  // Asphalt road surface
  const rdOuter = makeRoundedShape(hx + ROAD_WIDTH / 2, hz + ROAD_WIDTH / 2, r + 1.4);
  const rdInner = makeRoundedShape(hx - ROAD_WIDTH / 2, hz - ROAD_WIDTH / 2, r - 1.4);
  rdOuter.holes.push(rdInner);
  const rdGeo = new THREE.ShapeGeometry(rdOuter, 20);
  rdGeo.rotateX(-Math.PI / 2);
  const rdMat = new THREE.MeshStandardMaterial({
    map: textures.asphaltMap,
    roughness: 0.86,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const rdMesh = new THREE.Mesh(rdGeo, rdMat);
  rdMesh.position.y = 0.1;
  rdMesh.receiveShadow = true;
  group.add(rdMesh);

  // Center dashed road markings (InstancedMesh)
  const dashGeo = new THREE.BoxGeometry(1.6, 0.03, 0.16);
  const dashMat = new THREE.MeshStandardMaterial({ color: '#e8c547', roughness: 0.7 });
  const dashTransforms: { x: number; z: number; rotY: number }[] = [];
  for (let x = -hx + r + 1; x <= hx - r - 1; x += 3.6) {
    dashTransforms.push({ x, z: hz, rotY: 0 });
    dashTransforms.push({ x, z: -hz, rotY: 0 });
  }
  for (let z = -hz + r + 1; z <= hz - r - 1; z += 3.6) {
    dashTransforms.push({ x: hx, z, rotY: Math.PI / 2 });
    dashTransforms.push({ x: -hx, z, rotY: Math.PI / 2 });
  }
  const dashes = new THREE.InstancedMesh(dashGeo, dashMat, dashTransforms.length);
  const dummy = new THREE.Object3D();
  dashTransforms.forEach((d, i) => {
    dummy.position.set(d.x, 0.115, d.z);
    dummy.rotation.set(0, d.rotY, 0);
    dummy.updateMatrix();
    dashes.setMatrixAt(i, dummy.matrix);
  });
  dashes.instanceMatrix.needsUpdate = true;
  dashes.computeBoundingSphere();
  group.add(dashes);

  // Central park paved stone paths
  const parkPathMat = new THREE.MeshStandardMaterial({ color: '#cfc9be', roughness: 0.9 });
  const pCross1 = new THREE.Mesh(new THREE.BoxGeometry(20, 0.08, 2.2), parkPathMat);
  pCross1.position.set(4, 0.05, 4);
  pCross1.receiveShadow = true;
  const pCross2 = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 20), parkPathMat);
  pCross2.position.set(4, 0.05, 4);
  pCross2.receiveShadow = true;
  group.add(pCross1, pCross2);

  // Station driveway connecting to road
  const drive = new THREE.Mesh(new THREE.BoxGeometry(8, 0.09, 5.5), rdMat);
  drive.position.set(-24, 0.09, -11);
  drive.receiveShadow = true;
  group.add(drive);

  // Streetlights around the loop road (multi-part composite poles)
  const poleMat = new THREE.MeshStandardMaterial({ color: '#2f3540', roughness: 0.45, metalness: 0.72 });
  const lampMat = new THREE.MeshStandardMaterial({ color: '#fff3c4', emissive: '#ffdf80', emissiveIntensity: 0.65, roughness: 0.25 });
  const lightCoords: [number, number, number][] = [
    [-20, hz + 3.6, Math.PI],
    [0, hz + 3.6, Math.PI],
    [20, hz + 3.6, Math.PI],
    [-20, -hz - 3.6, 0],
    [4, -hz - 3.6, 0],
    [22, -hz - 3.6, 0],
    [hx + 3.6, -10, -Math.PI / 2],
    [hx + 3.6, 10, -Math.PI / 2],
    [-hx - 3.6, -8, Math.PI / 2],
    [-hx - 3.6, 10, Math.PI / 2],
  ];
  for (const [lx, lz, rot] of lightCoords) {
    const post = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.5, 8), poleMat);
    base.position.y = 0.25;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 5.2, 8), poleMat);
    shaft.position.y = 2.9;
    shaft.castShadow = true;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.35), poleMat);
    arm.position.set(0, 5.4, 0.6);
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.48), lampMat);
    bulb.position.set(0, 5.28, 1.15);
    post.add(base, shaft, arm, bulb);
    post.position.set(lx, terrainHeightAt(lx, lz), lz);
    post.rotation.y = rot;
    group.add(post);
  }

  return group;
}

/** Build the enterable Radio Broadcasting Station with Recording Studio + TX Control Room interiors. */
function buildBroadcastStation(
  textures: ProceduralTextureSet,
  refs: Pick<AnimatedActorRefs, 'presenterHead' | 'presenterArmR' | 'vuBars' | 'stationRoof' | 'stationFrontWall' | 'equipmentMeshes' | 'interactiveObjects' | 'equipmentDialKnobs'>
): THREE.Group {
  const station = new THREE.Group();
  station.position.set(STATION_POS.x, 0, STATION_POS.z);

  const wallMat = new THREE.MeshStandardMaterial({ color: '#ece9e2', roughness: 0.78 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#272c35', roughness: 0.48, metalness: 0.3 });
  const floorMat = new THREE.MeshStandardMaterial({ map: textures.woodDeckMap, roughness: 0.72 });
  const acousticMat = new THREE.MeshStandardMaterial({ map: textures.acousticFoamMap, roughness: 0.96 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#bae6fd',
    roughness: 0.1,
    metalness: 0.05,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const metalRackMat = new THREE.MeshStandardMaterial({ color: '#1f242e', roughness: 0.42, metalness: 0.68 });
  const accentBlue = new THREE.MeshStandardMaterial({ color: '#0284c7', emissive: '#0284c7', emissiveIntensity: 0.25, roughness: 0.35 });
  const accentAmber = new THREE.MeshStandardMaterial({ color: '#d97706', emissive: '#d97706', emissiveIntensity: 0.25, roughness: 0.35 });
  const accentViolet = new THREE.MeshStandardMaterial({ color: '#6d28d9', emissive: '#6d28d9', emissiveIntensity: 0.3, roughness: 0.35 });
  const accentGreen = new THREE.MeshStandardMaterial({ color: '#10b981', emissive: '#10b981', emissiveIntensity: 0.35, roughness: 0.35 });

  // Foundation slab & interior wood floor (18 x 13 m)
  const slab = new THREE.Mesh(new THREE.BoxGeometry(18.6, 0.36, 13.6), trimMat);
  slab.position.y = 0.18;
  slab.receiveShadow = true;
  slab.castShadow = true;
  station.add(slab);

  const floor = new THREE.Mesh(new THREE.BoxGeometry(17.4, 0.08, 12.4), floorMat);
  floor.position.y = 0.38;
  floor.receiveShadow = true;
  station.add(floor);

  // Back & side exterior walls
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(18, 5.0, 0.42), wallMat);
  backWall.position.set(0, 2.86, -6.2);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  station.add(backWall);

  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.42, 5.0, 12.8), wallMat);
  leftWall.position.set(-8.8, 2.86, 0);
  leftWall.castShadow = true;
  leftWall.receiveShadow = true;
  station.add(leftWall);

  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.42, 5.0, 12.8), wallMat);
  rightWall.position.set(8.8, 2.86, 0);
  rightWall.castShadow = true;
  rightWall.receiveShadow = true;
  station.add(rightWall);

  // Acoustic panels lining Recording Studio (left half: x in [-8.5, 0])
  const acBack = new THREE.Mesh(new THREE.BoxGeometry(7.8, 3.6, 0.14), acousticMat);
  acBack.position.set(-4.5, 2.9, -5.9);
  const acLeft = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.6, 10.6), acousticMat);
  acLeft.position.set(-8.5, 2.9, 0);
  station.add(acBack, acLeft);

  // Glass partition between Recording Studio & Transmission Control Room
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
  // Front studio observation window
  const studioWin = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.2, 0.14), glassMat);
  studioWin.position.set(-5.6, 2.6, 6.42);
  // "ON AIR" signboard
  const signBox = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.68, 0.25), new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.4 }));
  signBox.position.set(0, 4.45, 6.52);
  const onAirBar = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.28, 0.08), new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 0.85 }));
  onAirBar.position.set(0, 4.45, 6.66);
  frontGroup.add(fwLeft, fwRight, fwTop, doorGlass, studioWin, signBox, onAirBar);
  station.add(frontGroup);
  refs.stationFrontWall = frontGroup;

  // Removable Architectural Roof with trim fascia & skylight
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
  // Studio desk
  const desk = new THREE.Group();
  const deskTop = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.18, 2.6), floorMat);
  deskTop.position.set(0, 1.25, 0);
  deskTop.castShadow = true;
  deskTop.receiveShadow = true;
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.2, 2.2), trimMat);
  legL.position.set(-2.3, 0.6, 0);
  const legR = legL.clone();
  legR.position.x = 2.3;
  desk.add(deskTop, legL, legR);
  desk.position.set(-4.5, 0.4, -1.2);
  station.add(desk);

  // Dual Studio Computer Monitors with LIVE waveform texture
  const monStand = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 0.55, 8), trimMat);
  monStand.position.set(-3.4, 1.9, -1.7);
  const monFrame = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.15, 0.12), trimMat);
  monFrame.position.set(-3.4, 2.45, -1.7);
  const monScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(1.94, 0.98),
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
  const micBody = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.12, 0.42, 12), new THREE.MeshStandardMaterial({ color: '#c4cad2', roughness: 0.24, metalness: 0.88 }));
  micBody.position.set(0.22, 1.05, 0.32);
  micBody.rotation.z = Math.PI / 2;
  const popFilter = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.03, 14), new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.9 }));
  popFilter.rotation.z = Math.PI / 2;
  popFilter.position.set(0.02, 1.05, 0.32);
  micGroup.add(arm1, micBody, popFilter);
  station.add(micGroup);
  refs.equipmentMeshes.set('presenter-mic', micGroup);
  tagInteractive(micGroup, 'presenter-mic', refs.interactiveObjects);

  // Animated Radio Presenter wearing studio headphones
  const presenter = new THREE.Group();
  presenter.position.set(-4.6, 0.42, -3.15);
  const chairBase = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 0.2, 10), trimMat);
  chairBase.position.y = 0.1;
  const chairSeat = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.16, 0.9), trimMat);
  chairSeat.position.y = 0.72;
  const chairBack = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.15, 0.16), trimMat);
  chairBack.position.set(0, 1.35, -0.4);
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.15, 0.42), new THREE.MeshStandardMaterial({ color: '#3b4f73', roughness: 0.75 }));
  torso.position.set(0, 1.42, 0);
  torso.castShadow = true;
  const head = new THREE.Group();
  head.position.set(0, 2.24, 0.05);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 12), new THREE.MeshStandardMaterial({ color: '#d7a885', roughness: 0.7 }));
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.33, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), new THREE.MeshStandardMaterial({ color: '#2b221e', roughness: 0.85 }));
  hair.position.y = 0.04;
  // Headphones
  const hpBand = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.04, 8, 16, Math.PI), trimMat);
  const hpEarL = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 12), accentBlue);
  hpEarL.rotation.z = Math.PI / 2;
  hpEarL.position.set(-0.34, 0, 0);
  const hpEarR = hpEarL.clone();
  hpEarR.position.x = 0.34;
  head.add(skull, hair, hpBand, hpEarL, hpEarR);

  const armR = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.72, 0.22), new THREE.MeshStandardMaterial({ color: '#3b4f73', roughness: 0.75 }));
  armR.position.set(0.5, 1.45, 0.25);
  armR.rotation.x = -0.6;
  presenter.add(chairBase, chairSeat, chairBack, torso, head, armR);
  station.add(presenter);
  refs.presenterHead = head;
  refs.presenterArmR = armR;

  // ===== TRANSMISSION CONTROL ROOM (Right Room: x in [0.5, 8.2]) =====
  const rackSpecs: { id: CommEquipmentId; x: number; z: number; label: string; mat: THREE.Material }[] = [
    { id: 'msg-generator', x: 2.2, z: -4.2, label: 'MSG', mat: accentBlue },
    { id: 'carrier-generator', x: 4.1, z: -4.2, label: 'OSC', mat: accentAmber },
    { id: 'modulator', x: 6.0, z: -4.2, label: 'MOD', mat: accentViolet },
    { id: 'amplifier', x: 2.8, z: 0.6, label: 'AMP', mat: accentGreen },
    { id: 'transmitter', x: 5.5, z: 0.6, label: 'TX', mat: accentBlue },
  ];

  for (const spec of rackSpecs) {
    const rack = new THREE.Group();
    rack.position.set(spec.x, 0.42, spec.z);
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.55, 3.1, 1.25), metalRackMat);
    body.position.y = 1.55;
    body.castShadow = true;
    body.receiveShadow = true;
    const face = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.52, 0.08), spec.mat);
    face.position.set(0, 2.55, 0.64);
    const dial1 = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.12, 12), new THREE.MeshStandardMaterial({ color: '#e5e7eb', metalness: 0.75, roughness: 0.25 }));
    dial1.rotation.x = Math.PI / 2;
    dial1.position.set(-0.35, 1.85, 0.65);
    const dial2 = dial1.clone();
    dial2.position.x = 0.35;
    refs.equipmentDialKnobs.push(dial1, dial2);

    const meterScreen = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.44, 0.06), new THREE.MeshStandardMaterial({ color: '#0f172a', emissive: '#0ea5e9', emissiveIntensity: 0.35, roughness: 0.3 }));
    meterScreen.position.set(0, 1.25, 0.64);

    rack.add(body, face, dial1, dial2, meterScreen);
    station.add(rack);
    refs.equipmentMeshes.set(spec.id, rack);
    tagInteractive(rack, spec.id, refs.interactiveObjects);
  }

  // Thick coaxial feedline pipe running from TX rack out toward the antenna tower
  const coaxPts = [
    new THREE.Vector3(5.5, 3.5, 0.6),
    new THREE.Vector3(8.0, 4.6, -4.5),
    new THREE.Vector3(8.0, 4.6, -8.0),
  ];
  const coaxCurve = new THREE.CatmullRomCurve3(coaxPts);
  const coaxMesh = new THREE.Mesh(
    new THREE.TubeGeometry(coaxCurve, 18, 0.14, 8, false),
    new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.4, metalness: 0.6 })
  );
  station.add(coaxMesh);

  return station;
}

/** Build the tall lattice steel Broadcasting Antenna Tower with guy wires and aviation beacon. */
function buildAntennaTower(refs: Pick<AnimatedActorRefs, 'towerBeacon' | 'equipmentMeshes' | 'interactiveObjects'>): THREE.Group {
  const tower = new THREE.Group();
  const baseY = terrainHeightAt(TOWER_POS.x, TOWER_POS.z);
  tower.position.set(TOWER_POS.x, baseY, TOWER_POS.z);

  const steelMat = new THREE.MeshStandardMaterial({ color: '#cfd6df', roughness: 0.32, metalness: 0.85 });
  const redSteelMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.42, metalness: 0.4 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.9 });

  // Concrete base pad
  const pad = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.7, 5.6), concreteMat);
  pad.position.y = 0.35;
  pad.receiveShadow = true;
  pad.castShadow = true;
  tower.add(pad);

  // 4 tapered corner lattice legs (height ~26m)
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

  // Horizontal rings & alternating red/white paint tiers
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
      addBeam(pB, pC, 0.06, tierMat);
      addBeam(pA, pC, 0.045, tierMat);
    }
  }

  // Upper radiating mast whip + dipole array
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.22, 4.4, 8), steelMat);
  mast.position.y = height + 2.0;
  mast.castShadow = true;
  tower.add(mast);

  // Dish antenna mounted mid-tower
  const dish = new THREE.Mesh(
    new THREE.SphereGeometry(0.95, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.42),
    new THREE.MeshStandardMaterial({ color: '#f3f4f6', roughness: 0.35, metalness: 0.5, side: THREE.DoubleSide })
  );
  dish.position.set(0.95, height * 0.72, 0.9);
  dish.rotation.set(0, -Math.PI * 0.25, -Math.PI * 0.5);
  tower.add(dish);

  // Glowing aviation beacon at apex
  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 12, 12),
    new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 1.5, roughness: 0.2 })
  );
  beacon.position.y = height + 4.25;
  tower.add(beacon);
  refs.towerBeacon = beacon;

  // Guy wires anchored cleanly to the ground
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

/** Build a composite stylized-realistic residential house with optional rooftop antenna & indoor radio. */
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
  const baseY = terrainHeightAt(x, z);
  g.position.set(x, baseY, z);

  const wallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.82 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#f4f3ef', roughness: 0.65 });
  const winMat = new THREE.MeshStandardMaterial({ color: '#5c8ab5', roughness: 0.16, metalness: 0.35 });
  const roofMat = new THREE.MeshStandardMaterial({ map: textures.roofTileMap, color: roofColor, roughness: 0.85 });
  const doorMat = new THREE.MeshStandardMaterial({ color: '#6b4226', roughness: 0.72 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
  body.position.y = h / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Foundation plinth
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.35, 0.45, d + 0.35), new THREE.MeshStandardMaterial({ color: '#8a8d91', roughness: 0.92 }));
  plinth.position.y = 0.22;
  g.add(plinth);

  // Front door & awning
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.0, 0.14), doorMat);
  door.position.set(-w * 0.18, 1.15, d / 2 + 0.04);
  const awning = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.12, 0.9), trimMat);
  awning.position.set(-w * 0.18, 2.35, d / 2 + 0.42);
  g.add(door, awning);

  // Recessed windows front & back
  for (const zSign of [1, -1]) {
    for (const xOff of [-w * 0.24, w * 0.24]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.15, 0.12), winMat);
      win.position.set(xOff, h * 0.62, zSign * (d / 2 + 0.03));
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.32, 0.06), trimMat);
      frame.position.set(xOff, h * 0.62, zSign * (d / 2 + 0.01));
      g.add(frame, win);
    }
  }

  // Pitched roof group
  const roof = new THREE.Group();
  const roofGeo = new THREE.ConeGeometry(Math.hypot(w, d) * 0.56, 2.8, 4);
  roofGeo.rotateY(Math.PI / 4);
  const roofMesh = new THREE.Mesh(roofGeo, roofMat);
  roofMesh.position.y = h + 1.38;
  roofMesh.castShadow = true;
  roofMesh.receiveShadow = true;
  roof.add(roofMesh);

  // Chimney
  const chim = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.6, 0.7), new THREE.MeshStandardMaterial({ color: '#7c6f64', roughness: 0.92 }));
  chim.position.set(w * 0.22, h + 1.6, -d * 0.16);
  chim.castShadow = true;
  roof.add(chim);

  // Rooftop Yagi/dipole antenna
  const antMat = new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.3, metalness: 0.85 });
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
    // Rooftop antenna anchor marker + glowing table radio badge on front porch
    const radioBox = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.45, 0.36), new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.4, metalness: 0.4 }));
    radioBox.position.set(w * 0.22, 1.45, d / 2 + 0.32);
    const dial = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 0.05), new THREE.MeshStandardMaterial({ color: '#10b981', emissive: '#10b981', emissiveIntensity: 0.8 }));
    dial.position.set(w * 0.22, 1.5, d / 2 + 0.5);
    g.add(radioBox, dial);

    anchor = new THREE.Object3D();
    anchor.position.set(-w * 0.18, h + 4.1, d * 0.12);
    g.add(anchor);
  }

  return { group: g, roof, ...(anchor ? { anchor } : {}) };
}

/** Build a multi-part stylized car with rotating wheels, cabin, glass, lights, and whip antenna. */
function buildVehicle(bodyColor: string, isReceiverCar: boolean): { group: THREE.Group; wheels: THREE.Object3D[]; anchor: THREE.Object3D } {
  const car = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.28, metalness: 0.55 });
  const glassMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.12, metalness: 0.72 });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.9 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#d4d4d8', roughness: 0.25, metalness: 0.85 });

  // Lower chassis
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.62, 4.1), bodyMat);
  chassis.position.y = 0.62;
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  // Upper cabin greenhouse
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.58, 2.05), glassMat);
  cabin.position.set(0, 1.18, -0.15);
  cabin.castShadow = true;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.12, 1.9), bodyMat);
  roof.position.set(0, 1.5, -0.15);

  // Headlights & taillights
  const hlMat = new THREE.MeshStandardMaterial({ color: '#fef9c3', emissive: '#fef08a', emissiveIntensity: 0.9 });
  const tlMat = new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#dc2626', emissiveIntensity: 0.8 });
  const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), hlMat);
  hlL.position.set(-0.62, 0.66, 2.05);
  const hlR = hlL.clone();
  hlR.position.x = 0.62;
  const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.08), tlMat);
  tlL.position.set(-0.62, 0.66, -2.05);
  const tlR = tlL.clone();
  tlR.position.x = 0.62;

  car.add(chassis, cabin, roof, hlL, hlR, tlL, tlR);

  // Whip antenna for receiver car
  const anchor = new THREE.Object3D();
  anchor.position.set(0.45, 2.1, -0.6);
  car.add(anchor);
  if (isReceiverCar) {
    const whip = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.025, 1.35, 6), rimMat);
    whip.position.set(0.45, 2.05, -0.75);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), new THREE.MeshStandardMaterial({ color: '#0ea5e9', emissive: '#0ea5e9', emissiveIntensity: 1.0 }));
    tip.position.set(0.45, 2.75, -0.75);
    car.add(whip, tip);
  }

  // 4 rotating wheels
  const wheels: THREE.Object3D[] = [];
  const wheelCoords: [number, number][] = [
    [-0.95, 1.28],
    [0.95, 1.28],
    [-0.95, -1.25],
    [0.95, -1.25],
  ];
  for (const [wx, wz] of wheelCoords) {
    const wGroup = new THREE.Group();
    wGroup.position.set(wx, 0.36, wz);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 14), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.26, 8), rimMat);
    rim.rotation.z = Math.PI / 2;
    wGroup.add(tire, rim);
    car.add(wGroup);
    wheels.push(wGroup);
  }

  return { group: car, wheels, anchor };
}

/** Build a composite animated pedestrian (with optional handheld portable radio!). */
function buildPedestrian(shirtColor: string, pantsColor: string, withPortableRadio = false) {
  const g = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: '#d8ab88', roughness: 0.72 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.8 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantsColor, roughness: 0.85 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.62, 0.26), shirtMat);
  torso.position.y = 1.12;
  torso.castShadow = true;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 10), skinMat);
  head.position.y = 1.66;
  head.castShadow = true;

  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.72, 0.18), pantsMat);
  legL.position.set(-0.12, 0.44, 0);
  const legR = legL.clone();
  legR.position.x = 0.12;

  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.56, 0.14), shirtMat);
  armL.position.set(-0.32, 1.12, 0);
  const armR = armL.clone();
  armR.position.x = 0.32;

  g.add(torso, head, legL, legR, armL, armR);

  let anchor: THREE.Object3D | undefined;
  if (withPortableRadio) {
    const radio = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.14), new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.35 }));
    radio.position.set(0.38, 1.0, 0.26);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.58, 6), new THREE.MeshStandardMaterial({ color: '#e5e7eb', metalness: 0.8, roughness: 0.2 }));
    ant.position.set(0.48, 1.38, 0.26);
    g.add(radio, ant);
    anchor = new THREE.Object3D();
    anchor.position.set(0.48, 1.65, 0.26);
    g.add(anchor);
  }

  return { group: g, legL, legR, armL, armR, anchor };
}

/** Populate the town park (gazebo, benches, instanced trees & shrubs across hills/countryside). */
function buildNatureAndPark(textures: ProceduralTextureSet): { group: THREE.Group; parkFlag: THREE.Mesh } {
  const group = new THREE.Group();

  // Park Gazebo at (4, 0, 4)
  const gaz = new THREE.Group();
  gaz.position.set(4, 0.06, 4);
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.6, 0.36, 8), new THREE.MeshStandardMaterial({ map: textures.woodDeckMap, roughness: 0.76 }));
  deck.position.y = 0.18;
  deck.receiveShadow = true;
  const colMat = new THREE.MeshStandardMaterial({ color: '#f4f3ef', roughness: 0.6 });
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI * 2) / 6;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 2.8, 8), colMat);
    col.position.set(Math.cos(a) * 2.8, 1.7, Math.sin(a) * 2.8);
    col.castShadow = true;
    gaz.add(col);
  }
  const gazRoof = new THREE.Mesh(new THREE.ConeGeometry(3.9, 1.85, 8), new THREE.MeshStandardMaterial({ color: '#2b5f4f', roughness: 0.72 }));
  gazRoof.position.y = 4.0;
  gazRoof.castShadow = true;
  gaz.add(deck, gazRoof);

  // Subtle swaying park pennant flag
  const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.6, 6), colMat);
  flagPole.position.y = 5.4;
  const parkFlag = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.45, 0.05),
    new THREE.MeshStandardMaterial({ color: '#6d28d9', roughness: 0.7 })
  );
  parkFlag.position.set(0.45, 5.95, 0);
  gaz.add(flagPole, parkFlag);
  group.add(gaz);

  // Park benches
  const benchMat = new THREE.MeshStandardMaterial({ color: '#78563a', roughness: 0.8 });
  const benchPos: [number, number, number][] = [
    [9.5, 4, -Math.PI / 2],
    [-1.5, 4, Math.PI / 2],
    [4, 9.5, Math.PI],
  ];
  for (const [bx, bz, brot] of benchPos) {
    const b = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.12, 0.65), benchMat);
    seat.position.y = 0.5;
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.55, 0.1), benchMat);
    back.position.set(0, 0.82, -0.26);
    b.add(seat, back);
    b.position.set(bx, 0.05, bz);
    b.rotation.y = brot;
    group.add(b);
  }

  // Instanced Trees (trunk + layered foliage cones with per-instance color/scale variation)
  const treePositions: { x: number; z: number; scale: number; tint: number }[] = [];
  // Deterministic pseudo-random generator
  let seed = 4219;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < 240; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = 12 + Math.pow(rand(), 0.75) * 92;
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    if (Math.hypot(x - 4, z - 4) < 8.5) continue; // Keep gazebo clearing open
    if (Math.hypot(x - TOWER_POS.x, z - TOWER_POS.z) < 8) continue;
    if (Math.hypot(x - 60, z + 28) < 6.5) continue;
    if (isOnRoad(x, z, 3.6)) continue;
    if (isInsideBuilding(x, z, 2.2)) continue;
    const y = terrainHeightAt(x, z);
    if (y > 20) continue; // Timberline
    treePositions.push({ x, z, scale: 0.75 + rand() * 0.65, tint: rand() });
  }

  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 2.4, 6);
  trunkGeo.translate(0, 1.2, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#6b4f3a', roughness: 0.92 });
  const canopyGeo = new THREE.ConeGeometry(1.55, 3.6, 7);
  canopyGeo.translate(0, 3.6, 0);
  const canopyTopGeo = new THREE.ConeGeometry(1.15, 2.8, 7);
  canopyTopGeo.translate(0, 5.2, 0);
  const foliageMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86 });

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
  const canopy1 = new THREE.InstancedMesh(canopyGeo, foliageMat, treePositions.length);
  const canopy2 = new THREE.InstancedMesh(canopyTopGeo, foliageMat, treePositions.length);
  trunks.castShadow = true;
  canopy1.castShadow = true;
  canopy1.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const c1 = new THREE.Color();
  const c2 = new THREE.Color();
  treePositions.forEach((t, i) => {
    const gy = terrainHeightAt(t.x, t.z);
    dummy.position.set(t.x, gy, t.z);
    dummy.rotation.set(0, t.tint * Math.PI * 2, 0);
    dummy.scale.setScalar(t.scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    canopy1.setMatrixAt(i, dummy.matrix);
    canopy2.setMatrixAt(i, dummy.matrix);

    c1.setHSL(0.28 + (t.tint - 0.5) * 0.06, 0.38, 0.28 + t.tint * 0.09);
    c2.setHSL(0.29 + (t.tint - 0.5) * 0.05, 0.42, 0.33 + t.tint * 0.09);
    canopy1.setColorAt(i, c1);
    canopy2.setColorAt(i, c2);
  });
  trunks.instanceMatrix.needsUpdate = true;
  canopy1.instanceMatrix.needsUpdate = true;
  canopy2.instanceMatrix.needsUpdate = true;
  if (canopy1.instanceColor) canopy1.instanceColor.needsUpdate = true;
  if (canopy2.instanceColor) canopy2.instanceColor.needsUpdate = true;
  trunks.computeBoundingSphere();
  canopy1.computeBoundingSphere();
  canopy2.computeBoundingSphere();

  group.add(trunks, canopy1, canopy2);
  return { group, parkFlag };
}

/** Assemble the entire CommWorld 3D town and return references for animation & raycasting. */
export function buildCommWorldTown(scene: THREE.Scene, textures: ProceduralTextureSet): AnimatedActorRefs {
  const world = new THREE.Group();
  world.name = 'commworld-town';

  const refs: AnimatedActorRefs = {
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

  // Terrain & Roads
  world.add(buildTerrainMesh(textures, 108));
  world.add(buildRoadNetwork(textures));

  // Broadcast Station + Lattice Tower
  world.add(buildBroadcastStation(textures, refs));
  world.add(buildAntennaTower(refs));

  // Residential Houses & Town Buildings (matching BUILDING_OBSTACLES!)
  const houseStyles: { id: string; color: string; roof: string; rx?: boolean }[] = [
    { id: 'house-1', color: '#f3efe6', roof: '#9a4734', rx: true },
    { id: 'house-2', color: '#e3e8ee', roof: '#4c5563' },
    { id: 'house-3', color: '#efe5d5', roof: '#7c5333' },
    { id: 'house-4', color: '#e4dfd7', roof: '#3d5148' },
    { id: 'shop-1', color: '#f2e8df', roof: '#8c3d32' },
    { id: 'shop-2', color: '#dfe7ec', roof: '#3f4a5a' },
    { id: 'civic', color: '#edeae3', roof: '#4a5568' },
    { id: 'remote-cabin', color: '#b5916b', roof: '#5a3d2b' },
  ];

  for (const style of houseStyles) {
    const obs = BUILDING_OBSTACLES.find((b) => b.id === style.id);
    if (!obs) continue;
    const built = buildHouse(
      obs.x,
      obs.z,
      obs.halfW * 2,
      obs.halfD * 2,
      obs.height,
      style.color,
      style.roof,
      textures,
      Boolean(style.rx)
    );
    world.add(built.group);
    refs.houseRoofs.push(built.roof);

    if (style.id === 'house-1' && built.anchor) {
      refs.receiverAnchors.residential = built.anchor;
      refs.equipmentMeshes.set('rx-residential', built.group);
      tagInteractive(built.group, 'rx-residential', refs.interactiveObjects);
    }
    if (style.id === 'remote-cabin') {
      const remAnchor = new THREE.Object3D();
      remAnchor.position.set(0, obs.height + 4.0, 0);
      built.group.add(remAnchor);
      refs.receiverAnchors.remote = remAnchor;
      refs.equipmentMeshes.set('rx-remote', built.group);
      tagInteractive(built.group, 'rx-remote', refs.interactiveObjects);
    }
  }

  // Park, Gazebo & Instanced Forest
  const nature = buildNatureAndPark(textures);
  world.add(nature.group);
  refs.parkFlag = nature.parkFlag;

  // Moving Cars (car[0] is the interactive Receiver Car)
  const carColors = ['#0284c7', '#dc2626', '#f59e0b'];
  carColors.forEach((col, i) => {
    const isRx = i === 0;
    const built = buildVehicle(col, isRx);
    world.add(built.group);
    refs.cars.push({
      group: built.group,
      wheels: built.wheels,
      loopOffset: i * 0.33,
      speed: isRx ? 0.036 : 0.028 + i * 0.005,
      isReceiverCar: isRx,
    });
    if (isRx) {
      refs.receiverAnchors.car = built.anchor;
      refs.equipmentMeshes.set('rx-car', built.group);
      tagInteractive(built.group, 'rx-car', refs.interactiveObjects);
    }
  });

  // Animated Pedestrians (ped[0] carries the Park Portable Radio!)
  const pedSpecs = [
    {
      shirt: '#6d28d9',
      pants: '#1e293b',
      radio: true,
      speed: 0.045,
      pts: [
        new THREE.Vector3(1.5, 0.08, 9),
        new THREE.Vector3(9, 0.08, 6.5),
        new THREE.Vector3(8.5, 0.08, 0),
        new THREE.Vector3(1.5, 0.08, 2),
      ],
    },
    {
      shirt: '#0ea5e9',
      pants: '#334155',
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
      radio: false,
      speed: 0.05,
      pts: [
        new THREE.Vector3(10, 0.08, -17),
        new THREE.Vector3(28, 0.08, -17),
        new THREE.Vector3(28, 0.08, -4),
        new THREE.Vector3(10, 0.08, -4),
      ],
    },
  ];

  pedSpecs.forEach((p, idx) => {
    const built = buildPedestrian(p.shirt, p.pants, p.radio);
    built.group.position.copy(p.pts[0]!);
    world.add(built.group);
    refs.pedestrians.push({
      group: built.group,
      legL: built.legL,
      legR: built.legR,
      armL: built.armL,
      armR: built.armR,
      waypoints: p.pts,
      progress: idx * 0.27,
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
