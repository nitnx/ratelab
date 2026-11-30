import './style.css';
import { compareAllAlgorithms, type AlgoResult, type LimiterAlgo, type SimulationConfig } from './engine/simulator';
import { TRAFFIC_PRESETS } from './engine/presets';

const state: {
  presetId: string;
  config: SimulationConfig;
  luaAlgo: LimiterAlgo;
} = {
  presetId: TRAFFIC_PRESETS[0].id,
  config: { ...TRAFFIC_PRESETS[0].config, trafficBySec: [...TRAFFIC_PRESETS[0].config.trafficBySec] },
  luaAlgo: 'sliding-window-counter'
};

function renderBarsSvg(res: AlgoResult): string {
  const maxIn = Math.max(10, ...res.ticks.map((t) => t.incoming));
  const w = Math.max(420, res.ticks.length * 26 + 20);
  const h = 110;
  const bars = res.ticks
    .map((t, i) => {
      const x = 10 + i * 26;
      const allowH = Math.round((t.allowed / maxIn) * 86);
      const rejH = Math.round((t.rejected / maxIn) * 86);
      const allowY = 94 - allowH;
      const rejY = allowY - rejH;
      return `
        <rect x="${x}" y="${allowY}" width="18" height="${allowH}" fill="#10b981" rx="2"/>
        ${rejH > 0 ? `<rect x="${x}" y="${rejY}" width="18" height="${rejH}" fill="#f43f5e" rx="2"/>` : ''}
        <text x="${x + 9}" y="106" fill="#64748b" font-size="9" font-family="monospace" text-anchor="middle">${t.sec}s</text>
      `;
    })
    .join('');
  return `<div class="chart-wrap"><svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${bars}</svg></div>`;
}

function render() {
  const report = compareAllAlgorithms(state.config);
  const activeLua = report.results.find((r) => r.algorithm === state.luaAlgo) ?? report.results[0];

  document.getElementById('app')!.innerHTML = `
    <div class="wrap">
      <header class="header">
        <div class="brand">
          <div class="logo">RL</div>
          <div>
            <h1>RateLab</h1>
            <p>Distributed Rate-Limiter Burst Simulator &amp; Atomic Redis Lua Generator</p>
          </div>
        </div>
        <div style="font-family:var(--mono);font-size:12px;color:var(--muted);">
          <span style="color:#10b981;">■ ALLOWED (200)</span> &nbsp; <span style="color:#f43f5e;">■ DROPPED (429)</span>
        </div>
      </header>

      <div class="presets">
        <span style="font-family:var(--mono);font-size:11px;font-weight:700;color:var(--muted);">TRAFFIC PROFILES:</span>
        ${TRAFFIC_PRESETS.map(
          (p) => `<button class="pill ${state.presetId === p.id ? 'active' : ''}" data-preset="${p.id}">${p.label}</button>`
        ).join('')}
      </div>

      <section class="controls">
        <div class="ctrl">
          <label>BUCKET / WINDOW CAPACITY: <strong>${state.config.capacity}</strong></label>
          <input id="capSlider" type="range" min="5" max="40" value="${state.config.capacity}" />
        </div>
        <div class="ctrl">
          <label>REFILL / LEAK RATE: <strong>${state.config.refillPerSec}/s</strong></label>
          <input id="refillSlider" type="range" min="1" max="15" value="${state.config.refillPerSec}" />
        </div>
        <div class="ctrl">
          <label>WINDOW LENGTH: <strong>${state.config.windowSec}s</strong></label>
          <input id="winSlider" type="range" min="2" max="10" value="${state.config.windowSec}" />
        </div>
        <div class="ctrl">
          <label>TRAFFIC MULTIPLIER: <strong>${Math.round((state.config.trafficBySec[0] || 2) * 50)}%</strong></label>
          <button id="spikeBtn" class="btn primary" style="width:100%;">Inject 30 RPS Burst @ Midpoint</button>
        </div>
      </section>

      <div class="banner">
        <strong>Diagnostic Insight:</strong> ${report.insightSummary}
      </div>

      <section class="cards">
        ${report.results
          .map(
            (r) => `
          <article class="algo-card ${r.algorithm === report.recommendedAlgo ? 'rec' : ''}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <strong>${r.label}</strong>
              <div style="display:flex;gap:6px;">
                ${r.algorithm === report.recommendedAlgo ? '<span class="badge green">RECOMMENDED</span>' : ''}
                ${r.boundarySpikeRatio > 1.25 ? `<span class="badge red">EDGE SPIKE ${r.boundarySpikeRatio}x</span>` : ''}
                <button class="btn" data-lua="${r.algorithm}" style="padding:3px 8px;font-size:11px;">View Lua</button>
              </div>
            </div>
            <div class="metrics">
              <div><span style="color:var(--muted);font-size:10px;">ALLOWED</span><br/><strong style="color:var(--green);">${r.totalAllowed}/${r.totalIncoming}</strong></div>
              <div><span style="color:var(--muted);font-size:10px;">429 DROPS</span><br/><strong style="color:var(--red);">${r.totalRejected} (${r.rejectRatePct}%)</strong></div>
              <div><span style="color:var(--muted);font-size:10px;">PEAK RPS</span><br/><strong>${r.peakAllowedRps}</strong></div>
              <div><span style="color:var(--muted);font-size:10px;">2S SPIKE</span><br/><strong>${r.boundarySpikeRatio}x cap</strong></div>
            </div>
            ${renderBarsSvg(r)}
          </article>
        `
          )
          .join('')}
      </section>

      <section class="lua-box">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <strong>Atomic Redis Lua Script — ${activeLua.label}</strong>
          <button id="copyLuaBtn" class="btn primary">Copy Redis Lua</button>
        </div>
        <pre class="lua">${activeLua.luaScript}</pre>
      </section>
    </div>
  `;

  bind();
}

function bind() {
  document.getElementById('capSlider')?.addEventListener('input', (e) => {
    state.config.capacity = Number((e.target as HTMLInputElement).value);
    render();
  });
  document.getElementById('refillSlider')?.addEventListener('input', (e) => {
    state.config.refillPerSec = Number((e.target as HTMLInputElement).value);
    render();
  });
  document.getElementById('winSlider')?.addEventListener('input', (e) => {
    state.config.windowSec = Number((e.target as HTMLInputElement).value);
    render();
  });
  document.getElementById('spikeBtn')?.addEventListener('click', () => {
    const mid = Math.floor(state.config.trafficBySec.length / 2);
    state.config.trafficBySec[mid] = 30;
    state.config.trafficBySec[Math.max(0, mid - 1)] = 25;
    render();
  });
  document.querySelectorAll('[data-preset]').forEach((b) => {
    b.addEventListener('click', () => {
      const p = TRAFFIC_PRESETS.find((x) => x.id === b.getAttribute('data-preset'));
      if (p) {
        state.presetId = p.id;
        state.config = { ...p.config, trafficBySec: [...p.config.trafficBySec] };
        render();
      }
    });
  });
  document.querySelectorAll('[data-lua]').forEach((b) => {
    b.addEventListener('click', () => {
      state.luaAlgo = b.getAttribute('data-lua') as LimiterAlgo;
      render();
    });
  });
  document.getElementById('copyLuaBtn')?.addEventListener('click', async () => {
    const report = compareAllAlgorithms(state.config);
    const active = report.results.find((r) => r.algorithm === state.luaAlgo) ?? report.results[0];
    try { await navigator.clipboard.writeText(active.luaScript); } catch {}
  });
}

render();
