(function(){const e=document.createElement("link").relList;if(e&&e.supports&&e.supports("modulepreload"))return;for(const a of document.querySelectorAll('link[rel="modulepreload"]'))u(a);new MutationObserver(a=>{for(const n of a)if(n.type==="childList")for(const c of n.addedNodes)c.tagName==="LINK"&&c.rel==="modulepreload"&&u(c)}).observe(document,{childList:!0,subtree:!0});function t(a){const n={};return a.integrity&&(n.integrity=a.integrity),a.referrerPolicy&&(n.referrerPolicy=a.referrerPolicy),a.crossOrigin==="use-credentials"?n.credentials="include":a.crossOrigin==="anonymous"?n.credentials="omit":n.credentials="same-origin",n}function u(a){if(a.ep)return;a.ep=!0;const n=t(a);fetch(a.href,n)}})();function x(o,e){return o==="token-bucket"?`-- Atomic Redis Token Bucket (Capacity=${e.capacity}, Refill=${e.refillPerSec}/s)
local key = KEYS[1]
local now = tonumber(ARGV[1])
local cap, rate = ${e.capacity}, ${e.refillPerSec}
local data = redis.call('HMGET', key, 'tokens', 'ts')
local tokens = tonumber(data[1]) or cap
local ts = tonumber(data[2]) or now
tokens = math.min(cap, tokens + math.max(0, now - ts) * rate)
if tokens < 1 then
  redis.call('HMSET', key, 'tokens', tokens, 'ts', now)
  return 0 -- HTTP 429
end
redis.call('HMSET', key, 'tokens', tokens - 1, 'ts', now)
redis.call('EXPIRE', key, ${Math.max(10,e.windowSec*2)})
return 1 -- ALLOWED`:o==="leaky-bucket"?`-- Atomic Redis Leaky Bucket Queue (MaxQueue=${e.capacity}, Drain=${e.refillPerSec}/s)
local key = KEYS[1]
local now = tonumber(ARGV[1])
local data = redis.call('HMGET', key, 'water', 'ts')
local water = math.max(0, (tonumber(data[1]) or 0) - math.max(0, now - (tonumber(data[2]) or now)) * ${e.refillPerSec})
if water + 1 > ${e.capacity} then return 0 end
redis.call('HMSET', key, 'water', water + 1, 'ts', now)
return 1`:o==="fixed-window"?`-- Redis Fixed Window Counter (Limit=${e.capacity}/${e.windowSec}s)
local win = KEYS[1] .. ':' .. math.floor(tonumber(ARGV[1]) / ${e.windowSec})
local count = redis.call('INCR', win)
if count == 1 then redis.call('EXPIRE', win, ${e.windowSec}) end
return count <= ${e.capacity} and 1 or 0`:`-- Atomic Redis Sliding Window Counter (Limit=${e.capacity}/${e.windowSec}s)
local now = tonumber(ARGV[1])
local win = ${e.windowSec}
local cur = math.floor(now / win)
local prevCount = tonumber(redis.call('GET', KEYS[1] .. ':' .. (cur - 1)) or '0')
local curCount = tonumber(redis.call('GET', KEYS[1] .. ':' .. cur) or '0')
local weight = 1 - ((now % win) / win)
if (prevCount * weight + curCount + 1) > ${e.capacity} then return 0 end
local nextCur = redis.call('INCR', KEYS[1] .. ':' .. cur)
if nextCur == 1 then redis.call('EXPIRE', KEYS[1] .. ':' .. cur, win * 2) end
return 1`}function g(o,e,t,u){const a=t.reduce((i,l)=>i+l.incoming,0),n=t.reduce((i,l)=>i+l.allowed,0),c=t.reduce((i,l)=>i+l.rejected,0),d=t.reduce((i,l)=>Math.max(i,l.allowed),0);let r=0;for(let i=0;i<t.length;i++){const l=t[i].allowed+(i>0?t[i-1].allowed:0);l>r&&(r=l)}return{algorithm:o,label:e,totalIncoming:a,totalAllowed:n,totalRejected:c,rejectRatePct:a>0?Number((c/a*100).toFixed(1)):0,peakAllowedRps:d,boundarySpikeRatio:Number((r/Math.max(1,u.capacity)).toFixed(2)),ticks:t,luaScript:x(o,u)}}function E(o,e){const t=Math.max(1,e.capacity),u=Math.max(.1,e.refillPerSec),a=Math.max(1,e.windowSec),n=Math.max(1,Math.min(e.durationSec,e.trafficBySec.length||e.durationSec)),c=[];if(o==="token-bucket"){let r=t;for(let i=0;i<n;i++){i>0&&(r=Math.min(t,r+u));const l=Math.max(0,Math.round(e.trafficBySec[i]??0)),p=Math.min(l,Math.floor(r));r-=p,c.push({sec:i,incoming:l,allowed:p,rejected:l-p,fillLevel:Number(r.toFixed(1))})}return g(o,"Token Bucket",c,e)}if(o==="leaky-bucket"){let r=0;for(let i=0;i<n;i++){const l=Math.max(0,Math.round(e.trafficBySec[i]??0)),p=Math.max(0,t-r),m=Math.min(l,p),f=l-m;r+=m;const y=Math.min(r,u);r-=y,c.push({sec:i,incoming:l,allowed:Math.round(y),rejected:f,fillLevel:Number(r.toFixed(1))})}return g(o,"Leaky Bucket",c,e)}if(o==="fixed-window"){const r=new Map;for(let i=0;i<n;i++){const l=Math.floor(i/a),p=r.get(l)??0,m=Math.max(0,Math.round(e.trafficBySec[i]??0)),f=Math.min(m,Math.max(0,t-p));r.set(l,p+f),c.push({sec:i,incoming:m,allowed:f,rejected:m-f,fillLevel:p+f})}return g(o,"Fixed Window",c,e)}const d=new Map;for(let r=0;r<n;r++){const i=Math.floor(r/a),l=d.get(i-1)??0,p=d.get(i)??0,m=r%a,f=(a-m)/a,y=Math.floor(l*f+p),b=Math.max(0,Math.round(e.trafficBySec[r]??0)),S=Math.min(b,Math.max(0,t-y));d.set(i,p+S),c.push({sec:r,incoming:b,allowed:S,rejected:b-S,fillLevel:y+S})}return g(o,"Sliding Window Counter",c,e)}function v(o){const t=["token-bucket","leaky-bucket","fixed-window","sliding-window-counter"].map(d=>E(d,o)),u=t.find(d=>d.algorithm==="fixed-window"),a=t.find(d=>d.algorithm==="sliding-window-counter"),n=u.boundarySpikeRatio>1.25?"sliding-window-counter":"token-bucket",c=u.boundarySpikeRatio>1.25?`Fixed Window suffered a ${u.boundarySpikeRatio}x boundary burst spike near a window reset edge; Sliding Window Counter smooths edge spikes (${a.boundarySpikeRatio}x) cleanly.`:`Steady or burst-absorbed traffic profile: Token Bucket grants burst headroom (${o.capacity} max) while clamping sustained load to ${o.refillPerSec}/s.`;return{config:o,results:t,recommendedAlgo:n,insightSummary:c}}const h=[{id:"boundary-spike",label:"Window-Edge Double Burst",badge:"EXPOSES FIXED WINDOW BUG",config:{capacity:20,refillPerSec:4,windowSec:5,durationSec:15,trafficBySec:[0,0,1,1,18,18,1,1,2,16,17,2,1,1,2]}},{id:"webhook-storm",label:"Webhook Retry Storm",badge:"BURST PROTECTION",config:{capacity:15,refillPerSec:5,windowSec:4,durationSec:16,trafficBySec:[3,4,28,32,24,10,4,3,2,3,22,18,4,3,2,2]}},{id:"steady-saas",label:"Healthy SaaS Baseline",badge:"LOW REJECTION",config:{capacity:20,refillPerSec:8,windowSec:5,durationSec:12,trafficBySec:[5,6,7,6,8,7,5,6,7,6,8,5]}}],s={presetId:h[0].id,config:{...h[0].config,trafficBySec:[...h[0].config.trafficBySec]},luaAlgo:"sliding-window-counter"};function $(o){const e=Math.max(10,...o.ticks.map(n=>n.incoming)),t=Math.max(420,o.ticks.length*26+20),u=110,a=o.ticks.map((n,c)=>{const d=10+c*26,r=Math.round(n.allowed/e*86),i=Math.round(n.rejected/e*86),l=94-r,p=l-i;return`
        <rect x="${d}" y="${l}" width="18" height="${r}" fill="#10b981" rx="2"/>
        ${i>0?`<rect x="${d}" y="${p}" width="18" height="${i}" fill="#f43f5e" rx="2"/>`:""}
        <text x="${d+9}" y="106" fill="#64748b" font-size="9" font-family="monospace" text-anchor="middle">${n.sec}s</text>
      `}).join("");return`<div class="chart-wrap"><svg width="${t}" height="${u}" viewBox="0 0 ${t} ${u}">${a}</svg></div>`}function w(){const o=v(s.config),e=o.results.find(t=>t.algorithm===s.luaAlgo)??o.results[0];document.getElementById("app").innerHTML=`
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
        ${h.map(t=>`<button class="pill ${s.presetId===t.id?"active":""}" data-preset="${t.id}">${t.label}</button>`).join("")}
      </div>

      <section class="controls">
        <div class="ctrl">
          <label>BUCKET / WINDOW CAPACITY: <strong>${s.config.capacity}</strong></label>
          <input id="capSlider" type="range" min="5" max="40" value="${s.config.capacity}" />
        </div>
        <div class="ctrl">
          <label>REFILL / LEAK RATE: <strong>${s.config.refillPerSec}/s</strong></label>
          <input id="refillSlider" type="range" min="1" max="15" value="${s.config.refillPerSec}" />
        </div>
        <div class="ctrl">
          <label>WINDOW LENGTH: <strong>${s.config.windowSec}s</strong></label>
          <input id="winSlider" type="range" min="2" max="10" value="${s.config.windowSec}" />
        </div>
        <div class="ctrl">
          <label>TRAFFIC MULTIPLIER: <strong>${Math.round((s.config.trafficBySec[0]||2)*50)}%</strong></label>
          <button id="spikeBtn" class="btn primary" style="width:100%;">Inject 30 RPS Burst @ Midpoint</button>
        </div>
      </section>

      <div class="banner">
        <strong>Diagnostic Insight:</strong> ${o.insightSummary}
      </div>

      <section class="cards">
        ${o.results.map(t=>`
          <article class="algo-card ${t.algorithm===o.recommendedAlgo?"rec":""}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <strong>${t.label}</strong>
              <div style="display:flex;gap:6px;">
                ${t.algorithm===o.recommendedAlgo?'<span class="badge green">RECOMMENDED</span>':""}
                ${t.boundarySpikeRatio>1.25?`<span class="badge red">EDGE SPIKE ${t.boundarySpikeRatio}x</span>`:""}
                <button class="btn" data-lua="${t.algorithm}" style="padding:3px 8px;font-size:11px;">View Lua</button>
              </div>
            </div>
            <div class="metrics">
              <div><span style="color:var(--muted);font-size:10px;">ALLOWED</span><br/><strong style="color:var(--green);">${t.totalAllowed}/${t.totalIncoming}</strong></div>
              <div><span style="color:var(--muted);font-size:10px;">429 DROPS</span><br/><strong style="color:var(--red);">${t.totalRejected} (${t.rejectRatePct}%)</strong></div>
              <div><span style="color:var(--muted);font-size:10px;">PEAK RPS</span><br/><strong>${t.peakAllowedRps}</strong></div>
              <div><span style="color:var(--muted);font-size:10px;">2S SPIKE</span><br/><strong>${t.boundarySpikeRatio}x cap</strong></div>
            </div>
            ${$(t)}
          </article>
        `).join("")}
      </section>

      <section class="lua-box">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <strong>Atomic Redis Lua Script — ${e.label}</strong>
          <button id="copyLuaBtn" class="btn primary">Copy Redis Lua</button>
        </div>
        <pre class="lua">${e.luaScript}</pre>
      </section>
    </div>
  `,k()}function k(){var o,e,t,u,a;(o=document.getElementById("capSlider"))==null||o.addEventListener("input",n=>{s.config.capacity=Number(n.target.value),w()}),(e=document.getElementById("refillSlider"))==null||e.addEventListener("input",n=>{s.config.refillPerSec=Number(n.target.value),w()}),(t=document.getElementById("winSlider"))==null||t.addEventListener("input",n=>{s.config.windowSec=Number(n.target.value),w()}),(u=document.getElementById("spikeBtn"))==null||u.addEventListener("click",()=>{const n=Math.floor(s.config.trafficBySec.length/2);s.config.trafficBySec[n]=30,s.config.trafficBySec[Math.max(0,n-1)]=25,w()}),document.querySelectorAll("[data-preset]").forEach(n=>{n.addEventListener("click",()=>{const c=h.find(d=>d.id===n.getAttribute("data-preset"));c&&(s.presetId=c.id,s.config={...c.config,trafficBySec:[...c.config.trafficBySec]},w())})}),document.querySelectorAll("[data-lua]").forEach(n=>{n.addEventListener("click",()=>{s.luaAlgo=n.getAttribute("data-lua"),w()})}),(a=document.getElementById("copyLuaBtn"))==null||a.addEventListener("click",async()=>{const n=v(s.config),c=n.results.find(d=>d.algorithm===s.luaAlgo)??n.results[0];try{await navigator.clipboard.writeText(c.luaScript)}catch{}})}w();
