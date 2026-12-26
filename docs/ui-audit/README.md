# UI slop audit screenshots

Before/after captures use identical fixture data (`team=ANA`, `model=moneypuck`) at 1440×900 and 390×844.

| Page | Before | After |
| --- | --- | --- |
| Overview (1440) | [before/overview-1440.png](before/overview-1440.png) | [after/overview-1440.png](after/overview-1440.png) |
| Overview (390) | [before/overview-390.png](before/overview-390.png) | [after/overview-390.png](after/overview-390.png) |
| Shot Lab (1440) | [before/shot-lab-1440.png](before/shot-lab-1440.png) | [after/shot-lab-1440.png](after/shot-lab-1440.png) |
| Shot Lab (390) | [before/shot-lab-390.png](before/shot-lab-390.png) | [after/shot-lab-390.png](after/shot-lab-390.png) |
| Model Hub (1440) | [before/model-hub-1440.png](before/model-hub-1440.png) | [after/model-hub-1440.png](after/model-hub-1440.png) |
| Model Hub (390) | [before/model-hub-390.png](before/model-hub-390.png) | [after/model-hub-390.png](after/model-hub-390.png) |
| Players (1440) | [before/players-1440.png](before/players-1440.png) | [after/players-1440.png](after/players-1440.png) |
| Players (390) | [before/players-390.png](before/players-390.png) | [after/players-390.png](after/players-390.png) |
| Standings (1440) | [before/standings-1440.png](before/standings-1440.png) | [after/standings-1440.png](after/standings-1440.png) |
| Standings (390) | [before/standings-390.png](before/standings-390.png) | [after/standings-390.png](after/standings-390.png) |

Verification: `pnpm test` (unit/component), `pnpm typecheck`, `pnpm build`, and `pnpm test:browser` (Playwright at 390, 768, 1024, 1280, and 1440 px) all pass.
