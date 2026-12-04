# OpenGrant Mesh

OpenGrant Mesh is a browser workbench for developers choosing which grants to pursue. It checks a curated grant catalog against applicant constraints, compares programs side by side, and shows which judging criteria offer the most room for improvement.

## Run locally

Use Node.js 22.12 or later in the 22.x series, or Node.js 24 LTS.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. The Workbench opens with a China eligibility audit. Try **Compare Solana vs Zcash**, adjust the scores in **Simulate OAW Rubric**, or select **Query Peer NANDA** to inspect and decide on a discovery request. The Grant Explorer exposes jurisdiction, team, and KYC rules. The Manifest Inspector shows the OAW Profile 0.3 artifacts and the current tab's firewall log.

## How execution works

The orchestrator routes each query to the eligibility auditor, rubric strategist, or peer federation broker. Each handoff appears in the trace. Local runs produce the same decisions and results for the same input and consent choice. Trace IDs and timing reflect the current run.

The Explorer's $10,000 KYC preference favors a later verification trigger. An explicit cap in a Workbench query, such as “Audit China-eligible grants under $50k KYC threshold,” flags programs whose listed trigger exceeds that cap. Program terms come from the bundled catalog. The Explorer links to each program so applicants can check current terms.

Peer discovery uses bundled sample responses. The consent gate starts closed. **Allow Once** applies to the current request, and **Session Allowlist** applies to the chosen origin until it is revoked or the app reloads. Peer runs stay local, including when BYOK is active.

Optional BYOK sends the query and bounded tool context to the selected OpenAI-compatible provider for narrative synthesis. The provider request has a 220-token completion limit and a 12-second deadline. The key is held in the tab's session storage and can be wiped from the router drawer. The deterministic result is available if the provider request fails.

## Test and deploy

```sh
npx tsc --noEmit
npm test
npm run build
```

Publish `dist/` as a static site. The app and its manifest links use relative paths, so the same build works at a site root or a GitHub Pages project path. Open the deployed directory URL with a trailing slash. The build includes `agent-manifest.json`, `.well-known/agent-manifest.json`, `grant_mesh.network.json`, `links.json`, and `.nojekyll`.

[Apache License 2.0](LICENSE)
