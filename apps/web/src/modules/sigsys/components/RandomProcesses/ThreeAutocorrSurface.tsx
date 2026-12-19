/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useEffect, useState } from 'react';
import * as THREE from 'three';
import { CorrelationMatrixData } from './types';
import { Rotate3D, Layers, Eye } from 'lucide-react';

interface Props {
  corrData: CorrelationMatrixData;
  isRunning: boolean;
  speedMultiplier: number;
}

export default function ThreeAutocorrSurface({
  corrData,
  isRunning,
  speedMultiplier,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const rotationRef = useRef<{ x: number; y: number }>({ x: 0.65, y: -0.75 });
  const isDraggingRef = useRef<boolean>(false);
  const prevMouseRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const timeOffsetRef = useRef<number>(0);
  const [wireframe, setWireframe] = useState<boolean>(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || 550;
    const height = 300;

    // 1. Scene & Camera
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0f172a);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(0, 9, 14);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // 2. Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.9);
    scene.add(ambientLight);

    const sun = new THREE.DirectionalLight(0xc6ff33, 1.5);
    sun.position.set(8, 15, 8);
    scene.add(sun);

    const fillLight = new THREE.DirectionalLight(0x38bdf8, 0.8);
    fillLight.position.set(-8, -5, -8);
    scene.add(fillLight);

    // 3. Grid
    const grid = new THREE.GridHelper(10, 10, 0x334155, 0x1e293b);
    grid.position.y = -1.5;
    scene.add(grid);

    // 4. Construct Surface Mesh from 2D R Matrix
    const R = corrData.R;
    const n = R.length;
    const meshGroup = new THREE.Group();
    scene.add(meshGroup);

    const planeSize = 9;
    const geometry = new THREE.PlaneGeometry(planeSize, planeSize, n - 1, n - 1);
    geometry.rotateX(-Math.PI / 2); // Lay flat on X-Z plane

    // Find min and max for height normalization and vertex coloring
    let rMin = Infinity;
    let rMax = -Infinity;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const val = R[i]![j]!;
        if (val < rMin) rMin = val;
        if (val > rMax) rMax = val;
      }
    }
    const rSpan = Math.max(1e-4, rMax - rMin);

    // Vertex colors
    const posAttr = geometry.attributes.position as THREE.BufferAttribute;
    const count = posAttr.count;
    const colors = new Float32Array(count * 3);

    const material = new THREE.MeshStandardMaterial({
      roughness: 0.35,
      metalness: 0.25,
      vertexColors: true,
      wireframe: wireframe,
      side: THREE.DoubleSide,
    });

    const surfaceMesh = new THREE.Mesh(geometry, material);
    meshGroup.add(surfaceMesh);

    // Diagonal Ridge Highlight Tube
    const ridgePoints: THREE.Vector3[] = [];
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const x = (u - 0.5) * planeSize;
      const z = (u - 0.5) * planeSize;
      const yNorm = ((R[i]![i]! - rMin) / rSpan) * 2.5 - 0.2;
      ridgePoints.push(new THREE.Vector3(x, yNorm, z));
    }
    const ridgeCurve = new THREE.CatmullRomCurve3(ridgePoints);
    const ridgeGeo = new THREE.TubeGeometry(ridgeCurve, 40, 0.08, 8, false);
    const ridgeMat = new THREE.MeshStandardMaterial({
      color: 0xc6ff33,
      emissive: 0xc6ff33,
      emissiveIntensity: 0.6,
    });
    const ridgeMesh = new THREE.Mesh(ridgeGeo, ridgeMat);
    meshGroup.add(ridgeMesh);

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
        timeOffsetRef.current += dt * speedMultiplier * 1.2;
      }

      meshGroup.rotation.x = rotationRef.current.x;
      meshGroup.rotation.y = rotationRef.current.y;

      const phase = timeOffsetRef.current;

      // Update surface vertex elevations and colors
      let idx = 0;
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          const val = R[i]![j]!;
          const norm = (val - rMin) / rSpan;
          // Animated ripple overlay along lag diagonals
          const ripple = Math.sin(phase + (i - j) * 0.4) * 0.08;
          const y = norm * 2.8 - 0.5 + ripple;

          posAttr.setY(idx, y);

          // Color: Slate (valleys) -> Sky Blue -> Lime (peaks)
          if (norm > 0.6) {
            // Lime #C6FF33
            colors[idx * 3] = 0.77 + 0.2 * norm;
            colors[idx * 3 + 1] = 1.0;
            colors[idx * 3 + 2] = 0.2;
          } else if (norm > 0.3) {
            // Sky Blue #38BDF8
            colors[idx * 3] = 0.22;
            colors[idx * 3 + 1] = 0.74;
            colors[idx * 3 + 2] = 0.97;
          } else {
            // Deep Indigo / Slate
            colors[idx * 3] = 0.15;
            colors[idx * 3 + 1] = 0.23;
            colors[idx * 3 + 2] = 0.4;
          }
          idx++;
        }
      }
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      posAttr.needsUpdate = true;
      geometry.computeVertexNormals();

      renderer.render(scene, camera);
      animFrameRef.current = requestAnimationFrame(animate);
    };

    animFrameRef.current = requestAnimationFrame(animate);

    // Mouse drag
    const onMouseDown = (e: MouseEvent) => {
      isDraggingRef.current = true;
      prevMouseRef.current = { x: e.clientX, y: e.clientY };
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!isDraggingRef.current) return;
      const dx = e.clientX - prevMouseRef.current.x;
      const dy = e.clientY - prevMouseRef.current.y;
      prevMouseRef.current = { x: e.clientX, y: e.clientY };

      rotationRef.current.y += dx * 0.008;
      rotationRef.current.x += dy * 0.008;
      rotationRef.current.x = Math.max(0.1, Math.min(1.4, rotationRef.current.x));
    };

    const onMouseUp = () => {
      isDraggingRef.current = false;
    };

    const dom = renderer.domElement;
    dom.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      resizeObserver.disconnect();
      dom.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      renderer.dispose();
      geometry.dispose();
      material.dispose();
      ridgeGeo.dispose();
      ridgeMat.dispose();
    };
  }, [corrData, wireframe, isRunning, speedMultiplier]);

  return (
    <div className="relative w-full rounded-xl overflow-hidden bg-slate-900 border border-slate-800 shadow-inner group">
      <div ref={containerRef} className="w-full h-[300px] block cursor-grab active:cursor-grabbing" />

      {/* Floating HUD */}
      <div className="absolute top-3 left-3 flex items-center gap-2 pointer-events-none">
        <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-950/80 border border-slate-700/80 text-[11px] font-mono text-white shadow-xs">
          <Rotate3D className="w-3.5 h-3.5 text-[#C6FF33]" />
          <span>3D Surface: z = R_X(t₁, t₂)</span>
        </span>
      </div>

      <div className="absolute top-3 right-3 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setWireframe(!wireframe)}
          className={`px-2 py-1 rounded text-[11px] font-mono transition-colors border ${
            wireframe
              ? 'bg-[#C6FF33] text-black border-[#C6FF33] font-bold'
              : 'bg-black/60 text-slate-300 border-white/10 hover:text-white'
          }`}
        >
          {wireframe ? 'Solid Mesh' : 'Wireframe'}
        </button>
      </div>

      <div className="absolute bottom-3 left-3 flex items-center gap-3 bg-slate-950/70 px-3 py-1.5 rounded-lg border border-slate-800 text-[10px] font-mono text-slate-300 pointer-events-none">
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-1 bg-[#C6FF33] rounded" />
          <span>WSS Diagonal Ridge (t₁ = t₂)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-1 bg-sky-400 rounded" />
          <span>Correlation Valleys</span>
        </div>
      </div>
    </div>
  );
}
