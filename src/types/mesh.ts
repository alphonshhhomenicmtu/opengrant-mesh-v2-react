export type AgentNodeId =
  | 'front_man'
  | 'eligibility_auditor'
  | 'rubric_strategist'
  | 'peer_federation_broker';

export type EligibilityStatus = 'eligible' | 'conditional' | 'disqualified';

export type CountryCode =
  | 'CN'
  | 'US'
  | 'EU'
  | 'SG'
  | 'IN'
  | 'BR'
  | 'GB'
  | 'RU'
  | 'GLOBAL';

export type TeamType = 'solo' | 'startup' | 'student' | 'enterprise';

export type KycPreference = 'no_kyc' | 'threshold_10k' | 'standard_ok';

export interface ApplicantProfile {
  country: CountryCode;
  teamType: TeamType;
  kycPreference: KycPreference;
  maxKycThresholdUsd?: number;
}

export interface GrantProgram {
  id: string;
  name: string;
  sponsor: string;
  category: string;
  submission_type: 'Hackathon' | 'Rolling Grant' | 'Milestone Grant' | 'Seed Grant';
  prize_usd: number;
  jurisdiction_exclusions: string[];
  kyc_threshold_usd: number;
  student_only: boolean;
  review_weeks: number;
  license_req: string;
  rubric_weights: Record<string, number>;
  allowed_teams: TeamType[];
  summary: string;
  eligibility_notes: string;
  url: string;
}

export interface EligibilityEvaluation {
  grant: GrantProgram;
  status: EligibilityStatus;
  reasons: string[];
  citations: {
    jurisdiction: string;
    kyc: string;
    teamGate: string;
    license: string;
  };
}

export interface GrantComparison {
  grantA: GrantProgram;
  grantB: GrantProgram;
  metrics: {
    label: string;
    valueA: string;
    valueB: string;
    advantage: 'A' | 'B' | 'tie';
  }[];
  summaryRecommendation: string;
}

export interface RubricDimensionScore {
  criterion: string;
  weight: number;
  score: number; // 0-100
  weightedContribution: number;
  status: 'strong' | 'moderate' | 'weak_spot';
  advice: string;
}

export interface RubricSimulationResult {
  grantId: string;
  grantName: string;
  totalWeightedScore: number;
  projectedBand: 'Shortlist Contender' | 'Competitive Finalist' | 'Needs Strengthening';
  dimensions: RubricDimensionScore[];
  topWeakSpot: RubricDimensionScore;
  actionablePlan: string[];
}

export interface PeerDirectoryEntry {
  peer_id: string;
  name: string;
  origin: string;
  endpoint: string;
  trust_tier: string;
  scopes: string[];
  description: string;
}

export interface PeerDiscoveryRecord {
  agent_id: string;
  name: string;
  origin: string;
  oaw_profile: string;
  verified: boolean;
  capabilities: string[];
  indexed_programs: number;
}

export const CONSENT_MODES = ['deny', 'allow-once', 'session-allowlist'] as const;
export type ConsentDecision = (typeof CONSENT_MODES)[number];
export type PeerConsentDecision = ConsentDecision | 'auto-allowed-session';

export interface PeerConsentRequest {
  id: string;
  requestingAgent: AgentNodeId;
  peerName: string;
  origin: string;
  endpoint: string;
  scopes: string[];
  payloadPreview: Record<string, unknown>;
  timestamp: string;
}

export interface FirewallAuditEntry {
  id: string;
  timestamp: string;
  agent: AgentNodeId;
  origin: string;
  endpoint: string;
  scopes: string[];
  decision: PeerConsentDecision;
  reason: string;
}

export type TraceStepStatus = 'pending' | 'running' | 'waiting_consent' | 'completed' | 'blocked';

export interface ExecutionTraceStep {
  id: string;
  agent: AgentNodeId;
  tool: string;
  summary: string;
  status: TraceStepStatus;
  latencyMs: number;
  edgeFrom?: AgentNodeId;
  output?: unknown;
  timestamp: string;
}

export interface WorkbenchResult {
  id: string;
  query: string;
  intent: 'eligibility_audit' | 'grant_comparison' | 'rubric_simulation' | 'peer_federation';
  runtimeMode: 'deterministic_local' | 'byok_augmented';
  byokProviderLabel?: string;
  byokNotice?: string;
  headline: string;
  narrative: string;
  totalLatencyMs: number;
  steps: ExecutionTraceStep[];
  auditData?: {
    profile: ApplicantProfile;
    evaluations: EligibilityEvaluation[];
  };
  comparisonData?: GrantComparison;
  rubricData?: RubricSimulationResult;
  peerData?: {
    origin: string;
    peerName: string;
    consentDecision: PeerConsentDecision;
    records: PeerDiscoveryRecord[];
  };
}

export interface ByokConfig {
  preset: 'mozilla-otari' | 'openai-compatible' | 'custom';
  baseUrl: string;
  model: string;
  apiKey: string;
}

export interface NetworkNodeSpec {
  id: AgentNodeId;
  label: string;
  role: string;
  description: string;
  tools: string[];
  requires_network: boolean;
  consent_required: boolean;
}

export interface NetworkEdgeSpec {
  id: string;
  from: AgentNodeId;
  to: AgentNodeId;
  intent: string;
  payload_schema: string;
  policy_gate?: string;
}

export interface NetworkGraphArtifact {
  oaw_profile: string;
  graph_type: string;
  network_id: string;
  entry_node: AgentNodeId;
  metadata?: {
    description: string;
    sample_queries: string[];
  };
  llm_config?: {
    model_name: string;
  };
  max_steps?: number;
  tools?: Record<string, unknown>[];
  nodes: NetworkNodeSpec[];
  edges: NetworkEdgeSpec[];
}

export interface AgentManifestArtifact {
  oaw_profile: string;
  schema_version: string;
  site_id: string;
  name: string;
  brand?: string;
  description: string;
  entry_url: string;
  network_graph: string;
  peer_links: string;
  networks: {
    name: string;
    front_man: string;
    hocon: string;
    description: string;
    tags?: string[];
    sample_queries?: string[];
  }[];
  runtime: {
    execution_environment: string;
    backend_required: boolean;
    deterministic_fallback: boolean;
    storage_policy: {
      credentials: string;
      allowlist: string;
      telemetry_exfiltration: string;
    };
  };
  llm_router: {
    mode: string;
    base_url: string;
    mock: boolean;
    byok_router: string;
    supported_protocols: string[];
    presets: {
      id: string;
      label: string;
      base_url: string;
      default_model: string;
    }[];
  };
  allowed_peers: string[];
  peer_policy: {
    mode: string;
    deny_origins: string[];
    note?: string;
  };
  actions: {
    version: number;
    agentTools: string[];
    effects: Record<string, string>;
  };
  security: {
    peer_origin_policy: string;
    consent_modes: string[];
    key_forwarding_to_peers: boolean;
    data_only_network_definition: boolean;
  };
  capabilities: string[];
}

export interface LinksArtifact {
  oaw_profile: string;
  self_origin: string;
  default_policy: string;
  peers: PeerDirectoryEntry[];
}

export interface ConformanceCheckItem {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}
