import { evaluatePropagation } from './terrain';
import { RECEIVERS, type CommWorldSnapshot } from './state';

export const stations = [
  { name: 'University', hz: 6000, x: -35, z: 8, program: 'Lecture' },
  { name: 'City', hz: 9000, x: 25, z: 28, program: 'Music' },
  { name: 'News', hz: 12000, x: 34, z: -24, program: 'Bulletin' },
  { name: 'Community', hz: 14000, x: -15, z: 34, program: 'Voice' },
];

export function tuneStation(snap: CommWorldSnapshot, station: (typeof stations)[number]): CommWorldSnapshot {
  return {
    ...snap,
    world: { ...snap.world, stations: true },
    params: { ...snap.params, scheme: 'AM', rxTuningFreqHz: station.hz },
  };
}

export function reception(snap: CommWorldSnapshot, car: { x: number; z: number; vx?: number; vz?: number }) {
  const { params, world, activeReceiverId: id } = snap;
  const rx = RECEIVERS.find((r) => r.id === id)!;
  const x = rx.isMobile ? car.x : id === 'portable' ? world.portableX : rx.baseX;
  const z = rx.isMobile ? car.z : id === 'portable' ? world.portableZ : rx.baseZ;
  const ignore = id === 'residential' ? 'house-1' : id === 'remote' ? 'remote-cabin' : undefined;
  const link = evaluatePropagation(x, z, rx.antennaHeightM, params, ignore, world);
  const rivals = world.stations
    ? stations.map((station) =>
        evaluatePropagation(
          x,
          z,
          rx.antennaHeightM,
          { ...params, fcHz: station.hz, txPowerW: world.stationPower },
          ignore,
          { ...world, towerX: station.x, towerZ: station.z, height: 18, directional: false },
        ),
      )
    : [];
  const interference = rivals.reduce((sum, r) => sum + 10 ** (r.rxPowerDbm / 10), 0);
  const sinr = link.rxPowerDbm - 10 * Math.log10(10 ** (link.noiseFloorDbm / 10) + interference);
  // Project horizontal velocity onto the transmitter-to-car unit vector.
  // Distances and velocities use the same scale of ten metres per scene unit.
  const radial =
    (((x - world.towerX) * (car.vx ?? 0) + (z - world.towerZ) * (car.vz ?? 0)) * 100) / link.distanceM;
  const dopplerHz = rx.isMobile && snap.isSimulating ? (-params.fcHz * radial) / 299792458 : 0;
  return { link, rivals, sinr, params, reflections: world.reflections, dopplerHz };
}
export type Reception = ReturnType<typeof reception>;
