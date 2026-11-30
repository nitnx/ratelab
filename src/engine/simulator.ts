export type LimiterAlgo = 'token-bucket' | 'leaky-bucket' | 'fixed-window' | 'sliding-window-counter';

export interface SimulationConfig {
  capacity: number;      // max requests or tokens in bucket/window
  refillPerSec: number;  // sustained tokens/sec or leak rate/sec
  windowSec: number;     // fixed / sliding window length in seconds
  durationSec: number;   // total simulation horizon in seconds
  trafficBySec: number[]; // incoming RPS per 1s tick
}

export interface TickSample {
  sec: number;
  incoming: number;
  allowed: number;
  rejected: number;
  fillLevel: number;
}

export interface AlgoResult {
  algorithm: LimiterAlgo;
  label: string;
  totalIncoming: number;
  totalAllowed: number;
  totalRejected: number;
  rejectRatePct: number;
  peakAllowedRps: number;
  boundarySpikeRatio: number; // max 2s rolling sum / capacity (highlights Fixed Window edge bugs!)
  ticks: TickSample[];
  luaScript: string;
}

export interface ComparisonReport {
  config: SimulationConfig;
  results: AlgoResult[];
  recommendedAlgo: LimiterAlgo;
  insightSummary: string;
}

function generateLua(algo: LimiterAlgo, cfg: SimulationConfig): string {
  if (algo === 'token-bucket') {
    return `-- Atomic Redis Token Bucket (Capacity=${cfg.capacity}, Refill=${cfg.refillPerSec}/s)
local key = KEYS[1]
local now = tonumber(ARGV[1])
local cap, rate = ${cfg.capacity}, ${cfg.refillPerSec}
local data = redis.call('HMGET', key, 'tokens', 'ts')
local tokens = tonumber(data[1]) or cap
local ts = tonumber(data[2]) or now
tokens = math.min(cap, tokens + math.max(0, now - ts) * rate)
if tokens < 1 then
  redis.call('HMSET', key, 'tokens', tokens, 'ts', now)
  return 0 -- HTTP 429
end
redis.call('HMSET', key, 'tokens', tokens - 1, 'ts', now)
redis.call('EXPIRE', key, ${Math.max(10, cfg.windowSec * 2)})
return 1 -- ALLOWED`;
  }
  if (algo === 'leaky-bucket') {
    return `-- Atomic Redis Leaky Bucket Queue (MaxQueue=${cfg.capacity}, Drain=${cfg.refillPerSec}/s)
local key = KEYS[1]
local now = tonumber(ARGV[1])
local data = redis.call('HMGET', key, 'water', 'ts')
local water = math.max(0, (tonumber(data[1]) or 0) - math.max(0, now - (tonumber(data[2]) or now)) * ${cfg.refillPerSec})
if water + 1 > ${cfg.capacity} then return 0 end
redis.call('HMSET', key, 'water', water + 1, 'ts', now)
return 1`;
  }
  if (algo === 'fixed-window') {
    return `-- Redis Fixed Window Counter (Limit=${cfg.capacity}/${cfg.windowSec}s)
local win = KEYS[1] .. ':' .. math.floor(tonumber(ARGV[1]) / ${cfg.windowSec})
local count = redis.call('INCR', win)
if count == 1 then redis.call('EXPIRE', win, ${cfg.windowSec}) end
return count <= ${cfg.capacity} and 1 or 0`;
  }
  return `-- Atomic Redis Sliding Window Counter (Limit=${cfg.capacity}/${cfg.windowSec}s)
local now = tonumber(ARGV[1])
local win = ${cfg.windowSec}
local cur = math.floor(now / win)
local prevCount = tonumber(redis.call('GET', KEYS[1] .. ':' .. (cur - 1)) or '0')
local curCount = tonumber(redis.call('GET', KEYS[1] .. ':' .. cur) or '0')
local weight = 1 - ((now % win) / win)
if (prevCount * weight + curCount + 1) > ${cfg.capacity} then return 0 end
local nextCur = redis.call('INCR', KEYS[1] .. ':' .. cur)
if nextCur == 1 then redis.call('EXPIRE', KEYS[1] .. ':' .. cur, win * 2) end
return 1`;
}

function finalizeResult(
  algo: LimiterAlgo,
  label: string,
  ticks: TickSample[],
  cfg: SimulationConfig
): AlgoResult {
  const totalIncoming = ticks.reduce((s, t) => s + t.incoming, 0);
  const totalAllowed = ticks.reduce((s, t) => s + t.allowed, 0);
  const totalRejected = ticks.reduce((s, t) => s + t.rejected, 0);
  const peakAllowedRps = ticks.reduce((m, t) => Math.max(m, t.allowed), 0);

  let maxTwoSec = 0;
  for (let i = 0; i < ticks.length; i++) {
    const pair = ticks[i].allowed + (i > 0 ? ticks[i - 1].allowed : 0);
    if (pair > maxTwoSec) maxTwoSec = pair;
  }

  return {
    algorithm: algo,
    label,
    totalIncoming,
    totalAllowed,
    totalRejected,
    rejectRatePct: totalIncoming > 0 ? Number(((totalRejected / totalIncoming) * 100).toFixed(1)) : 0,
    peakAllowedRps,
    boundarySpikeRatio: Number((maxTwoSec / Math.max(1, cfg.capacity)).toFixed(2)),
    ticks,
    luaScript: generateLua(algo, cfg)
  };
}

export function simulateSingle(algo: LimiterAlgo, cfg: SimulationConfig): AlgoResult {
  const cap = Math.max(1, cfg.capacity);
  const refill = Math.max(0.1, cfg.refillPerSec);
  const winSec = Math.max(1, cfg.windowSec);
  const len = Math.max(1, Math.min(cfg.durationSec, cfg.trafficBySec.length || cfg.durationSec));
  const ticks: TickSample[] = [];

  if (algo === 'token-bucket') {
    let tokens = cap;
    for (let s = 0; s < len; s++) {
      if (s > 0) tokens = Math.min(cap, tokens + refill);
      const inc = Math.max(0, Math.round(cfg.trafficBySec[s] ?? 0));
      const allowed = Math.min(inc, Math.floor(tokens));
      tokens -= allowed;
      ticks.push({ sec: s, incoming: inc, allowed, rejected: inc - allowed, fillLevel: Number(tokens.toFixed(1)) });
    }
    return finalizeResult(algo, 'Token Bucket', ticks, cfg);
  }

  if (algo === 'leaky-bucket') {
    let queue = 0;
    for (let s = 0; s < len; s++) {
      const inc = Math.max(0, Math.round(cfg.trafficBySec[s] ?? 0));
      const freeSpace = Math.max(0, cap - queue);
      const acceptedIntoQueue = Math.min(inc, freeSpace);
      const rejected = inc - acceptedIntoQueue;
      queue += acceptedIntoQueue;
      const drained = Math.min(queue, refill);
      queue -= drained;
      ticks.push({ sec: s, incoming: inc, allowed: Math.round(drained), rejected, fillLevel: Number(queue.toFixed(1)) });
    }
    return finalizeResult(algo, 'Leaky Bucket', ticks, cfg);
  }

  if (algo === 'fixed-window') {
    const winCounts = new Map<number, number>();
    for (let s = 0; s < len; s++) {
      const wIdx = Math.floor(s / winSec);
      const used = winCounts.get(wIdx) ?? 0;
      const inc = Math.max(0, Math.round(cfg.trafficBySec[s] ?? 0));
      const allowed = Math.min(inc, Math.max(0, cap - used));
      winCounts.set(wIdx, used + allowed);
      ticks.push({ sec: s, incoming: inc, allowed, rejected: inc - allowed, fillLevel: used + allowed });
    }
    return finalizeResult(algo, 'Fixed Window', ticks, cfg);
  }

  // Sliding Window Counter
  const winCounts = new Map<number, number>();
  for (let s = 0; s < len; s++) {
    const wIdx = Math.floor(s / winSec);
    const prevCount = winCounts.get(wIdx - 1) ?? 0;
    const curCount = winCounts.get(wIdx) ?? 0;
    const elapsedInWin = s % winSec;
    const prevWeight = (winSec - elapsedInWin) / winSec;
    const estimatedUsed = Math.floor(prevCount * prevWeight + curCount);
    const inc = Math.max(0, Math.round(cfg.trafficBySec[s] ?? 0));
    const allowed = Math.min(inc, Math.max(0, cap - estimatedUsed));
    winCounts.set(wIdx, curCount + allowed);
    ticks.push({ sec: s, incoming: inc, allowed, rejected: inc - allowed, fillLevel: estimatedUsed + allowed });
  }
  return finalizeResult(algo, 'Sliding Window Counter', ticks, cfg);
}

export function compareAllAlgorithms(cfg: SimulationConfig): ComparisonReport {
  const algos: LimiterAlgo[] = ['token-bucket', 'leaky-bucket', 'fixed-window', 'sliding-window-counter'];
  const results = algos.map((a) => simulateSingle(a, cfg));
  const fw = results.find((r) => r.algorithm === 'fixed-window')!;
  const sw = results.find((r) => r.algorithm === 'sliding-window-counter')!;
  const recommendedAlgo: LimiterAlgo =
    fw.boundarySpikeRatio > 1.25 ? 'sliding-window-counter' : 'token-bucket';

  const insightSummary =
    fw.boundarySpikeRatio > 1.25
      ? `Fixed Window suffered a ${fw.boundarySpikeRatio}x boundary burst spike near a window reset edge; Sliding Window Counter smooths edge spikes (${sw.boundarySpikeRatio}x) cleanly.`
      : `Steady or burst-absorbed traffic profile: Token Bucket grants burst headroom (${cfg.capacity} max) while clamping sustained load to ${cfg.refillPerSec}/s.`;

  return { config: cfg, results, recommendedAlgo, insightSummary };
}
