import type { SimulationConfig } from './simulator';

export interface TrafficPreset {
  id: string;
  label: string;
  badge: string;
  config: SimulationConfig;
}

export const TRAFFIC_PRESETS: TrafficPreset[] = [
  {
    id: 'boundary-spike',
    label: 'Window-Edge Double Burst',
    badge: 'EXPOSES FIXED WINDOW BUG',
    config: {
      capacity: 20,
      refillPerSec: 4,
      windowSec: 5,
      durationSec: 15,
      // Heavy requests straddling seconds 4 and 5 (window boundary!)
      trafficBySec: [0, 0, 1, 1, 18, 18, 1, 1, 2, 16, 17, 2, 1, 1, 2]
    }
  },
  {
    id: 'webhook-storm',
    label: 'Webhook Retry Storm',
    badge: 'BURST PROTECTION',
    config: {
      capacity: 15,
      refillPerSec: 5,
      windowSec: 4,
      durationSec: 16,
      trafficBySec: [3, 4, 28, 32, 24, 10, 4, 3, 2, 3, 22, 18, 4, 3, 2, 2]
    }
  },
  {
    id: 'steady-saas',
    label: 'Healthy SaaS Baseline',
    badge: 'LOW REJECTION',
    config: {
      capacity: 20,
      refillPerSec: 8,
      windowSec: 5,
      durationSec: 12,
      trafficBySec: [5, 6, 7, 6, 8, 7, 5, 6, 7, 6, 8, 5]
    }
  }
];
