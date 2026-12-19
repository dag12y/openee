import * as THREE from 'three';
import { CommXRayStageId } from './state';

/**
 * Interactive Exploded / X-Ray 3D Radio Receiver Assembly.
 * Positioned neatly in a clean showcase space above the town or in isolated inspection view.
 */

export interface XRayAssemblyRefs {
  group: THREE.Group;
  stageGroups: Map<CommXRayStageId, THREE.Group>;
  signalPulseBeads: THREE.Mesh[];
  setExplodeFactor: (factor01: number, activeStage: CommXRayStageId) => void;
  updatePulse: (elapsedSec: number) => void;
}

export function buildXRayReceiverAssembly(): XRayAssemblyRefs {
  const group = new THREE.Group();
  group.name = 'commworld-xray-receiver';
  group.visible = false;

  const stageGroups = new Map<CommXRayStageId, THREE.Group>();

  // Translucent outer radio chassis shell
  const shellGeo = new THREE.BoxGeometry(11.5, 4.4, 3.6);
  const shellMat = new THREE.MeshPhysicalMaterial({
    color: '#cbd5e1',
    transparent: true,
    opacity: 0.14,
    roughness: 0.2,
    metalness: 0.1,
    depthWrite: false,
  });
  const shell = new THREE.Mesh(shellGeo, shellMat);
  shell.renderOrder = 10;
  group.add(shell);

  const wireEdges = new THREE.LineSegments(
    new THREE.EdgesGeometry(shellGeo),
    new THREE.LineBasicMaterial({ color: '#94a3b8', transparent: true, opacity: 0.45 })
  );
  group.add(wireEdges);

  // Stage 1: Telescopic Receiving Antenna
  const antGroup = new THREE.Group();
  const antRod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.11, 5.2, 10),
    new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.9, roughness: 0.2 })
  );
  antRod.position.y = 2.6;
  const antTip = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 12, 12),
    new THREE.MeshStandardMaterial({ color: '#0ea5e9', emissive: '#0ea5e9', emissiveIntensity: 0.9 })
  );
  antTip.position.y = 5.25;
  const antMount = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.34, 0.6, 10),
    new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.7, roughness: 0.35 })
  );
  antGroup.add(antMount, antRod, antTip);
  stageGroups.set('antenna', antGroup);
  group.add(antGroup);

  // Stage 2: RF Tuner & LC Bandpass Filter PCB
  const tunerGroup = new THREE.Group();
  const tunerPcb = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 2.2, 1.8),
    new THREE.MeshStandardMaterial({ color: '#14532d', roughness: 0.55, metalness: 0.15 })
  );
  const coil = new THREE.Mesh(
    new THREE.TorusGeometry(0.45, 0.12, 10, 18),
    new THREE.MeshStandardMaterial({ color: '#d97706', metalness: 0.85, roughness: 0.25 })
  );
  coil.position.set(0, 0.35, 0.95);
  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26, 0.26, 0.8, 12),
    new THREE.MeshStandardMaterial({ color: '#2563eb', metalness: 0.3, roughness: 0.4 })
  );
  cap.position.set(0.55, -0.35, 1.0);
  cap.rotation.x = Math.PI / 2;
  tunerGroup.add(tunerPcb, coil, cap);
  stageGroups.set('tuner', tunerGroup);
  group.add(tunerGroup);

  // Stage 3: Demodulator IC / Detector Block
  const demodGroup = new THREE.Group();
  const demodPcb = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 2.2, 1.8),
    new THREE.MeshStandardMaterial({ color: '#1e3a5f', roughness: 0.55, metalness: 0.15 })
  );
  const chip = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 0.85, 0.28),
    new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.35, metalness: 0.4 })
  );
  chip.position.set(0, 0.1, 0.98);
  const diode = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, 0.65, 10),
    new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 0.4, roughness: 0.3 })
  );
  diode.rotation.z = Math.PI / 2;
  diode.position.set(0, -0.62, 0.98);
  demodGroup.add(demodPcb, chip, diode);
  stageGroups.set('demodulator', demodGroup);
  group.add(demodGroup);

  // Stage 4: Audio Power Amplifier Stage
  const ampGroup = new THREE.Group();
  const ampPcb = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 2.2, 1.8),
    new THREE.MeshStandardMaterial({ color: '#3b2458', roughness: 0.55, metalness: 0.15 })
  );
  for (let i = -1; i <= 1; i++) {
    const fin = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 1.5, 0.55),
      new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.88, roughness: 0.24 })
    );
    fin.position.set(i * 0.42, 0.15, 1.02);
    ampGroup.add(fin);
  }
  ampGroup.add(ampPcb);
  stageGroups.set('audio-amp', ampGroup);
  group.add(ampGroup);

  // Stage 5: Loudspeaker Cone & Magnet
  const spkGroup = new THREE.Group();
  const magnet = new THREE.Mesh(
    new THREE.CylinderGeometry(0.85, 0.85, 0.55, 18),
    new THREE.MeshStandardMaterial({ color: '#27272a', metalness: 0.65, roughness: 0.4 })
  );
  magnet.rotation.x = Math.PI / 2;
  magnet.position.z = -0.35;
  const cone = new THREE.Mesh(
    new THREE.CylinderGeometry(1.38, 0.42, 0.85, 22, 1, true),
    new THREE.MeshStandardMaterial({ color: '#3f3f46', roughness: 0.88, side: THREE.DoubleSide })
  );
  cone.rotation.x = Math.PI / 2;
  cone.position.z = 0.28;
  const dustCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
    new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.6 })
  );
  dustCap.rotation.x = Math.PI / 2;
  dustCap.position.z = 0.0;
  spkGroup.add(magnet, cone, dustCap);
  stageGroups.set('speaker', spkGroup);
  group.add(spkGroup);

  // Signal flow conduit rail & animated beads moving left -> right
  const rail = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.05, 11.2, 8),
    new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.7 })
  );
  rail.rotation.z = Math.PI / 2;
  rail.position.set(0, -1.65, 0.8);
  group.add(rail);

  const signalPulseBeads: THREE.Mesh[] = [];
  const beadGeo = new THREE.SphereGeometry(0.18, 12, 12);
  for (let i = 0; i < 6; i++) {
    const bead = new THREE.Mesh(
      beadGeo,
      new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#38bdf8', emissiveIntensity: 1.5 })
    );
    bead.position.y = -1.65;
    bead.position.z = 0.8;
    group.add(bead);
    signalPulseBeads.push(bead);
  }

  const baseOffsets: Record<CommXRayStageId, THREE.Vector3> = {
    antenna: new THREE.Vector3(-4.8, 0.5, 0),
    tuner: new THREE.Vector3(-2.5, 0, 0),
    demodulator: new THREE.Vector3(0.0, 0, 0),
    'audio-amp': new THREE.Vector3(2.5, 0, 0),
    speaker: new THREE.Vector3(5.0, 0, 0),
  };

  const setExplodeFactor = (factor01: number, activeStage: CommXRayStageId) => {
    const spread = 1 + factor01 * 0.58;
    const zLift = factor01 * 1.1;
    (Object.keys(baseOffsets) as CommXRayStageId[]).forEach((id) => {
      const sg = stageGroups.get(id);
      const base = baseOffsets[id];
      if (!sg) return;
      const isSelected = id === activeStage;
      sg.position.set(base.x * spread, base.y + (isSelected ? 0.55 : 0), isSelected ? zLift + 0.5 : 0);
      sg.scale.setScalar(isSelected ? 1.12 : 1.0);
    });
    shell.scale.set(1 + factor01 * 0.35, 1 + factor01 * 0.12, 1 + factor01 * 0.12);
    wireEdges.scale.copy(shell.scale);
  };

  const updatePulse = (elapsedSec: number) => {
    for (let i = 0; i < signalPulseBeads.length; i++) {
      const b = signalPulseBeads[i]!;
      const u = (elapsedSec * 0.55 + i / signalPulseBeads.length) % 1;
      b.position.x = -5.6 + u * 11.2;
      const s = 0.8 + 0.45 * Math.sin(elapsedSec * 6 + i);
      b.scale.setScalar(s);
    }
  };

  setExplodeFactor(0.45, 'antenna');
  return { group, stageGroups, signalPulseBeads, setExplodeFactor, updatePulse };
}
