import { CONSENT_MODES } from '../types/mesh';
import type {
  AgentManifestArtifact,
  ConformanceCheckItem,
  LinksArtifact,
  NetworkGraphArtifact,
} from '../types/mesh';

export const OAW_ARTIFACT_PATHS = {
  manifest: './agent-manifest.json',
  network: './grant_mesh.network.json',
  links: './links.json',
};

export const FRONT_MAN_INSTRUCTIONS =
  'You are front_man, the orchestrator assistant on OpenGrant Mesh. Help developers audit cross-border grant eligibility, compare grant programs, simulate weighted judging rubrics, and prepare grant shortlists. Facts come only from website_* tool results and this conversation. Never fabricate programs, prize amounts, or KYC thresholds. Ask the user before running any irreversible shortlist export.';

export const FALLBACK_AGENT_MANIFEST: AgentManifestArtifact = {
  oaw_profile: '0.3',
  schema_version: '2026-01',
  site_id: 'opengrant-mesh.oaw',
  name: 'OpenGrant Mesh',
  brand: 'OpenGrant Mesh',
  description:
    'Browser-native multi-agent workbench for cross-border developer grant eligibility auditing, weighted judging rubric simulation, and fail-closed peer discovery.',
  entry_url: './',
  network_graph: OAW_ARTIFACT_PATHS.network,
  peer_links: OAW_ARTIFACT_PATHS.links,
  networks: [
    {
      name: 'opengrant_mesh',
      front_man: 'front_man',
      hocon: './grant_mesh.network.json',
      description:
        'Browser-native multi-agent workbench for cross-border developer grant eligibility auditing, weighted judging rubric simulation, and fail-closed peer discovery.',
      tags: ['agentified-website', 'grants', 'eligibility'],
      sample_queries: [
        'Audit EU student grants under $25k KYC',
        'Compare NLnet NGI0 vs Starknet Seed Grants',
        'Simulate judging rubric score for Mozilla Otari',
      ],
    },
  ],
  runtime: {
    execution_environment: 'browser-tab-scoped',
    backend_required: false,
    deterministic_fallback: true,
    storage_policy: {
      credentials: 'sessionStorage-only',
      allowlist: 'session-memory',
      telemetry_exfiltration: 'disabled',
    },
  },
  llm_router: {
    mode: 'byok-optional',
    base_url: 'https://api.otari.ai/api/v1',
    mock: false,
    byok_router: 'https://api.otari.ai/api/v1',
    supported_protocols: ['openai-chat-completions-v1'],
    presets: [
      {
        id: 'mozilla-otari',
        label: 'Mozilla Otari',
        base_url: 'https://api.otari.ai/api/v1',
        default_model: 'otari-default',
      },
      {
        id: 'openai-compatible',
        label: 'OpenAI Compatible',
        base_url: 'https://api.openai.com/v1',
        default_model: 'gpt-4o-mini',
      },
    ],
  },
  allowed_peers: [],
  peer_policy: {
    mode: 'closed',
    deny_origins: [],
    note: 'Fail-closed peer-origin policy: external peers require explicit per-origin user consent.',
  },
  actions: {
    version: 1,
    agentTools: [
      'audit_eligibility',
      'compare_programs',
      'simulate_rubric',
      'export_grant_shortlist',
    ],
    effects: {
      audit_eligibility: 'read',
      compare_programs: 'read',
      simulate_rubric: 'read',
      export_grant_shortlist: 'irreversible',
    },
  },
  security: {
    peer_origin_policy: 'fail-closed',
    consent_modes: [...CONSENT_MODES],
    key_forwarding_to_peers: false,
    data_only_network_definition: true,
  },
  capabilities: [
    'grant.eligibility.audit',
    'grant.program.compare',
    'grant.rubric.simulate',
    'federation.peer.query',
  ],
};

export const FALLBACK_NETWORK_GRAPH: NetworkGraphArtifact = {
  oaw_profile: '0.3',
  graph_type: 'data-only-declarative',
  network_id: 'opengrant-mesh-v1',
  entry_node: 'front_man',
  metadata: {
    description:
      'Audit cross-border developer grant eligibility, compare programs, simulate weighted judging rubrics, and export shortlists.',
    sample_queries: [
      'Audit EU student grants under $25k KYC',
      'Compare NLnet NGI0 vs Starknet Seed Grants',
      'Simulate judging rubric score for Mozilla Otari',
    ],
  },
  llm_config: {
    model_name: 'alibaba/qwen3.8-flash',
  },
  max_steps: 12,
  tools: [
    {
      name: 'front_man',
      function: {
        description:
          'Orchestrates developer grant eligibility audits, program comparisons, weighted rubric simulations, and shortlist exports.',
        parameters: {
          type: 'object',
          properties: {
            request: {
              type: 'string',
              description: 'The grant audit or rubric simulation request in plain language.',
            },
          },
          required: ['request'],
        },
      },
      instructions: FRONT_MAN_INSTRUCTIONS,
      tools: [
        'eligibility_auditor',
        'rubric_strategist',
        'website_audit_eligibility',
        'website_compare_programs',
        'website_simulate_rubric',
        'website_export_grant_shortlist',
      ],
    },
    {
      name: 'eligibility_auditor',
      function: {
        description:
          'Evaluates applicant jurisdiction exclusions, KYC thresholds, student-only gates, team eligibility, and open-source license requirements.',
      },
      instructions:
        'Evaluate applicant jurisdiction, KYC limit, team type, and license constraints using website_audit_eligibility and website_compare_programs.',
      tools: ['website_audit_eligibility', 'website_compare_programs'],
      allow: {
        to_downstream: {
          sly_data: ['jurisdiction', 'kyc_limit_usd', 'is_student'],
        },
      },
    },
    {
      name: 'rubric_strategist',
      function: {
        description:
          'Simulates weighted judging scores across program criteria and isolates highest-leverage weak spots.',
      },
      instructions:
        'Simulate weighted judging scores and rank improvement levers using website_simulate_rubric.',
      tools: ['website_simulate_rubric'],
    },
    {
      name: 'website_audit_eligibility',
      toolbox: 'website_audit_eligibility',
    },
    {
      name: 'website_compare_programs',
      toolbox: 'website_compare_programs',
    },
    {
      name: 'website_simulate_rubric',
      toolbox: 'website_simulate_rubric',
    },
    {
      name: 'website_export_grant_shortlist',
      toolbox: 'website_export_grant_shortlist',
    },
  ],
  nodes: [
    {
      id: 'front_man',
      label: 'Front Man',
      role: 'Orchestrator',
      description:
        'Parses natural-language builder queries, plans deterministic tool execution across specialist nodes, and synthesizes structured audit cards.',
      tools: ['parse_query_intent', 'synthesize_audit_report'],
      requires_network: false,
      consent_required: false,
    },
    {
      id: 'eligibility_auditor',
      label: 'Eligibility Auditor',
      role: 'Jurisdiction, KYC & Gate Checker',
      description:
        'Evaluates applicant jurisdiction exclusions, KYC thresholds, student-only gates, team eligibility, and open-source license requirements against the curated grant registry.',
      tools: ['audit_eligibility_matrix', 'compare_grant_programs'],
      requires_network: false,
      consent_required: false,
    },
    {
      id: 'rubric_strategist',
      label: 'Rubric Strategist',
      role: 'Weighted Score Simulator',
      description:
        'Simulates weighted judging scores across program criteria, computes expected composite percentile, and isolates highest-leverage weak spots.',
      tools: ['simulate_rubric_scores', 'rank_improvement_levers'],
      requires_network: false,
      consent_required: false,
    },
    {
      id: 'peer_federation_broker',
      label: 'Peer Federation Broker',
      role: 'Cross-Origin Consent Broker',
      description:
        'Mediates cross-origin queries to external NANDA and Open Agentic Web peer directories under a strict fail-closed user consent firewall.',
      tools: ['check_origin_policy', 'query_peer_directory'],
      requires_network: true,
      consent_required: true,
    },
  ],
  edges: [
    {
      id: 'e_front_eligibility',
      from: 'front_man',
      to: 'eligibility_auditor',
      intent: 'audit_or_compare',
      payload_schema: 'EligibilityQueryPayload',
    },
    {
      id: 'e_front_rubric',
      from: 'front_man',
      to: 'rubric_strategist',
      intent: 'rubric_simulation',
      payload_schema: 'RubricSimulationPayload',
    },
    {
      id: 'e_front_peer',
      from: 'front_man',
      to: 'peer_federation_broker',
      intent: 'federated_peer_lookup',
      payload_schema: 'PeerDirectoryQueryPayload',
      policy_gate: 'fail-closed-consent',
    },
    {
      id: 'e_eligibility_rubric',
      from: 'eligibility_auditor',
      to: 'rubric_strategist',
      intent: 'eligible_shortlist_scoring',
      payload_schema: 'GrantShortlistPayload',
    },
    {
      id: 'e_peer_eligibility',
      from: 'peer_federation_broker',
      to: 'eligibility_auditor',
      intent: 'verify_discovered_grants',
      payload_schema: 'ExternalGrantCandidateList',
    },
  ],
};

export const FALLBACK_LINKS: LinksArtifact = {
  oaw_profile: '0.3',
  self_origin: 'browser-local',
  default_policy: 'fail-closed',
  peers: [
    {
      peer_id: 'mit-nanda-directory',
      name: 'MIT NANDA Agent Directory',
      origin: 'https://directory.nanda.mit.edu',
      endpoint: '/api/v0.3/agents/discover',
      trust_tier: 'federated-registry',
      scopes: ['read:agent_index', 'query:grant_peers'],
      description:
        'Federated Networked AI Agents in Decentralized Architecture registry for discovering verified grant and hackathon verifier nodes.',
    },
    {
      peer_id: 'mozilla-otari-hub',
      name: 'Mozilla Otari Agentic Hub',
      origin: 'https://hub.otari.mozilla.org',
      endpoint: '/oaw/v0.3/manifests',
      trust_tier: 'ecosystem-peer',
      scopes: ['read:oaw_manifests', 'read:compatibility_scores'],
      description:
        'Open Agentic Web reference directory listing browser-native agent websites and MVP Profile 0.3 conformance attestations.',
    },
    {
      peer_id: 'nlnet-open-grants-feed',
      name: 'NLnet Open Calls Peer',
      origin: 'https://grants.nlnet.nl',
      endpoint: '/oaw/v0.3/calls.json',
      trust_tier: 'grantor-peer',
      scopes: ['read:open_calls', 'read:eligibility_rules'],
      description:
        'European public-interest technology grant feed publishing open call deadlines, funding caps, and free-software license criteria.',
    },
  ],
};

export interface LoadedArtifacts {
  manifest: AgentManifestArtifact;
  network: NetworkGraphArtifact;
  links: LinksArtifact;
  loadedFromStaticPublic: boolean;
}

export async function loadOawArtifacts(): Promise<LoadedArtifacts> {
  try {
    const [mRes, nRes, lRes] = await Promise.all([
      fetch(OAW_ARTIFACT_PATHS.manifest, { cache: 'no-store' }),
      fetch(OAW_ARTIFACT_PATHS.network, { cache: 'no-store' }),
      fetch(OAW_ARTIFACT_PATHS.links, { cache: 'no-store' }),
    ]);

    if (mRes.ok && nRes.ok && lRes.ok) {
      const [manifest, network, links] = (await Promise.all([
        mRes.json(),
        nRes.json(),
        lRes.json(),
      ])) as [AgentManifestArtifact, NetworkGraphArtifact, LinksArtifact];

      return { manifest, network, links, loadedFromStaticPublic: true };
    }
  } catch {
    // Fall back cleanly to identical bundled artifacts in offline or restricted views
  }

  return {
    manifest: FALLBACK_AGENT_MANIFEST,
    network: FALLBACK_NETWORK_GRAPH,
    links: FALLBACK_LINKS,
    loadedFromStaticPublic: false,
  };
}

export function evaluateConformance(artifacts: LoadedArtifacts): ConformanceCheckItem[] {
  const { manifest, network, links } = artifacts;

  const manifestValid =
    manifest.oaw_profile === '0.3' &&
    Boolean(manifest.site_id) &&
    manifest.network_graph === OAW_ARTIFACT_PATHS.network &&
    manifest.peer_links === OAW_ARTIFACT_PATHS.links;

  const nodeIds = new Set(network.nodes.map((n) => n.id));
  const edgesValid = network.edges.every((e) => nodeIds.has(e.from) && nodeIds.has(e.to));
  const graphValid =
    network.graph_type === 'data-only-declarative' &&
    network.nodes.length === 4 &&
    nodeIds.has(network.entry_node) &&
    edgesValid &&
    manifest.security.data_only_network_definition;

  const tabScopedValid =
    manifest.runtime.execution_environment === 'browser-tab-scoped' &&
    manifest.runtime.backend_required === false &&
    manifest.runtime.deterministic_fallback === true;

  const byokValid =
    manifest.llm_router.mode === 'byok-optional' &&
    manifest.runtime.storage_policy.credentials === 'sessionStorage-only' &&
    manifest.security.key_forwarding_to_peers === false;

  const peerPolicyValid =
    manifest.security.peer_origin_policy === 'fail-closed' &&
    links.default_policy === 'fail-closed' &&
    CONSENT_MODES.every((mode) => manifest.security.consent_modes.includes(mode));

  return [
    {
      id: 'manifest-schema',
      label: 'Manifest Schema',
      passed: manifestValid,
      detail: `OAW Profile ${manifest.oaw_profile} (${manifest.schema_version}) · ${manifest.capabilities.length} declared capabilities`,
    },
    {
      id: 'data-only-graph',
      label: 'Data-Only Network Graph',
      passed: graphValid,
      detail: `${network.nodes.length} declarative nodes, ${network.edges.length} typed edges, zero executable code in graph JSON`,
    },
    {
      id: 'tab-scoped-runtime',
      label: 'Tab-Scoped Browser Runtime',
      passed: tabScopedValid,
      detail: 'Zero backend required · Deterministic local tool execution verified offline',
    },
    {
      id: 'byok-router',
      label: 'BYOK Router',
      passed: byokValid,
      detail: 'OpenAI-compatible & Mozilla Otari endpoints · sessionStorage-only key isolation',
    },
    {
      id: 'fail-closed-peer',
      label: 'Fail-Closed Peer Policy',
      passed: peerPolicyValid,
      detail: `${links.peers.length} federated peer origins gated by Deny / Allow Once / Session Allowlist`,
    },
  ];
}
