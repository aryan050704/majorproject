## Prompt Optimizer Frontend

React + Vite frontend for the Prompt Optimizer backend.

### Prerequisites
- Node.js 18+
- Backend running on http://localhost:3000

### Setup
```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173

### Configuration
- The frontend calls the backend at `http://localhost:3000` by default.
- Override via `.env` in `frontend/`:
```
VITE_API_BASE=http://localhost:3000
```

### Features
- Optimize page: submit prompt, view candidates, chosen result, and metrics.
  - Copy/download original and optimized prompts.
  - View structured JSON and XML outputs; copy/download structured data.
  - See provenance: sources used and rule trace; per-candidate latency and rules.
- Dashboard: live metrics every 5s, avg latency, error rate, cumulative and average tokens saved percentage.
  - Backend health status from /healthz.


