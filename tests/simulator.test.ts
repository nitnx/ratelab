import { describe, expect, it } from 'vitest';
import { compareAllAlgorithms, simulateSingle, type SimulationConfig } from '../src/engine/simulator';
import { TRAFFIC_PRESETS } from '../src/engine/presets';

describe('RateLab distributed rate-limiter simulator', () => {
  it('enforces Token Bucket capacity and sustained refill accurately', () => {
    const cfg: SimulationConfig = {
      capacity: 10,
      refillPerSec: 2,
      windowSec: 5,
      durationSec: 4,
      trafficBySec: [12, 0, 5, 1]
    };
    const res = simulateSingle('token-bucket', cfg);
    expect(res.ticks[0].allowed).toBe(10);
    expect(res.ticks[0].rejected).toBe(2);
    expect(res.ticks[1].fillLevel).toBe(2);
    expect(res.ticks[2].allowed).toBe(4);
    expect(res.ticks[2].rejected).toBe(1);
  });

  it('smooths traffic in Leaky Bucket at constant drain rate', () => {
    const cfg = TRAFFIC_PRESETS[1].config;
    const res = simulateSingle('leaky-bucket', cfg);
    expect(res.peakAllowedRps).toBeLessThanOrEqual(cfg.refillPerSec);
    expect(res.totalRejected).toBeGreaterThan(0);
  });

  it('reproduces Fixed Window boundary spike bug vs Sliding Window Counter', () => {
    const cfg = TRAFFIC_PRESETS[0].config;
    const report = compareAllAlgorithms(cfg);
    const fw = report.results.find((r) => r.algorithm === 'fixed-window')!;
    const sw = report.results.find((r) => r.algorithm === 'sliding-window-counter')!;
    expect(fw.boundarySpikeRatio).toBeGreaterThan(1.4);
    expect(sw.totalAllowed).toBeLessThanOrEqual(fw.totalAllowed);
    expect(report.recommendedAlgo).toBe('sliding-window-counter');
  });

  it('allows 100% of steady traffic below baseline quota with zero rejections', () => {
    const cfg = TRAFFIC_PRESETS[2].config;
    const res = simulateSingle('token-bucket', cfg);
    expect(res.totalRejected).toBe(0);
    expect(res.rejectRatePct).toBe(0);
  });

  it('generates valid Redis Lua scripts for every algorithm', () => {
    const report = compareAllAlgorithms(TRAFFIC_PRESETS[0].config);
    expect(report.results.length).toBe(4);
    for (const r of report.results) {
      expect(r.luaScript).toContain('redis.call');
    }
  });

  it('handles zero incoming traffic cleanly without division by zero', () => {
    const emptyCfg: SimulationConfig = {
      capacity: 10,
      refillPerSec: 2,
      windowSec: 5,
      durationSec: 3,
      trafficBySec: [0, 0, 0]
    };
    const report = compareAllAlgorithms(emptyCfg);
    expect(report.results.every((r) => r.rejectRatePct === 0 && r.totalAllowed === 0)).toBe(true);
  });
});
