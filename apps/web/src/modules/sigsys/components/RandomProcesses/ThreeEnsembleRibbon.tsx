/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useEffect, useState } from 'react';
import * as THREE from 'three';
import { RealizationData } from './types';
import { Rotate3D, Eye, Maximize2, Sparkles, RefreshCw } from 'lucide-react';

interface Props {
  data: RealizationData;
  selectedRealizationIdx: number;
  isRunning: boolean;
  speedMultiplier: number;
}

export default function ThreeEnsembleRibbon({
  data,
  selectedRealizationIdx,
  isRunning,
  speedMultiplier,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const timeOffsetRef = useRef<number>(0);
  const isDraggingRef = useRef<boolean>(false);
  const prevMouseRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const rotationRef = useRef<{ x: number; y: number }>({ x: 0.45, y: -0.6 });
  const [cameraHint, setCameraHint] = useState<boolean>(true);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || 600;
    const height = 340;

    // 1. Scene, Camera, Renderer
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x08090a);

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
    camera.position.set(0, 8, 16);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // 2. Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.8);
    scene.add(ambientLight);

    const dirLight1 = new THREE.DirectionalLight(0xf7bf8b, 1.15);
    dirLight1.position.set(10, 20, 10);
    scene.add(dirLight1);

    const dirLight2 = new THREE.DirectionalLight(0xd0d6e0, 0.8);
    dirLight2.position.set(-10, -10, -10);
    scene.add(dirLight2);

    // 3. Grid Plane
    const gridHelper = new THREE.GridHelper(16, 16, 0x26282b, 0x161718);
    gridHelper.position.y = -2.5;
    scene.add(gridHelper);

    // 4. Group for realizations
    const ensembleGroup = new THREE.Group();
    scene.add(ensembleGroup);

    // Build 3D Lines for Realizations
    const M = Math.min(data.realizations.length, 30);
    const N = data.timeVector.length;
    const lineMeshes: THREE.Line[] = [];

    const zSpacing = 0.4;
    const zOffset = -(M * zSpacing) / 2;
    const xSpan = 12;

    for (let m = 0; m < M; m++) {
      const geometry = new THREE.BufferGeometry();
      const positions = new Float32Array(N * 3);
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

      const isHighlighted = m === selectedRealizationIdx;
      const material = new THREE.LineBasicMaterial({
        color: isHighlighted ? 0xf7bf8b : 0x8a8f98,
        transparent: true,
        opacity: isHighlighted ? 1.0 : 0.42,
        linewidth: isHighlighted ? 3 : 1,
      });

      const line = new THREE.Line(geometry, material);
      ensembleGroup.add(line);
      lineMeshes.push(line);
    }

    // Mean Line (Solid white/lime)
    const meanGeo = new THREE.BufferGeometry();
    meanGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    const meanMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      linewidth: 3,
    });
    const meanLine = new THREE.Line(meanGeo, meanMat);
    ensembleGroup.add(meanLine);

    // Resize Observer
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const newW = entry.contentRect.width;
        if (newW > 0) {
          camera.aspect = newW / height;
          camera.updateProjectionMatrix();
          renderer.setSize(newW, height);
        }
      }
    });
    resizeObserver.observe(container);

    // Animation Loop
    let lastTime = performance.now();

    const animate = (time: number) => {
      const dt = (time - lastTime) / 1000;
      lastTime = time;

      if (isRunning) {
        timeOffsetRef.current += dt * speedMultiplier * 1.5;
      }

      // Smooth orbit rotation from mouse drag
      ensembleGroup.rotation.x = rotationRef.current.x;
      ensembleGroup.rotation.y = rotationRef.current.y;

      // Update realization vertex positions with animated phase/time wave
      const phase = timeOffsetRef.current;

      for (let m = 0; m < M; m++) {
        const line = lineMeshes[m]!;
        const posAttr = line.geometry.attributes.position as THREE.BufferAttribute;
        const r = data.realizations[m]!;
        const z = zOffset + m * zSpacing;

        for (let i = 0; i < N; i++) {
          const u = i / (N - 1);
          const x = (u - 0.5) * xSpan;
          // Animated wave traveling through realizations
          const waveShift = Math.sin(phase + u * 4 + m * 0.2) * 0.15;
          const y = (r[i] ?? 0) * 0.9 + waveShift;
          posAttr.setXYZ(i, x, y, z);
        }
        posAttr.needsUpdate = true;
      }

      // Update Mean Line
      const meanPosAttr = meanLine.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < N; i++) {
        const u = i / (N - 1);
        const x = (u - 0.5) * xSpan;
        const y = (data.meanFunction[i] ?? 0) * 0.9;
        meanPosAttr.setXYZ(i, x, y, 0); // At center z=0
      }
      meanPosAttr.needsUpdate = true;

      renderer.render(scene, camera);
      animFrameRef.current = requestAnimationFrame(animate);
    };

    animFrameRef.current = requestAnimationFrame(animate);

    // Mouse Drag Controls for Orbit
    const onMouseDown = (e: MouseEvent) => {
      isDraggingRef.current = true;
      prevMouseRef.current = { x: e.clientX, y: e.clientY };
      setCameraHint(false);
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!isDraggingRef.current) return;
      const dx = e.clientX - prevMouseRef.current.x;
      const dy = e.clientY - prevMouseRef.current.y;
      prevMouseRef.current = { x: e.clientX, y: e.clientY };

      rotationRef.current.y += dx * 0.008;
      rotationRef.current.x += dy * 0.008;
      // Clamp elevation
      rotationRef.current.x = Math.max(-0.2, Math.min(1.2, rotationRef.current.x));
    };

    const onMouseUp = () => {
      isDraggingRef.current = false;
    };

    const dom = renderer.domElement;
    dom.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    // Cleanup
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      resizeObserver.disconnect();
      dom.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      renderer.dispose();
      lineMeshes.forEach((l) => {
        l.geometry.dispose();
        (l.material as THREE.Material).dispose();
      });
      meanGeo.dispose();
      meanMat.dispose();
      gridHelper.geometry.dispose();
      (gridHelper.material as THREE.Material).dispose();
    };
  }, [data, selectedRealizationIdx, isRunning, speedMultiplier]);

  return (
    <div className="relative w-full rounded-xl overflow-hidden bg-[#08090a] border border-[var(--border)] group">
      {/* 3D Canvas mount point */}
      <div ref={containerRef} className="w-full h-[340px] block cursor-grab active:cursor-grabbing" />

      {/* Floating 3D HUD & Instructions */}
      <div className="absolute top-3 left-3 flex items-center gap-2 pointer-events-none">
        <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#0f1011]/90 border border-[#1c1d1e] text-[11px] font-mono text-[#f7f8f8]">
          <Rotate3D className="w-3.5 h-3.5 text-[#f7bf8b]" />
          <span>3D Space: (Time t × Realization m × Amplitude X)</span>
        </span>
      </div>

      <div className="absolute top-3 right-3 flex items-center gap-2 pointer-events-none">
        <span className="px-2 py-0.5 rounded bg-[#0f1011]/90 border border-[#1c1d1e] text-[10px] font-mono tabular-nums text-[#d0d6e0]">
          Speed: {speedMultiplier}x {isRunning ? '▶ Running' : '⏸ Paused'}
        </span>
      </div>

      {cameraHint && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 pointer-events-none bg-[#0f1011]/90 text-[#f7bf8b] px-3 py-1 rounded-full text-[11px] font-mono border border-[#1c1d1e] flex items-center gap-1.5">
          <span>Click & Drag to rotate 3D view</span>
        </div>
      )}

      {/* Legend at bottom left */}
      <div className="absolute bottom-3 left-3 flex items-center gap-3 bg-[#0f1011]/90 px-3 py-1.5 rounded-lg border border-[#1c1d1e] text-[10px] font-mono text-[#d0d6e0] pointer-events-none">
        <div className="flex items-center gap-1">
          <span className="w-3 h-0.5 bg-[#f7bf8b]" /> Selected Path
        </div>
        <div className="flex items-center gap-1">
          <span className="w-3 h-0.5 bg-[#8a8f98]" /> Realizations
        </div>
        <div className="flex items-center gap-1">
          <span className="w-3 h-0.5 bg-[#f7f8f8]" /> Mean μ(t)
        </div>
      </div>
    </div>
  );
}
