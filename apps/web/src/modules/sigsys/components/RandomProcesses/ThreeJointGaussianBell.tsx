/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useEffect, useState } from 'react';
import * as THREE from 'three';
import { Rotate3D, Eye } from 'lucide-react';

interface Props {
  mean1: number;
  mean2: number;
  std1: number;
  std2: number;
  rho: number;
  isRunning: boolean;
  speedMultiplier: number;
}

export default function ThreeJointGaussianBell({
  mean1,
  mean2,
  std1,
  std2,
  rho,
  isRunning,
  speedMultiplier,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const rotationRef = useRef<{ x: number; y: number }>({ x: 0.7, y: -0.6 });
  const isDraggingRef = useRef<boolean>(false);
  const prevMouseRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const timeOffsetRef = useRef<number>(0);
  const [wireframe, setWireframe] = useState<boolean>(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || 550;
    const height = 260;

    // 1. Scene, Camera, Renderer
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0f172a);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(0, 8, 12);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // 2. Lights
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.9);
    scene.add(ambientLight);

    const sun = new THREE.DirectionalLight(0xc6ff33, 1.4);
    sun.position.set(10, 15, 10);
    scene.add(sun);

    const fillLight = new THREE.DirectionalLight(0x38bdf8, 0.7);
    fillLight.position.set(-10, -5, -10);
    scene.add(fillLight);

    // 3. Grid Plane
    const grid = new THREE.GridHelper(8, 8, 0x334155, 0x1e293b);
    grid.position.y = -1.2;
    scene.add(grid);

    // 4. Group & Surface
    const bellGroup = new THREE.Group();
    scene.add(bellGroup);

    const res = 48;
    const span = 6;
    const geometry = new THREE.PlaneGeometry(span, span, res, res);
    geometry.rotateX(-Math.PI / 2);

    const posAttr = geometry.attributes.position as THREE.BufferAttribute;
    const count = posAttr.count;
    const colors = new Float32Array(count * 3);

    const material = new THREE.MeshStandardMaterial({
      roughness: 0.3,
      metalness: 0.2,
      vertexColors: true,
      wireframe: wireframe,
      side: THREE.DoubleSide,
    });

    const bellMesh = new THREE.Mesh(geometry, material);
    bellGroup.add(bellMesh);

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

    let lastTime = performance.now();

    const animate = (time: number) => {
      const dt = (time - lastTime) / 1000;
      lastTime = time;

      if (isRunning) {
        timeOffsetRef.current += dt * speedMultiplier * 1.5;
      }

      bellGroup.rotation.x = rotationRef.current.x;
      bellGroup.rotation.y = rotationRef.current.y;

      const phase = timeOffsetRef.current;
      // Clamped rho with slight animation breathing
      const breath = Math.sin(phase) * 0.05;
      const curRho = Math.max(-0.96, Math.min(0.96, rho + breath));
      const s1 = Math.max(0.5, std1);
      const s2 = Math.max(0.5, std2);
      const oneMinusRho2 = Math.max(0.01, 1 - curRho * curRho);
      const normFactor = 1 / (2 * Math.PI * s1 * s2 * Math.sqrt(oneMinusRho2));

      let idx = 0;
      for (let i = 0; i <= res; i++) {
        for (let j = 0; j <= res; j++) {
          const u = i / res;
          const v = j / res;
          const x = (u - 0.5) * span;
          const z = (v - 0.5) * span;

          const dx = (x - mean1) / s1;
          const dz = (z - mean2) / s2;
          const exponent = -0.5 * (dx * dx - 2 * curRho * dx * dz + dz * dz) / oneMinusRho2;
          const pdfVal = normFactor * Math.exp(Math.max(-20, exponent));
          const y = pdfVal * 7.0 - 1.2;

          posAttr.setY(idx, y);

          // Color gradient: Top lime #C6FF33, sides sky blue, bottom slate
          const heightNorm = Math.min(1, Math.max(0, (y + 1.2) / 2.5));
          if (heightNorm > 0.6) {
            colors[idx * 3] = 0.77 + 0.2 * heightNorm;
            colors[idx * 3 + 1] = 1.0;
            colors[idx * 3 + 2] = 0.2;
          } else if (heightNorm > 0.25) {
            colors[idx * 3] = 0.22;
            colors[idx * 3 + 1] = 0.74;
            colors[idx * 3 + 2] = 0.97;
          } else {
            colors[idx * 3] = 0.15;
            colors[idx * 3 + 1] = 0.23;
            colors[idx * 3 + 2] = 0.45;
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
    };
  }, [mean1, mean2, std1, std2, rho, wireframe, isRunning, speedMultiplier]);

  return (
    <div className="relative w-full rounded-xl overflow-hidden bg-slate-900 border border-slate-800 shadow-inner group">
      <div ref={containerRef} className="w-full h-[260px] block cursor-grab active:cursor-grabbing" />

      {/* Floating HUD */}
      <div className="absolute top-3 left-3 flex items-center gap-2 pointer-events-none">
        <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-950/80 border border-slate-700/80 text-[11px] font-mono text-white shadow-xs">
          <Rotate3D className="w-3.5 h-3.5 text-[#C6FF33]" />
          <span>3D Joint PDF: z = f_X(x₁, x₂; t₁, t₂)</span>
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
        <span className="text-[#C6FF33] font-bold">Correlation Tilt ρ = {rho.toFixed(2)}</span>
        <span>Drag to orbit in 3D</span>
      </div>
    </div>
  );
}
