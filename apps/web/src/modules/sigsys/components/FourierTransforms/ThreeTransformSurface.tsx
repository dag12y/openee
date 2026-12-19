/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useEffect, useState } from 'react';
import * as THREE from 'three';
import { ComplexNumber } from './types';
import { evaluateSPlaneTransferFunction, evaluateZPlaneTransferFunction } from './mathTransforms';
import { Rotate3D, Layers, Eye } from 'lucide-react';

interface Props {
  plane: 's' | 'z';
  poles: ComplexNumber[];
  zeros: ComplexNumber[];
  gain?: number;
  isRunning?: boolean;
}

export default function ThreeTransformSurface({
  plane,
  poles,
  zeros,
  gain = 1.0,
  isRunning = true,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const rotationRef = useRef<{ x: number; y: number }>({ x: 0.65, y: -0.6 });
  const isDraggingRef = useRef<boolean>(false);
  const prevMouseRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [wireframe, setWireframe] = useState<boolean>(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || 550;
    const height = 300;

    // 1. Scene, Camera, Renderer
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0f172a); // Deep slate

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 10, 13);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // 2. Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.9);
    scene.add(ambientLight);

    const dirLight1 = new THREE.DirectionalLight(0xc6ff33, 1.4); // Lime accent
    dirLight1.position.set(6, 12, 6);
    scene.add(dirLight1);

    const dirLight2 = new THREE.DirectionalLight(0x38bdf8, 0.8); // Sky blue
    dirLight2.position.set(-6, -4, -6);
    scene.add(dirLight2);

    // 3. Coordinate Grid
    const grid = new THREE.GridHelper(10, 10, 0x475569, 0x1e293b);
    grid.position.y = -0.05;
    scene.add(grid);

    // 4. Transform Surface Group
    const surfaceGroup = new THREE.Group();
    scene.add(surfaceGroup);

    const res = 48;
    const span = 8.0;
    const geometry = new THREE.PlaneGeometry(span, span, res, res);
    geometry.rotateX(-Math.PI / 2); // Flat on X-Z plane

    const posAttr = geometry.attributes.position;
    const count = posAttr!.count;
    const colors = new Float32Array(count * 3);

    // Compute surface heights
    const maxZLimit = 5.0;
    for (let i = 0; i < count; i++) {
      const x = posAttr!.getX(i);
      const z = posAttr!.getZ(i);

      let mag = 0;
      if (plane === 's') {
        // x = sigma, -z = omega
        const sigma = (x / (span / 2)) * 3;
        const omega = (-z / (span / 2)) * 5;
        const resH = evaluateSPlaneTransferFunction(poles, zeros, gain, { re: sigma, im: omega });
        mag = Math.min(maxZLimit, resH.magnitude * 0.7);
      } else {
        // Z-plane: x = Re(z), -z = Im(z)
        const re = (x / (span / 2)) * 2;
        const im = (-z / (span / 2)) * 2;
        const resZ = evaluateZPlaneTransferFunction(poles, zeros, gain, { re, im });
        mag = Math.min(maxZLimit, resZ.magnitude * 0.6);
      }

      posAttr!.setY(i, mag);

      // Color mapping: lime peak (#C6FF33), cyan mid, slate base
      const norm = mag / maxZLimit;
      if (norm > 0.6) {
        colors[i * 3] = 0.78;     // R
        colors[i * 3 + 1] = 1.0;  // G (#C6FF33)
        colors[i * 3 + 2] = 0.2;  // B
      } else if (norm > 0.2) {
        colors[i * 3] = 0.05;
        colors[i * 3 + 1] = 0.6 + norm * 0.4;
        colors[i * 3 + 2] = 0.9;
      } else {
        colors[i * 3] = 0.15;
        colors[i * 3 + 1] = 0.25;
        colors[i * 3 + 2] = 0.45;
      }
    }

    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.computeVertexNormals();

    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.35,
      metalness: 0.2,
      side: THREE.DoubleSide,
      wireframe,
    });

    const mesh = new THREE.Mesh(geometry, material);
    surfaceGroup.add(mesh);

    // 5. Draw highlighted contour: jw axis (s-plane) or unit circle (z-plane)
    if (plane === 's') {
      // Line along x = 0 (jw axis)
      const linePts: THREE.Vector3[] = [];
      const numPts = 64;
      for (let k = 0; k <= numPts; k++) {
        const omega = -5 + (10 * k) / numPts;
        const resH = evaluateSPlaneTransferFunction(poles, zeros, gain, { re: 0, im: omega });
        const y = Math.min(maxZLimit, resH.magnitude * 0.7) + 0.04;
        const z = -(omega / 5) * (span / 2);
        linePts.push(new THREE.Vector3(0, y, z));
      }
      const lineGeom = new THREE.BufferGeometry().setFromPoints(linePts);
      const lineMat = new THREE.LineBasicMaterial({ color: 0xc6ff33, linewidth: 3 });
      const jwLine = new THREE.Line(lineGeom, lineMat);
      surfaceGroup.add(jwLine);
    } else {
      // Unit circle in z-plane (r = 1)
      const circlePts: THREE.Vector3[] = [];
      const numPts = 72;
      for (let k = 0; k <= numPts; k++) {
        const angle = (2 * Math.PI * k) / numPts;
        const re = Math.cos(angle);
        const im = Math.sin(angle);
        const resZ = evaluateZPlaneTransferFunction(poles, zeros, gain, { re, im });
        const y = Math.min(maxZLimit, resZ.magnitude * 0.6) + 0.04;
        const x = (re / 2) * (span / 2);
        const z = -(im / 2) * (span / 2);
        circlePts.push(new THREE.Vector3(x, y, z));
      }
      const circleGeom = new THREE.BufferGeometry().setFromPoints(circlePts);
      const circleMat = new THREE.LineBasicMaterial({ color: 0xc6ff33, linewidth: 3 });
      const unitCircLine = new THREE.Line(circleGeom, circleMat);
      surfaceGroup.add(unitCircLine);
    }

    // Mouse interaction handlers
    const onMouseDown = (e: MouseEvent) => {
      isDraggingRef.current = true;
      prevMouseRef.current = { x: e.clientX, y: e.clientY };
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!isDraggingRef.current) return;
      const dx = e.clientX - prevMouseRef.current.x;
      const dy = e.clientY - prevMouseRef.current.y;
      prevMouseRef.current = { x: e.clientX, y: e.clientY };

      rotationRef.current.y += dx * 0.01;
      rotationRef.current.x = Math.max(0.1, Math.min(Math.PI / 2 - 0.05, rotationRef.current.x + dy * 0.01));
    };

    const onMouseUp = () => {
      isDraggingRef.current = false;
    };

    const dom = renderer.domElement;
    dom.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    // Animation Loop
    const animate = () => {
      if (isRunning && !isDraggingRef.current) {
        rotationRef.current.y += 0.003;
      }

      surfaceGroup.rotation.x = rotationRef.current.x;
      surfaceGroup.rotation.y = rotationRef.current.y;

      renderer.render(scene, camera);
      animFrameRef.current = requestAnimationFrame(animate);
    };

    animFrameRef.current = requestAnimationFrame(animate);

    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      dom.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      renderer.dispose();
      geometry.dispose();
      material.dispose();
    };
  }, [plane, poles, zeros, gain, isRunning, wireframe]);

  return (
    <div className="relative w-full rounded-xl overflow-hidden border border-slate-700 bg-[#0F172A] shadow-md">
      {/* 3D Canvas Mount Point */}
      <div ref={containerRef} className="w-full h-[300px] cursor-grab active:cursor-grabbing" />

      {/* Floating 3D Controls */}
      <div className="absolute top-3 left-3 flex items-center gap-2">
        <span className="px-2.5 py-1 rounded-md bg-black/60 backdrop-blur-md text-[#C6FF33] font-mono text-[11px] font-bold border border-white/10 flex items-center gap-1.5">
          <Rotate3D className="w-3.5 h-3.5" />
          <span>3D |H({plane === 's' ? 's' : 'z'})| Surface</span>
        </span>
      </div>

      <div className="absolute top-3 right-3 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setWireframe(!wireframe)}
          className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-medium transition-all border ${
            wireframe
              ? 'bg-[#C6FF33] text-black border-black/20 font-bold'
              : 'bg-black/50 text-white/80 border-white/10 hover:bg-black/70'
          }`}
        >
          {wireframe ? 'Solid' : 'Wireframe'}
        </button>
      </div>

      {/* Surface Legend */}
      <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-[10px] font-mono text-slate-300 bg-black/50 backdrop-blur-xs px-3 py-1.5 rounded-lg border border-white/10">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#C6FF33]" />
          <span>Poles = Infinite Peaks</span>
          <span className="text-slate-500">·</span>
          <span>Zeros = Zero Wells</span>
        </div>
        <span className="text-slate-400 hidden sm:inline">
          Lime Contour = {plane === 's' ? 'jω Fourier Cross-Section' : 'Unit Circle DTFT Contour'}
        </span>
      </div>
    </div>
  );
}
