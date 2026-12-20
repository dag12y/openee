import { stations } from './broadcast';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CommReceiverId,
  CommSimParams,
  RECEIVERS,
  STATION_POS,
  type RadioWorld,
} from './state';
import {
  BUILDING_OBSTACLES,
  buildCoverageHeatmapCanvas,
  evaluatePropagation,
  ROAD_LOOP_HALF_X,
  ROAD_LOOP_HALF_Z,
  WORLD_HALF_SIZE,
} from './terrain';

export interface WorldMinimapProps {
  params: CommSimParams;
  world: RadioWorld;
  activeReceiverId: CommReceiverId;
  carPos: { x: number; z: number };
  cameraPos: { x: number; z: number };
  showCoverage: boolean;
  onJumpToXZ: (x: number, z: number) => void;
  onSelectReceiver: (id: CommReceiverId) => void;
}

const MAP_SIZE = 148;
// Focus minimap tightly on the town + East Ridge + Remote Cabin [-80 .. 80]
const VIEW_SPAN = 164;
const VIEW_HALF = VIEW_SPAN / 2;

function worldToMap(x: number, z: number): { mx: number; my: number } {
  return {
    mx: ((x + VIEW_HALF) / VIEW_SPAN) * MAP_SIZE,
    my: ((z + VIEW_HALF) / VIEW_SPAN) * MAP_SIZE,
  };
}

function mapToWorld(mx: number, my: number): { x: number; z: number } {
  return {
    x: (mx / MAP_SIZE) * VIEW_SPAN - VIEW_HALF,
    z: (my / MAP_SIZE) * VIEW_SPAN - VIEW_HALF,
  };
}

const RX_MAP_LABELS: Record<CommReceiverId, string> = {
  residential: 'HOME',
  car: 'CAR',
  portable: 'PARK',
  remote: 'REM',
};

/**
 * Compact clickable 2D town minimap showing real coverage heatmap,
 * buildings, loop road, tower, moving receiver car, and camera position.
 * Adapts automatically to light and dark OpenEE Lab themes.
 */
export const WorldMinimap: React.FC<WorldMinimapProps> = ({
  params,
  world,
  activeReceiverId,
  carPos,
  cameraPos,
  showCoverage,
  onJumpToXZ,
  onSelectReceiver,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [themeRev, setThemeRev] = useState(0);

  useEffect(() => {
    const onTheme = () => setThemeRev((r) => r + 1);
    window.addEventListener('openee-theme-change', onTheme);
    return () => window.removeEventListener('openee-theme-change', onTheme);
  }, []);

  const heatmapCanvas = useMemo(() => {
    return showCoverage ? buildCoverageHeatmapCanvas(params, 64, world) : null;
  }, [
    world,
    showCoverage,
    params.txPowerW,
    params.noiseLevel,
    params.awgnEnabled,
    params.fcHz,
    params.rxTuningFreqHz,
    params.fmHz,
    params.scheme,
    params.deltaFHz,
  ]);

  const rxStatuses = useMemo(() => {
    return RECEIVERS.map((rx) => {
      const px = rx.isMobile ? carPos.x : rx.id === 'portable' ? world.portableX : rx.baseX;
      const pz = rx.isMobile ? carPos.z : rx.id === 'portable' ? world.portableZ : rx.baseZ;
      const prop = evaluatePropagation(
        px,
        pz,
        rx.antennaHeightM,
        params,
        rx.id === 'residential' ? 'house-1' : rx.id === 'remote' ? 'remote-cabin' : undefined,
        world,
      );
      return { rx, x: px, z: pz, color: prop.colorHex, snr: prop.snrDb };
    });
  }, [params, world, carPos.x, carPos.z]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.floor(MAP_SIZE * dpr) || canvas.height !== Math.floor(MAP_SIZE * dpr)) {
      canvas.width = Math.floor(MAP_SIZE * dpr);
      canvas.height = Math.floor(MAP_SIZE * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const isDark = document.documentElement.dataset.theme === 'dark';
    const groundColor = isDark ? '#1e293b' : '#dde7d5';
    const roadColor = isDark ? '#475569' : '#64748b';
    const bldgColor = isDark ? 'rgba(148, 163, 184, 0.42)' : 'rgba(51, 65, 85, 0.65)';
    const stationBldgColor = isDark ? '#cbd5e1' : '#1e293b';
    const labelColor = isDark ? '#f1f5f9' : '#0f172a';
    const ringColor = isDark ? '#f8fafc' : '#0f172a';
    const haloColor = isDark ? 'rgba(15, 23, 42, 0.85)' : 'rgba(255, 255, 255, 0.82)';

    // Base terrain tint
    ctx.fillStyle = groundColor;
    ctx.fillRect(0, 0, MAP_SIZE, MAP_SIZE);

    // Draw cropped coverage heatmap thumbnail aligned to VIEW_HALF
    if (showCoverage && heatmapCanvas) {
      const srcSpan = WORLD_HALF_SIZE * 2;
      const sx = ((WORLD_HALF_SIZE - VIEW_HALF) / srcSpan) * heatmapCanvas.width;
      const sy = ((WORLD_HALF_SIZE - VIEW_HALF) / srcSpan) * heatmapCanvas.height;
      const sw = (VIEW_SPAN / srcSpan) * heatmapCanvas.width;
      const sh = (VIEW_SPAN / srcSpan) * heatmapCanvas.height;
      ctx.save();
      ctx.globalAlpha = isDark ? 0.68 : 0.72;
      ctx.drawImage(heatmapCanvas, sx, sy, sw, sh, 0, 0, MAP_SIZE, MAP_SIZE);
      ctx.restore();
    }

    // East Ridge subtle contour hint
    const ridgeCenter = worldToMap(44, -20);
    ctx.save();
    ctx.strokeStyle = isDark ? 'rgba(203, 213, 225, 0.35)' : 'rgba(71, 85, 105, 0.35)';
    ctx.fillStyle = isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(100, 116, 139, 0.18)';
    ctx.beginPath();
    ctx.ellipse(ridgeCenter.mx, ridgeCenter.my, 11, 20, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Loop road
    const rTL = worldToMap(-ROAD_LOOP_HALF_X, -ROAD_LOOP_HALF_Z);
    const rBR = worldToMap(ROAD_LOOP_HALF_X, ROAD_LOOP_HALF_Z);
    ctx.strokeStyle = roadColor;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(rTL.mx, rTL.my, rBR.mx - rTL.mx, rBR.my - rTL.my, 6);
    ctx.stroke();

    // Buildings
    for (const b of BUILDING_OBSTACLES) {
      const tl = worldToMap(b.x - b.halfW, b.z - b.halfD);
      const br = worldToMap(b.x + b.halfW, b.z + b.halfD);
      ctx.fillStyle = b.id === 'station' ? stationBldgColor : bldgColor;
      ctx.fillRect(tl.mx, tl.my, br.mx - tl.mx, br.my - tl.my);
    }

    const drawTag = (text: string, x: number, y: number) => {
      const cx = Math.max(14, Math.min(MAP_SIZE - 14, x));
      const cy = Math.max(9, Math.min(MAP_SIZE - 4, y));
      ctx.font = '700 7.5px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = haloColor;
      ctx.strokeText(text, cx, cy);
      ctx.fillStyle = labelColor;
      ctx.fillText(text, cx, cy);
    };

    // Competing city stations
    if (world.stations) {
      for (const station of stations) {
        const { mx, my } = worldToMap(station.x, station.z);
        ctx.fillStyle = '#0891b2';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.fillRect(mx - 3, my - 3, 6, 6);
        ctx.strokeRect(mx - 3, my - 3, 6, 6);
        drawTag(station.name.charAt(0), mx, my + 10);
      }
    }

    // Moveable barrier
    if (world.barrier) {
      const { mx, my } = worldToMap(world.barrierX, world.barrierZ);
      ctx.fillStyle = '#d97706';
      ctx.fillRect(mx - 3, my - 5, 6, 10);
    }

    // Broadcast station building marker
    const sPos = worldToMap(STATION_POS.x, STATION_POS.z);
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(sPos.mx - 2.2, sPos.my - 2.2, 4.4, 4.4);

    // Studio tower marker
    const tPos = worldToMap(world.towerX, world.towerZ);
    ctx.fillStyle = '#dc2626';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(tPos.mx, tPos.my, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Receivers colored by real SNR
    for (const item of rxStatuses) {
      const p = worldToMap(item.x, item.z);
      const isActive = item.rx.id === activeReceiverId;
      ctx.fillStyle = item.color;
      ctx.strokeStyle = isActive ? ringColor : '#ffffff';
      ctx.lineWidth = isActive ? 2 : 1.2;
      ctx.beginPath();
      ctx.arc(p.mx, p.my, isActive ? 4.4 : 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (isActive || item.rx.id === 'remote' || item.rx.id === 'residential') {
        drawTag(RX_MAP_LABELS[item.rx.id], p.mx, p.my - 6.5);
      }
    }

    // Camera position reticle
    const cam = worldToMap(cameraPos.x, cameraPos.z);
    const clampedX = Math.max(5, Math.min(MAP_SIZE - 5, cam.mx));
    const clampedY = Math.max(5, Math.min(MAP_SIZE - 5, cam.my));
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(clampedX - 3.5, clampedY);
    ctx.lineTo(clampedX + 3.5, clampedY);
    ctx.moveTo(clampedX, clampedY - 3.5);
    ctx.lineTo(clampedX, clampedY + 3.5);
    ctx.stroke();

    // Tower label clamped safely inside frame
    drawTag('TX', tPos.mx, tPos.my - 6.5);
  }, [heatmapCanvas, showCoverage, rxStatuses, activeReceiverId, cameraPos.x, cameraPos.z, world, themeRev]);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * MAP_SIZE;
    const my = ((e.clientY - rect.top) / rect.height) * MAP_SIZE;

    // Select receiver if clicked close to its marker
    for (const item of rxStatuses) {
      const p = worldToMap(item.x, item.z);
      if (Math.hypot(p.mx - mx, p.my - my) < 9) {
        onSelectReceiver(item.rx.id);
        onJumpToXZ(item.x, item.z);
        return;
      }
    }

    const w = mapToWorld(mx, my);
    onJumpToXZ(w.x, w.z);
  };

  return (
    <canvas
      ref={canvasRef}
      width={MAP_SIZE}
      height={MAP_SIZE}
      onClick={handleClick}
      style={{ width: `${MAP_SIZE}px`, height: `${MAP_SIZE}px`, display: 'block', cursor: 'crosshair' }}
      className="rounded border border-[var(--border)]"
      title="Click map to jump camera · Click a dot to select receiver"
      aria-label="Interactive CommWorld town minimap"
    />
  );
};
