/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useEffect, useState } from 'react';
import * as THREE from 'three';
import { Rotate3D, Eye, Layers } from 'lucide-react';
import { BivariateGaussianParams } from './types';
import { bivariateGaussianPdf } from './mathProbability';

interface Props {
  params: BivariateGaussianParams;
  isRunning?: boolean;
  speedMultiplier?: number;
}

export default function ThreeBivariateGaussian({
  params,
  isRunning = true,
  speedMultiplier = 1,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const rotationRef = useRef<{ x: number; y: number }>({ x: 0.65, y: -0.65 });
  const isDraggingRef = useRef<boolean>(false);
  const prevMouseRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const timeOffsetRef = useRef<number>(0);

  const [wireframe, setWireframe] = useState<boolean>(false);
  const [showSlice, setShowSlice] = useState<boolean>(true);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || 550;
    const height = 300;

    // 1. Scene, Camera, Renderer
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0f172a); // Slate-900 dark backdrop

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(0, 10, 14);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // 2. Lights
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.85);
    scene.add(ambientLight);

    const dirLight1 = new THREE.DirectionalLight(0xc6ff33, 1.2); // Lime accent light
    dirLight1.position.set(6, 12, 8);
    scene.add(dirLight1);

    const dirLight2 = new THREE.DirectionalLight(0x38bdf8, 0.9); // Sky blue fill light
    dirLight2.position.set(-8, 5, -6);
    scene.add(dirLight2);

    // Root pivot group for user drag rotation
    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // 3. Grid Helper
    const grid = new THREE.GridHelper(10, 20, 0x334155, 0x1e293b);
    grid.position.y = -0.01;
    rootGroup.add(grid);

    // 4. Bivariate Gaussian Surface Mesh
    const gridDim = 50;
    const geometry = new THREE.PlaneGeometry(8, 8, gridDim, gridDim);
    geometry.rotateX(-Math.PI / 2);

    const count = geometry.attributes.position!.count;
    const colors = new Float32Array(count * 3);

    const colorLow = new THREE.Color(0x1e293b);
    const colorMid = new THREE.Color(0x0284c7);
    const colorPeak = new THREE.Color(0xc6ff33); // Lime highlight peak

    // Evaluate surface heights and vertex colors
    const posAttr = geometry.attributes.position;
    let maxPdf = 0.0001;

    // First pass: find max density for scale
    for (let i = 0; i < count; i++) {
      const px = posAttr!.getX(i);
      const pz = posAttr!.getZ(i);
      // Map 3D plane coordinates to model domain (standard range approx [-3.5, 3.5])
      const simX = params.meanX + (px / 4) * (3.5 * Math.max(0.2, params.stdX));
      const simY = params.meanY + (pz / 4) * (3.5 * Math.max(0.2, params.stdY));
      const pdfVal = bivariateGaussianPdf(simX, simY, params);
      if (pdfVal > maxPdf) maxPdf = pdfVal;
    }

    // Second pass: set height and gradient colors
    const heightScale = 4.2 / maxPdf;
    for (let i = 0; i < count; i++) {
      const px = posAttr!.getX(i);
      const pz = posAttr!.getZ(i);
      const simX = params.meanX + (px / 4) * (3.5 * Math.max(0.2, params.stdX));
      const simY = params.meanY + (pz / 4) * (3.5 * Math.max(0.2, params.stdY));
      const pdfVal = bivariateGaussianPdf(simX, simY, params);

      const py = pdfVal * heightScale;
      posAttr!.setY(i, py);

      const ratio = Math.max(0, Math.min(1, pdfVal / maxPdf));
      let vertexColor: THREE.Color;
      if (ratio < 0.45) {
        vertexColor = colorLow.clone().lerp(colorMid, ratio / 0.45);
      } else {
        vertexColor = colorMid.clone().lerp(colorPeak, (ratio - 0.45) / 0.55);
      }
      colors[i * 3] = vertexColor.r;
      colors[i * 3 + 1] = vertexColor.g;
      colors[i * 3 + 2] = vertexColor.b;
    }

    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.computeVertexNormals();

    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.25,
      metalness: 0.1,
      wireframe,
      side: THREE.DoubleSide,
    });

    const surfaceMesh = new THREE.Mesh(geometry, material);
    rootGroup.add(surfaceMesh);

    // 5. Slice Plane for Conditional Distribution Y | X = sliceX
    let sliceLine: THREE.Line | null = null;
    if (showSlice) {
      // Map sliceX to 3D mesh X
      const safeStdX = Math.max(0.2, params.stdX);
      const normSliceX = (params.sliceX - params.meanX) / (3.5 * safeStdX);
      const meshSliceX = Math.max(-4, Math.min(4, normSliceX * 4));

      const slicePoints: THREE.Vector3[] = [];
      const sliceSteps = 60;
      for (let s = 0; s <= sliceSteps; s++) {
        const pz = -4 + (s / sliceSteps) * 8;
        const simY = params.meanY + (pz / 4) * (3.5 * Math.max(0.2, params.stdY));
        const pdfVal = bivariateGaussianPdf(params.sliceX, simY, params);
        const py = pdfVal * heightScale + 0.05;
        slicePoints.push(new THREE.Vector3(meshSliceX, py, pz));
      }

      const sliceGeom = new THREE.BufferGeometry().setFromPoints(slicePoints);
      const sliceMat = new THREE.LineBasicMaterial({
        color: 0xffffff,
        linewidth: 3,
      });
      sliceLine = new THREE.Line(sliceGeom, sliceMat);
      rootGroup.add(sliceLine);
    }

    // 6. Interaction listeners
    const handleMouseDown = (e: MouseEvent) => {
      isDraggingRef.current = true;
      prevMouseRef.current = { x: e.clientX, y: e.clientY };
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (!isDraggingRef.current) return;
      const dx = e.clientX - prevMouseRef.current.x;
      const dy = e.clientY - prevMouseRef.current.y;
      rotationRef.current.y += dx * 0.008;
      rotationRef.current.x = Math.max(
        0.1,
        Math.min(1.4, rotationRef.current.x + dy * 0.008)
      );
      prevMouseRef.current = { x: e.clientX, y: e.clientY };
    };

    const handleMouseUp = () => {
      isDraggingRef.current = false;
    };

    const domEl = renderer.domElement;
    domEl.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    // 7. Animation Loop
    const animate = () => {
      if (isRunning && !isDraggingRef.current) {
        timeOffsetRef.current += 0.003 * speedMultiplier;
        rootGroup.rotation.y = rotationRef.current.y + Math.sin(timeOffsetRef.current) * 0.15;
      } else {
        rootGroup.rotation.y = rotationRef.current.y;
      }
      rootGroup.rotation.x = rotationRef.current.x;

      renderer.render(scene, camera);
      animFrameRef.current = requestAnimationFrame(animate);
    };

    animate();

    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      domEl.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      geometry.dispose();
      material.dispose();
      if (sliceLine) {
        sliceLine.geometry.dispose();
        (sliceLine.material as THREE.Material).dispose();
      }
      renderer.dispose();
    };
  }, [params, wireframe, showSlice, isRunning, speedMultiplier]);

  return (
    <div className="relative w-full rounded-xl overflow-hidden border border-slate-700/60 bg-slate-900 shadow-inner">
      {/* 3D WebGL Canvas Viewport */}
      <div ref={containerRef} className="w-full h-[300px] cursor-grab active:cursor-grabbing" />

      {/* Top Overlay Badge & Controls */}
      <div className="absolute top-3 left-3 flex items-center gap-2 pointer-events-none">
        <span className="px-2.5 py-1 rounded-md bg-black/60 backdrop-blur-xs text-[11px] font-mono text-[#C6FF33] border border-[#C6FF33]/30 flex items-center gap-1.5 shadow-xs">
          <Rotate3D className="w-3.5 h-3.5 animate-spin" style={{ animationDuration: '8s' }} />
          3D Joint PDF Surface f_XY(x,y)
        </span>
        <span className="hidden sm:inline-block px-2 py-1 rounded-md bg-black/50 text-[10px] text-slate-400 font-mono">
          Drag to Orbit
        </span>
      </div>

      <div className="absolute top-3 right-3 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setShowSlice(!showSlice)}
          className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors flex items-center gap-1.5 backdrop-blur-xs ${
            showSlice
              ? 'bg-[#C6FF33] text-black border-[#C6FF33] font-semibold'
              : 'bg-black/50 text-slate-300 border-slate-700 hover:text-white'
          }`}
          title="Toggle Conditional Slice line"
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Slice (X=x₀)</span>
        </button>

        <button
          type="button"
          onClick={() => setWireframe(!wireframe)}
          className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors flex items-center gap-1.5 backdrop-blur-xs ${
            wireframe
              ? 'bg-[#C6FF33] text-black border-[#C6FF33] font-semibold'
              : 'bg-black/50 text-slate-300 border-slate-700 hover:text-white'
          }`}
          title="Toggle Wireframe"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>{wireframe ? 'Solid' : 'Wireframe'}</span>
        </button>
      </div>

      {/* Bottom Parameter Readout Overlay */}
      <div className="absolute bottom-2 left-3 right-3 flex items-center justify-between pointer-events-none text-[11px] font-mono text-slate-300 bg-black/60 backdrop-blur-xs px-3 py-1.5 rounded-lg border border-slate-800">
        <div>
          <span>ρ = {params.rho.toFixed(2)}</span>
          <span className="mx-2 text-slate-500">|</span>
          <span>σ_X = {params.stdX.toFixed(2)}, σ_Y = {params.stdY.toFixed(2)}</span>
        </div>
        <div className="hidden sm:block text-slate-400">
          White curve: f(Y | X = {params.sliceX.toFixed(2)})
        </div>
      </div>
    </div>
  );
}
