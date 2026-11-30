import type {
  GrantProgram,
  RubricDimensionScore,
  RubricSimulationResult,
} from '../types/mesh';

const CRITERION_ADVICE: Record<string, string> = {
  'Profile 0.3 Conformance':
    'Serve static /agent-manifest.json, /grant_mesh.network.json, and /links.json with zero executable script strings inside the declarative graph.',
  'Multi-Agent Utility & UX':
    'Make every agent handoff observable in real time with deterministic offline execution and concrete structured output cards.',
  'Security & Consent Policy':
    'Enforce a fail-closed peer-origin consent gate (Deny / Allow Once / Session Allowlist) and isolate BYOK credentials strictly in sessionStorage.',
  'Technical Execution':
    'Eliminate broken endpoints, add TypeScript strict typing across tool payloads, and expose measured ms trace latency per tool invocation.',
  'Ecosystem Privacy Impact':
    'Quantify how shielded transactions or client-side zero-knowledge proofs reduce metadata leakage for end users.',
  'Technical Feasibility':
    'Provide reproducible benchmark numbers, architecture diagrams, and an explicit security threat model.',
  'Team Track Record':
    'Link prior merged open-source PRs, audit reports, or deployed contracts directly in the milestone dossier.',
  'Milestone & Budget Rigor':
    'Split deliverables into 2–4 verifiable engineering checkpoints with explicit acceptance criteria and hourly breakdowns.',
  'Open-Source Public Good Value':
    'Publish reusable MIT/Apache-2.0 crates or TypeScript packages with zero proprietary lock-in.',
  'Architecture & Performance':
    'Document latency budgets, memory bounds, and stress-test throughput under concurrent load.',
};

export function getDefaultScoresForGrant(grant: GrantProgram): Record<string, number> {
  const keys = Object.keys(grant.rubric_weights);
  // Realistic starting baseline highlighting one clear improvement opportunity
  const defaults = [88, 84, 72, 81];
  const map: Record<string, number> = {};
  keys.forEach((key, idx) => {
    map[key] = defaults[idx % defaults.length];
  });
  return map;
}

export function simulateGrantRubric(
  grant: GrantProgram,
  customScores?: Record<string, number>
): RubricSimulationResult {
  const baseScores = customScores ?? getDefaultScoresForGrant(grant);

  const dimensions: RubricDimensionScore[] = Object.entries(grant.rubric_weights).map(
    ([criterion, weight]) => {
      const requestedScore = baseScores[criterion];
      const rawScore = Number.isFinite(requestedScore)
        ? Math.max(0, Math.min(100, Math.round(requestedScore)))
        : 78;
      const weightedContribution = Number(((rawScore * weight) / 100).toFixed(1));
      const status: RubricDimensionScore['status'] =
        rawScore >= 85 ? 'strong' : rawScore >= 75 ? 'moderate' : 'weak_spot';

      const advice =
        CRITERION_ADVICE[criterion] ??
        `Raise "${criterion}" (${weight}% weight) by adding verifiable artifacts, automated checks, and explicit documentation tied to judging criteria.`;

      return {
        criterion,
        weight,
        score: rawScore,
        weightedContribution,
        status,
        advice,
      };
    }
  );

  const totalWeightedScore = Number(
    dimensions.reduce((acc, d) => acc + d.weightedContribution, 0).toFixed(1)
  );

  // Rank weak spot by weighted upside potential: (100 - score) * weight
  const rankedByUpside = [...dimensions].sort(
    (a, b) => (100 - b.score) * b.weight - (100 - a.score) * a.weight
  );
  const topWeakSpot = rankedByUpside[0];

  const projectedBand: RubricSimulationResult['projectedBand'] =
    totalWeightedScore >= 86
      ? 'Shortlist Contender'
      : totalWeightedScore >= 76
        ? 'Competitive Finalist'
        : 'Needs Strengthening';

  const actionablePlan = rankedByUpside.slice(0, 3).map((dim, index) => {
    const potentialGain = Number((((Math.min(100, dim.score + 15) - dim.score) * dim.weight) / 100).toFixed(1));
    return `${index + 1}. ${dim.criterion} (${dim.weight}% wt · +${potentialGain} pts upside): ${dim.advice}`;
  });

  return {
    grantId: grant.id,
    grantName: grant.name,
    totalWeightedScore,
    projectedBand,
    dimensions,
    topWeakSpot,
    actionablePlan,
  };
}
