# RateLab

**Distributed Rate-Limiter Burst Simulator & Atomic Redis Lua Generator** — built for **Silicon Valley Buildathon**.

## Features
- Compares **Token Bucket**, **Leaky Bucket**, **Fixed Window**, and **Sliding Window Counter** side-by-side on live traffic burst profiles.
- Surfaces Fixed Window edge-boundary double-burst vulnerabilities (`boundarySpikeRatio`).
- Exports atomic **Redis Lua** production enforcement scripts synced to your exact capacity/refill/window parameters.

## Quick Start & Verification
```bash
npm install
npm test        # 6 Vitest checks
npm run build   # tsc --noEmit + Vite production build
```

- **Live App:** https://nitnx.github.io/ratelab/
- **Repository:** https://github.com/nitnx/ratelab
