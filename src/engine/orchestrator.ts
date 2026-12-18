import { CURATED_GRANTS } from '../data/grants';
import { FALLBACK_LINKS } from '../data/manifests';
import { CONSENT_MODES } from '../types/mesh';
import type {
  AgentNodeId,
  ApplicantProfile,
  ByokConfig,
  CountryCode,
  ExecutionTraceStep,
  GrantProgram,
  PeerConsentRequest,
  PeerConsentDecision,
  PeerDirectoryEntry,
  PeerDiscoveryRecord,
  TeamType,
  WorkbenchResult,
} from '../types/mesh';
import { getEndpointHostLabel, isByokActive, runAgentLoopWithByok, synthesizeWithByok } from './byok';
import { auditAllGrants, compareGrantPrograms, formatUsd } from './eligibility';
import { simulateGrantRubric } from './rubric';

export interface DemoQueryPreset {
  id: string;
  label: string;
  query: string;
  targetAgents: AgentNodeId[];
}

export const DEMO_QUERIES: DemoQueryPreset[] = [
  {
    id: 'china-kyc-audit',
    label: 'China Eligibility Audit',
    query: 'Audit China-eligible open grants under $50k KYC threshold',
    targetAgents: ['front_man', 'eligibility_auditor'],
  },
  {
    id: 'compare-solana-zcash',
    label: 'Compare Solana vs Zcash',
    query: 'Compare Solana Rolling Grant vs Zcash Community Grants',
    targetAgents: ['front_man', 'eligibility_auditor'],
  },
  {
    id: 'rubric-oaw',
    label: 'Simulate OAW Rubric',
    query: 'Simulate judging rubric score for an Open Agentic Web app',
    targetAgents: ['front_man', 'rubric_strategist'],
  },
  {
    id: 'peer-nanda',
    label: 'Query Peer NANDA',
    query: 'Query peer NANDA directory with consent gate',
    targetAgents: ['front_man', 'peer_federation_broker', 'eligibility_auditor'],
  },
];

const SIMULATED_PEER_DIRECTORY: Record<string, PeerDiscoveryRecord[]> = {
  'https://directory.nanda.mit.edu': [
    {
      agent_id: 'nanda://agents/open-grants-eu-verifier',
      name: 'EU Public-Goods Grant Verifier',
      origin: 'https://grants.nlnet.nl',
      oaw_profile: '0.3',
      verified: true,
      capabilities: ['grant.eligibility.audit', 'license.osi.verify'],
      indexed_programs: 14,
    },
    {
      agent_id: 'nanda://agents/otari-oaw-conformance-bot',
      name: 'Otari Profile 0.3 Conformance Auditor',
      origin: 'https://hub.otari.mozilla.org',
      oaw_profile: '0.3',
      verified: true,
      capabilities: ['manifest.validate', 'policy.fail_closed.audit'],
      indexed_programs: 9,
    },
    {
      agent_id: 'nanda://agents/zk-grants-federation',
      name: 'ZK Ecosystem Grants Indexer',
      origin: 'https://zkgrants.mesh.org',
      oaw_profile: '0.3',
      verified: true,
      capabilities: ['grant.rubric.simulate', 'grant.kyc.threshold_check'],
      indexed_programs: 11,
    },
  ],
  'https://hub.otari.mozilla.org': [
    {
      agent_id: 'otari://oaw/opengrant-mesh-peer',
      name: 'Mozilla Otari Reference Verifier',
      origin: 'https://hub.otari.mozilla.org',
      oaw_profile: '0.3',
      verified: true,
      capabilities: ['manifest.validate', 'byok.isolation.verify'],
      indexed_programs: 6,
    },
  ],
  'https://grants.nlnet.nl': [
    {
      agent_id: 'nlnet://calls/ngi-zero-commons',
      name: 'NLnet NGI0 Commons Fund Feed',
      origin: 'https://grants.nlnet.nl',
      oaw_profile: '0.3',
      verified: true,
      capabilities: ['read:open_calls', 'grant.eligibility.audit'],
      indexed_programs: 8,
    },
  ],
};

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function nowTime(): string {
  return new Date().toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function parseCountryFromQuery(q: string): CountryCode {
  const lower = q.toLowerCase();
  if (/\bchina\b|\bcn\b|beijing|shanghai|shenzhen/.test(lower)) return 'CN';
  if (/\bus\b|\busa\b|united states|american/.test(lower)) return 'US';
  if (/\beu\b|europe|germany|france|netherlands/.test(lower)) return 'EU';
  if (/singapore|\bsg\b/.test(lower)) return 'SG';
  if (/\bindia\b/.test(lower) || /\bIN\b/.test(q)) return 'IN';
  if (/brazil|\bbr\b/.test(lower)) return 'BR';
  if (/\buk\b|united kingdom|london/.test(lower)) return 'GB';
  if (/russia|\bru\b/.test(lower)) return 'RU';
  return 'CN';
}

function parseTeamFromQuery(q: string): TeamType {
  const lower = q.toLowerCase();
  if (/student|university|campus|academic/.test(lower)) return 'student';
  if (/enterprise|corp|company/.test(lower)) return 'enterprise';
  if (/startup|team|studio/.test(lower)) return 'startup';
  return 'solo';
}

function parseKycThresholdFromQuery(q: string): number | undefined {
  const amountPattern = String.raw`(?:\$\s*)?(\d+(?:,\d{3})*(?:\.\d+)?)\s*(k\b)?`;
  const capPattern = String.raw`(?:\bunder\b|\bup to\b|\bat most\b|\bmax(?:imum)?\b|<=)`;
  const capBeforeKyc = new RegExp(String.raw`${capPattern}\s*${amountPattern}\s+KYC\b`, 'i');
  const capAfterKyc = new RegExp(String.raw`\bKYC\s+(?:trigger|threshold)\s*${capPattern}\s*${amountPattern}`, 'i');
  const match = q.match(capBeforeKyc) ?? q.match(capAfterKyc);
  if (!match) return undefined;
  const threshold = Number(match[1].replaceAll(',', ''));
  const amount = match[2] ? threshold * 1000 : threshold;
  return Number.isFinite(amount) ? amount : undefined;
}

function findMatchingGrants(q: string): GrantProgram[] {
  const lower = q.toLowerCase();
  const tokens: Array<[string, string]> = [
    ['open-agentic-web-challenge', 'agentic|oaw|devpost|otari|cognizant'],
    ['zcash-community-grants', 'zcash|zcg'],
    ['solana-foundation-rolling-grants', 'solana'],
    ['nlnet-codesupply', 'nlnet|codesupply'],
    ['starknet-seed-grants', 'starknet|cairo'],
    ['midnight-privacy-wavehack', 'midnight|wavehack'],
    ['qorechain-developer-fest', 'qorechain|fest'],
    ['encode-flux', 'encode|flux'],
  ];

  const found: GrantProgram[] = [];
  for (const [id, pattern] of tokens) {
    if (new RegExp(pattern, 'i').test(lower)) {
      const grant = CURATED_GRANTS.find((g) => g.id === id);
      if (grant) found.push(grant);
    }
  }
  return found;
}

function selectPeerForQuery(q: string, peers: PeerDirectoryEntry[]): PeerDirectoryEntry | undefined {
  const lower = q.toLowerCase();
  if (/otari|mozilla/.test(lower)) {
    return peers.find((p) => p.peer_id === 'mozilla-otari-hub') ?? peers[0];
  }
  if (/nlnet|europe/.test(lower)) {
    return peers.find((p) => p.peer_id === 'nlnet-open-grants-feed') ?? peers[0];
  }
  return peers.find((p) => p.peer_id === 'mit-nanda-directory') ?? peers[0];
}

export interface OrchestratorCallbacks {
  onStepUpdate: (steps: ExecutionTraceStep[], activeAgent: AgentNodeId | null, activeEdge?: [AgentNodeId, AgentNodeId] | null) => void;
  requestPeerConsent: (req: PeerConsentRequest) => Promise<PeerConsentDecision>;
  requestActionConfirmation?: (actionName: string, args: Record<string, unknown>) => Promise<boolean>;
}

export async function runAgentWorkflow(params: {
  query: string;
  byokConfig: ByokConfig;
  peers?: PeerDirectoryEntry[];
  forcedGrantIdForRubric?: string;
  callbacks: OrchestratorCallbacks;
}): Promise<WorkbenchResult> {
  const { query, byokConfig, callbacks, forcedGrantIdForRubric } = params;
  const peers = params.peers ?? FALLBACK_LINKS.peers;
  const runStart = performance.now();
  const steps: ExecutionTraceStep[] = [];
  const lower = query.toLowerCase();

  const pushOrUpdate = (
    step: ExecutionTraceStep,
    activeAgent: AgentNodeId | null,
    activeEdge?: [AgentNodeId, AgentNodeId] | null
  ) => {
    const idx = steps.findIndex((s) => s.id === step.id);
    if (idx >= 0) {
      steps[idx] = step;
    } else {
      steps.push(step);
    }
    callbacks.onStepUpdate([...steps], activeAgent, activeEdge ?? null);
  };

  // Detect intent
  let intent: WorkbenchResult['intent'] = 'eligibility_audit';
  if (forcedGrantIdForRubric || /rubric|score|simulate|judging|weak spot/.test(lower)) {
    intent = 'rubric_simulation';
  } else if (/peer|nanda|federat|consent|directory|origin/.test(lower)) {
    intent = 'peer_federation';
  } else if (/compare|vs\.?|versus/.test(lower)) {
    intent = 'grant_comparison';
  }

  // When BYOK is active (non-peer-federation), execute the OpenAI-compatible tool-calling loop first
  if (intent !== 'peer_federation' && isByokActive(byokConfig)) {
    let lastAuditData: WorkbenchResult['auditData'];
    let lastComparison: ReturnType<typeof compareGrantPrograms> | undefined;
    let lastRubric: ReturnType<typeof simulateGrantRubric> | undefined;

    const loopRes = await runAgentLoopWithByok(byokConfig, query, async (toolName, rawArgs) => {
      let parsed: Record<string, unknown> = {};
      try {
        const candidate = JSON.parse(rawArgs) as unknown;
        if (candidate && typeof candidate === 'object') {
          parsed = candidate as Record<string, unknown>;
        }
      } catch {
        parsed = {};
      }

      const stepId = `step-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      if (toolName === 'website_audit_eligibility') {
        const country = (typeof parsed.country === 'string' ? parsed.country.toUpperCase() : 'GLOBAL') as CountryCode;
        const teamType = (typeof parsed.team_type === 'string' ? parsed.team_type : 'solo') as TeamType;
        const maxKyc = typeof parsed.max_kyc_threshold_usd === 'number' ? parsed.max_kyc_threshold_usd : undefined;
        const profile: ApplicantProfile = {
          country,
          teamType,
          kycPreference: maxKyc !== undefined ? 'standard_ok' : 'threshold_10k',
          maxKycThresholdUsd: maxKyc,
        };
        const evaluations = auditAllGrants(CURATED_GRANTS, profile);
        lastAuditData = { profile, evaluations };
        const eligible = evaluations.filter((e) => e.status === 'eligible').map((e) => e.grant.name);
        pushOrUpdate(
          {
            id: stepId,
            agent: 'eligibility_auditor',
            tool: 'website_audit_eligibility',
            summary: `Audited ${CURATED_GRANTS.length} grants via tool call (${eligible.length} eligible)`,
            status: 'completed',
            latencyMs: 5,
            edgeFrom: 'front_man',
            timestamp: nowTime(),
            output: { country, teamType, eligible },
          },
          'eligibility_auditor',
          ['front_man', 'eligibility_auditor']
        );
        return {
          status: 'succeeded',
          ok: true,
          eligible_count: eligible.length,
          eligible_grants: eligible,
        };
      }

      if (toolName === 'website_compare_programs') {
        const matched = findMatchingGrants(`${String(parsed.program_a ?? '')} ${String(parsed.program_b ?? '')}`);
        const gA = matched[0] ?? CURATED_GRANTS[0];
        const gB = matched.find((g) => g.id !== gA.id) ?? CURATED_GRANTS[1];
        lastComparison = compareGrantPrograms(gA, gB);
        pushOrUpdate(
          {
            id: stepId,
            agent: 'eligibility_auditor',
            tool: 'website_compare_programs',
            summary: `Compared ${gA.name} vs ${gB.name}`,
            status: 'completed',
            latencyMs: 4,
            edgeFrom: 'front_man',
            timestamp: nowTime(),
            output: { summary: lastComparison.summaryRecommendation },
          },
          'eligibility_auditor',
          ['front_man', 'eligibility_auditor']
        );
        return {
          status: 'succeeded',
          ok: true,
          summary: lastComparison.summaryRecommendation,
          metrics: lastComparison.metrics,
        };
      }

      if (toolName === 'website_simulate_rubric') {
        const matched = findMatchingGrants(String(parsed.grant_name ?? query));
        const target = matched[0] ?? CURATED_GRANTS[0];
        lastRubric = simulateGrantRubric(target);
        pushOrUpdate(
          {
            id: stepId,
            agent: 'rubric_strategist',
            tool: 'website_simulate_rubric',
            summary: `Simulated rubric for ${target.name}: ${lastRubric.totalWeightedScore}/100`,
            status: 'completed',
            latencyMs: 4,
            edgeFrom: 'front_man',
            timestamp: nowTime(),
            output: { total: lastRubric.totalWeightedScore, band: lastRubric.projectedBand },
          },
          'rubric_strategist',
          ['front_man', 'rubric_strategist']
        );
        return {
          status: 'succeeded',
          ok: true,
          grant: target.name,
          total_score: lastRubric.totalWeightedScore,
          band: lastRubric.projectedBand,
        };
      }

      if (toolName === 'website_export_grant_shortlist') {
        const approved = callbacks.requestActionConfirmation
          ? await callbacks.requestActionConfirmation(toolName, parsed)
          : typeof window !== 'undefined' && typeof window.confirm === 'function'
            ? window.confirm(`Confirm irreversible action ${toolName} with arguments ${JSON.stringify(parsed)}?`)
            : false;

        pushOrUpdate(
          {
            id: stepId,
            agent: 'front_man',
            tool: 'website_export_grant_shortlist',
            summary: approved
              ? 'User confirmed irreversible shortlist export.'
              : 'User declined irreversible shortlist export.',
            status: approved ? 'completed' : 'blocked',
            latencyMs: 3,
            timestamp: nowTime(),
            output: { approved, args: parsed },
          },
          'front_man',
          null
        );

        if (!approved) {
          return {
            status: 'cancelled',
            ok: false,
            reason: 'Visitor declined irreversible shortlist export.',
          };
        }
        return {
          status: 'succeeded',
          ok: true,
          exported: parsed.grant_ids ?? [],
        };
      }

      return { status: 'error', ok: false, reason: `Unknown tool: ${toolName}` };
    });

    if (loopRes.usedByok && loopRes.text) {
      return {
        id: `run-${Date.now()}`,
        query,
        intent,
        runtimeMode: 'byok_augmented',
        byokProviderLabel: getEndpointHostLabel(byokConfig.baseUrl),
        headline: 'Agentic Network Response',
        narrative: loopRes.text,
        totalLatencyMs: Math.round(performance.now() - runStart),
        steps: [...steps],
        auditData: lastAuditData,
        comparisonData: lastComparison,
        rubricData: lastRubric,
      };
    }
  }

  // Step 1: front_man intent parsing
  const t0 = performance.now();
  const parseStepId = `step-${Date.now()}-parse`;
  pushOrUpdate(
    {
      id: parseStepId,
      agent: 'front_man',
      tool: 'parse_query_intent',
      summary: 'Classifying builder query and planning deterministic agent route',
      status: 'running',
      latencyMs: 0,
      timestamp: nowTime(),
    },
    'front_man',
    null
  );

  await delay(180);

  const plannedTarget: AgentNodeId =
    intent === 'rubric_simulation'
      ? 'rubric_strategist'
      : intent === 'peer_federation'
        ? 'peer_federation_broker'
        : 'eligibility_auditor';

  pushOrUpdate(
    {
      id: parseStepId,
      agent: 'front_man',
      tool: 'parse_query_intent',
      summary: `Routed intent "${intent}" to ${plannedTarget}`,
      status: 'completed',
      latencyMs: Math.max(2, Math.round(performance.now() - t0)),
      timestamp: nowTime(),
      output: {
        detected_intent: intent,
        entry_node: 'front_man',
        target_node: plannedTarget,
        byok_active: isByokActive(byokConfig),
      },
    },
    'front_man',
    ['front_man', plannedTarget]
  );

  // Branch A: Eligibility Audit
  if (intent === 'eligibility_audit') {
    const country = parseCountryFromQuery(query);
    const teamType = parseTeamFromQuery(query);
    const maxKycThresholdUsd = parseKycThresholdFromQuery(query);
    const profile: ApplicantProfile = {
      country,
      teamType,
      kycPreference: maxKycThresholdUsd !== undefined ? 'standard_ok' : 'threshold_10k',
      maxKycThresholdUsd,
    };

    const t1 = performance.now();
    const auditStepId = `step-${Date.now()}-audit`;
    pushOrUpdate(
      {
        id: auditStepId,
        agent: 'eligibility_auditor',
        tool: 'audit_eligibility_matrix',
        summary: `Auditing 8 curated programs for ${country} · ${teamType}${maxKycThresholdUsd !== undefined ? ` · KYC trigger cap ${formatUsd(maxKycThresholdUsd)}` : ''}`,
        status: 'running',
        latencyMs: 0,
        edgeFrom: 'front_man',
        timestamp: nowTime(),
      },
      'eligibility_auditor',
      ['front_man', 'eligibility_auditor']
    );

    await delay(260);
    const evaluations = auditAllGrants(CURATED_GRANTS, profile);
    const eligibleCount = evaluations.filter((e) => e.status === 'eligible').length;
    const conditionalCount = evaluations.filter((e) => e.status === 'conditional').length;
    const disqualifiedCount = evaluations.filter((e) => e.status === 'disqualified').length;

    pushOrUpdate(
      {
        id: auditStepId,
        agent: 'eligibility_auditor',
        tool: 'audit_eligibility_matrix',
        summary: `Evaluated 8 programs: ${eligibleCount} eligible, ${conditionalCount} conditional, ${disqualifiedCount} disqualified`,
        status: 'completed',
        latencyMs: Math.max(3, Math.round(performance.now() - t1)),
        edgeFrom: 'front_man',
        timestamp: nowTime(),
        output: {
          profile,
          counts: { eligible: eligibleCount, conditional: conditionalCount, disqualified: disqualifiedCount },
          eligible_programs: evaluations
            .filter((e) => e.status === 'eligible')
            .map((e) => ({
              id: e.grant.id,
              prize_usd: e.grant.prize_usd,
              kyc_threshold_usd: e.grant.kyc_threshold_usd,
            })),
        },
      },
      'front_man',
      null
    );

    const t2 = performance.now();
    const synthStepId = `step-${Date.now()}-synth`;
    pushOrUpdate(
      {
        id: synthStepId,
        agent: 'front_man',
        tool: 'synthesize_audit_report',
        summary: isByokActive(byokConfig)
          ? `Synthesizing report via BYOK (${getEndpointHostLabel(byokConfig.baseUrl)})`
          : 'Composing deterministic audit brief',
        status: 'running',
        latencyMs: 0,
        timestamp: nowTime(),
      },
      'front_man',
      null
    );

    const eligibleNames = evaluations
      .filter((e) => e.status === 'eligible')
      .map((e) => e.grant.name);
    const eligibleList = eligibleNames.length ? ` (${eligibleNames.join(', ')})` : '';
    const thresholdLabel = maxKycThresholdUsd !== undefined ? ` with a ${formatUsd(maxKycThresholdUsd)} KYC trigger cap` : '';
    const deterministicNarrative = `Found ${eligibleCount} directly eligible grant programs${eligibleList} for ${country} ${teamType} builders${thresholdLabel}. ${disqualifiedCount} program${disqualifiedCount === 1 ? '' : 's'} failed a jurisdiction or team requirement.`;

    const synth = await synthesizeWithByok(byokConfig, query, deterministicNarrative, {
      profile,
      eligible: eligibleNames,
      disqualified: evaluations
        .filter((e) => e.status === 'disqualified')
        .map((e) => ({ name: e.grant.name, reasons: e.reasons })),
    });

    pushOrUpdate(
      {
        id: synthStepId,
        agent: 'front_man',
        tool: 'synthesize_audit_report',
        summary: synth.usedByok
          ? `Completed BYOK synthesis via ${getEndpointHostLabel(byokConfig.baseUrl)}`
          : 'Completed deterministic local synthesis',
        status: 'completed',
        latencyMs: Math.max(2, Math.round(performance.now() - t2)),
        timestamp: nowTime(),
        output: {
          runtime: synth.usedByok ? 'byok_augmented' : 'deterministic_local',
          eligible_count: eligibleCount,
        },
      },
      null,
      null
    );

    return {
      id: `run-${Date.now()}`,
      query,
      intent,
      runtimeMode: synth.usedByok ? 'byok_augmented' : 'deterministic_local',
      byokProviderLabel: synth.usedByok ? getEndpointHostLabel(byokConfig.baseUrl) : undefined,
      byokNotice: synth.notice,
      headline: `${country} Grant Eligibility Audit (${eligibleCount} Eligible · ${disqualifiedCount} Excluded)`,
      narrative: synth.text,
      totalLatencyMs: Math.round(performance.now() - runStart),
      steps: [...steps],
      auditData: { profile, evaluations },
    };
  }

  // Branch B: Grant Comparison
  if (intent === 'grant_comparison') {
    const matched = findMatchingGrants(query);
    const grantA =
      matched[0] ??
      CURATED_GRANTS.find((g) => g.id === 'solana-foundation-rolling-grants')!;
    const grantB =
      matched.find((g) => g.id !== grantA.id) ??
      CURATED_GRANTS.find((g) => g.id === (
        grantA.id === 'zcash-community-grants'
          ? 'solana-foundation-rolling-grants'
          : 'zcash-community-grants'
      ))!;

    const t1 = performance.now();
    const cmpStepId = `step-${Date.now()}-compare`;
    pushOrUpdate(
      {
        id: cmpStepId,
        agent: 'eligibility_auditor',
        tool: 'compare_grant_programs',
        summary: `Diffing ${grantA.name} vs ${grantB.name}`,
        status: 'running',
        latencyMs: 0,
        edgeFrom: 'front_man',
        timestamp: nowTime(),
      },
      'eligibility_auditor',
      ['front_man', 'eligibility_auditor']
    );

    await delay(250);
    const comparison = compareGrantPrograms(grantA, grantB);

    pushOrUpdate(
      {
        id: cmpStepId,
        agent: 'eligibility_auditor',
        tool: 'compare_grant_programs',
        summary: `Compared 6 structural criteria across ${grantA.name} and ${grantB.name}`,
        status: 'completed',
        latencyMs: Math.max(3, Math.round(performance.now() - t1)),
        edgeFrom: 'front_man',
        timestamp: nowTime(),
        output: {
          grantA: grantA.id,
          grantB: grantB.id,
          metrics: comparison.metrics,
        },
      },
      'front_man',
      null
    );

    const t2 = performance.now();
    const synthStepId = `step-${Date.now()}-synth`;
    const synth = await synthesizeWithByok(
      byokConfig,
      query,
      comparison.summaryRecommendation,
      comparison.metrics
    );

    pushOrUpdate(
      {
        id: synthStepId,
        agent: 'front_man',
        tool: 'synthesize_audit_report',
        summary: synth.usedByok
          ? `Synthesized head-to-head brief via ${getEndpointHostLabel(byokConfig.baseUrl)}`
          : 'Produced deterministic head-to-head comparison matrix',
        status: 'completed',
        latencyMs: Math.max(2, Math.round(performance.now() - t2)),
        timestamp: nowTime(),
        output: { recommendation: synth.text },
      },
      null,
      null
    );

    return {
      id: `run-${Date.now()}`,
      query,
      intent,
      runtimeMode: synth.usedByok ? 'byok_augmented' : 'deterministic_local',
      byokProviderLabel: synth.usedByok ? getEndpointHostLabel(byokConfig.baseUrl) : undefined,
      byokNotice: synth.notice,
      headline: `${grantA.name} vs ${grantB.name}`,
      narrative: synth.text,
      totalLatencyMs: Math.round(performance.now() - runStart),
      steps: [...steps],
      comparisonData: comparison,
    };
  }

  // Branch C: Rubric Simulation
  if (intent === 'rubric_simulation') {
    const matched = findMatchingGrants(query);
    const targetGrant =
      (forcedGrantIdForRubric
        ? CURATED_GRANTS.find((g) => g.id === forcedGrantIdForRubric)
        : undefined) ??
      matched[0] ??
      CURATED_GRANTS[0];

    const t1 = performance.now();
    const simStepId = `step-${Date.now()}-rubric`;
    pushOrUpdate(
      {
        id: simStepId,
        agent: 'rubric_strategist',
        tool: 'simulate_rubric_scores',
        summary: `Running weighted judging model for ${targetGrant.name}`,
        status: 'running',
        latencyMs: 0,
        edgeFrom: 'front_man',
        timestamp: nowTime(),
      },
      'rubric_strategist',
      ['front_man', 'rubric_strategist']
    );

    await delay(260);
    const rubricData = simulateGrantRubric(targetGrant);

    pushOrUpdate(
      {
        id: simStepId,
        agent: 'rubric_strategist',
        tool: 'simulate_rubric_scores',
        summary: `Baseline weighted score: ${rubricData.totalWeightedScore}/100 · Highest-leverage weak spot: ${rubricData.topWeakSpot.criterion}`,
        status: 'completed',
        latencyMs: Math.max(3, Math.round(performance.now() - t1)),
        edgeFrom: 'front_man',
        timestamp: nowTime(),
        output: {
          grant: targetGrant.id,
          total_weighted_score: rubricData.totalWeightedScore,
          projected_band: rubricData.projectedBand,
          top_weak_spot: rubricData.topWeakSpot.criterion,
          dimensions: rubricData.dimensions.map((d) => ({
            criterion: d.criterion,
            weight: d.weight,
            score: d.score,
            contribution: d.weightedContribution,
          })),
        },
      },
      'front_man',
      null
    );

    const t2 = performance.now();
    const synthStepId = `step-${Date.now()}-synth`;
    const deterministicNarrative = `Simulated ${targetGrant.name} baseline at ${rubricData.totalWeightedScore}/100 (${rubricData.projectedBand}). Strengthening "${rubricData.topWeakSpot.criterion}" (${rubricData.topWeakSpot.weight}% weight, currently ${rubricData.topWeakSpot.score}/100) delivers the largest weighted score gain.`;
    const synth = await synthesizeWithByok(byokConfig, query, deterministicNarrative, rubricData);

    pushOrUpdate(
      {
        id: synthStepId,
        agent: 'front_man',
        tool: 'synthesize_audit_report',
        summary: synth.usedByok
          ? `Generated rubric coaching via ${getEndpointHostLabel(byokConfig.baseUrl)}`
          : 'Published interactive weighted rubric simulation',
        status: 'completed',
        latencyMs: Math.max(2, Math.round(performance.now() - t2)),
        timestamp: nowTime(),
        output: { band: rubricData.projectedBand, total: rubricData.totalWeightedScore },
      },
      null,
      null
    );

    return {
      id: `run-${Date.now()}`,
      query,
      intent,
      runtimeMode: synth.usedByok ? 'byok_augmented' : 'deterministic_local',
      byokProviderLabel: synth.usedByok ? getEndpointHostLabel(byokConfig.baseUrl) : undefined,
      byokNotice: synth.notice,
      headline: `Rubric Simulation: ${targetGrant.name}`,
      narrative: synth.text,
      totalLatencyMs: Math.round(performance.now() - runStart),
      steps: [...steps],
      rubricData,
    };
  }

  // Branch D: Federated Peer Discovery (with Fail-Closed Consent Firewall)
  const peer = selectPeerForQuery(query, peers);
  if (!peer) throw new Error('No peer origins are configured.');
  const t1 = performance.now();
  const gateStepId = `step-${Date.now()}-consent`;

  const consentPayload = {
    oaw_profile: '0.3',
    query_capabilities: ['grant.eligibility.audit', 'grant.rubric.simulate'],
    include_byok_credentials: false,
    applicant_pii_attached: false,
  };

  pushOrUpdate(
    {
      id: gateStepId,
      agent: 'peer_federation_broker',
      tool: 'check_origin_policy',
      summary: `Paused at fail-closed consent gate for ${peer.origin}`,
      status: 'waiting_consent',
      latencyMs: 0,
      edgeFrom: 'front_man',
      timestamp: nowTime(),
    },
    'peer_federation_broker',
    ['front_man', 'peer_federation_broker']
  );

  const consentRequest: PeerConsentRequest = {
    id: `consent-${Date.now()}`,
    requestingAgent: 'peer_federation_broker',
    peerName: peer.name,
    origin: peer.origin,
    endpoint: peer.endpoint,
    scopes: peer.scopes,
    payloadPreview: consentPayload,
    timestamp: nowTime(),
  };
  let decision: PeerConsentDecision = 'deny';
  let denialReason = 'the consent handler failed';
  try {
    const response = await callbacks.requestPeerConsent(consentRequest);
    if (response === 'auto-allowed-session' || CONSENT_MODES.includes(response)) {
      decision = response;
      denialReason = 'the consent gate returned Deny';
    } else {
      denialReason = 'the consent gate returned an unrecognized decision';
    }
  } catch {
    // The firewall stays closed if consent cannot be obtained.
  }

  if (decision === 'deny') {
    pushOrUpdate(
      {
        id: gateStepId,
        agent: 'peer_federation_broker',
        tool: 'check_origin_policy',
        summary: `Blocked peer discovery for ${peer.origin} because ${denialReason}`,
        status: 'blocked',
        latencyMs: Math.max(1, Math.round(performance.now() - t1)),
        edgeFrom: 'front_man',
        timestamp: nowTime(),
        output: {
          policy: 'fail-closed',
          decision: 'deny',
          origin: peer.origin,
          network_packets_sent: 0,
        },
      },
      null,
      null
    );

    return {
      id: `run-${Date.now()}`,
      query,
      intent,
      runtimeMode: 'deterministic_local',
      headline: `Peer Query Blocked by Fail-Closed Policy`,
      narrative: `The firewall blocked discovery for ${peer.name} (${peer.origin}) because ${denialReason}. Zero cross-origin payload data left the browser tab.`,
      totalLatencyMs: Math.round(performance.now() - runStart),
      steps: [...steps],
      peerData: {
        origin: peer.origin,
        peerName: peer.name,
        consentDecision: 'deny',
        records: [],
      },
    };
  }

  pushOrUpdate(
    {
      id: gateStepId,
      agent: 'peer_federation_broker',
      tool: 'check_origin_policy',
      summary:
        decision === 'auto-allowed-session'
          ? `Origin ${peer.origin} matched Session Allowlist`
          : `User granted "${decision === 'session-allowlist' ? 'Session Allowlist' : 'Allow Once'}" for ${peer.origin}`,
      status: 'completed',
      latencyMs: Math.max(2, Math.round(performance.now() - t1)),
      edgeFrom: 'front_man',
      timestamp: nowTime(),
      output: {
        policy: 'fail-closed',
        decision,
        origin: peer.origin,
        scopes: peer.scopes,
      },
    },
    'peer_federation_broker',
    ['front_man', 'peer_federation_broker']
  );

  // Execute peer discovery query (deterministic browser-native response matching peer manifest)
  const t2 = performance.now();
  const peerQueryId = `step-${Date.now()}-peerquery`;
  pushOrUpdate(
    {
      id: peerQueryId,
      agent: 'peer_federation_broker',
      tool: 'query_peer_directory',
      summary: `Looking up local fixture records for ${peer.name}`,
      status: 'running',
      latencyMs: 0,
      timestamp: nowTime(),
    },
    'peer_federation_broker',
    ['peer_federation_broker', 'eligibility_auditor']
  );

  await delay(280);
  const discoveredRecords =
    Object.hasOwn(SIMULATED_PEER_DIRECTORY, peer.origin) ? SIMULATED_PEER_DIRECTORY[peer.origin] : [];

  pushOrUpdate(
    {
      id: peerQueryId,
      agent: 'peer_federation_broker',
      tool: 'query_peer_directory',
      summary: `Loaded ${discoveredRecords.length} simulated Profile 0.3 descriptors for ${peer.name}`,
      status: 'completed',
      latencyMs: Math.max(4, Math.round(performance.now() - t2)),
      timestamp: nowTime(),
      output: {
        peer_origin: peer.origin,
        endpoint: peer.endpoint,
        records_returned: discoveredRecords.length,
        records: discoveredRecords,
      },
    },
    'eligibility_auditor',
    ['peer_federation_broker', 'eligibility_auditor']
  );

  // Cross-check discovered peer capabilities via eligibility_auditor
  const t3 = performance.now();
  const verifyId = `step-${Date.now()}-verify`;
  pushOrUpdate(
    {
      id: verifyId,
      agent: 'eligibility_auditor',
      tool: 'verify_peer_attestations',
      summary: 'Verifying Profile 0.3 conformance & capability alignment of discovered peers',
      status: 'running',
      latencyMs: 0,
      edgeFrom: 'peer_federation_broker',
      timestamp: nowTime(),
    },
    'eligibility_auditor',
    ['peer_federation_broker', 'eligibility_auditor']
  );

  await delay(180);
  const totalIndexedPrograms = discoveredRecords.reduce((acc, r) => acc + r.indexed_programs, 0);

  pushOrUpdate(
    {
      id: verifyId,
      agent: 'eligibility_auditor',
      tool: 'verify_peer_attestations',
      summary: `Verified ${discoveredRecords.length} peers covering ${totalIndexedPrograms} federated grant listings`,
      status: 'completed',
      latencyMs: Math.max(2, Math.round(performance.now() - t3)),
      edgeFrom: 'peer_federation_broker',
      timestamp: nowTime(),
      output: {
        all_profile_0_3: discoveredRecords.length > 0 && discoveredRecords.every((r) => r.oaw_profile === '0.3'),
        total_indexed_programs: totalIndexedPrograms,
      },
    },
    null,
    null
  );

  const deterministicNarrative = `Consent approved (${decision === 'auto-allowed-session' ? 'Session Allowlist' : decision === 'session-allowlist' ? 'Added to Session Allowlist' : 'Allow Once'}) for ${peer.origin}. The local directory returned ${discoveredRecords.length} peer records covering ${totalIndexedPrograms} indexed grant listings.`;

  return {
    id: `run-${Date.now()}`,
    query,
    intent,
    runtimeMode: 'deterministic_local',
    headline: `Federated Peer Discovery: ${peer.name}`,
    narrative: deterministicNarrative,
    totalLatencyMs: Math.round(performance.now() - runStart),
    steps: [...steps],
    peerData: {
      origin: peer.origin,
      peerName: peer.name,
      consentDecision: decision,
      records: discoveredRecords,
    },
  };
}
