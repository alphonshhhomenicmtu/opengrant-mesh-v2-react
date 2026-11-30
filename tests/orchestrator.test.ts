import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FALLBACK_LINKS } from '../src/data/manifests';
import { DEFAULT_BYOK_CONFIG } from '../src/engine/byok';
import { DEMO_QUERIES, runAgentWorkflow } from '../src/engine/orchestrator';
import type {
  ExecutionTraceStep,
  PeerConsentDecision,
  PeerConsentRequest,
  WorkbenchResult,
} from '../src/types/mesh';

type RunOptions = Partial<Omit<Parameters<typeof runAgentWorkflow>[0], 'query' | 'callbacks'>>;

function startRun(query: string, options: RunOptions = {}, consent: PeerConsentDecision = 'deny') {
  const onStepUpdate = vi.fn();
  const requestPeerConsent = vi.fn(async (_request: PeerConsentRequest): Promise<PeerConsentDecision> => consent);
  const result = runAgentWorkflow({
    query,
    byokConfig: DEFAULT_BYOK_CONFIG,
    ...options,
    callbacks: { onStepUpdate, requestPeerConsent },
  });
  return { result, onStepUpdate, requestPeerConsent };
}

function replayData({ id, totalLatencyMs, steps, ...result }: WorkbenchResult) {
  return {
    ...result,
    steps: steps.map(({ id, latencyMs, timestamp, ...step }) => step),
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] });
  vi.stubGlobal('fetch', vi.fn());
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('agent routing and trace', () => {
  it.each([
    [0, 'eligibility_audit', 'eligibility_auditor', 'audit_eligibility_matrix'],
    [1, 'grant_comparison', 'eligibility_auditor', 'compare_grant_programs'],
    [2, 'rubric_simulation', 'rubric_strategist', 'simulate_rubric_scores'],
  ] as const)('routes preset %i and completes its specialist step', async (index, intent, agent, tool) => {
    const run = startRun(DEMO_QUERIES[index].query);
    expect(run.onStepUpdate).toHaveBeenNthCalledWith(
      1, [expect.objectContaining({ status: 'running', tool: 'parse_query_intent' })], 'front_man', null,
    );

    await vi.runAllTimersAsync();
    const result = await run.result;
    expect(result).toMatchObject({ intent, runtimeMode: 'deterministic_local' });
    expect(result.steps.map((step) => step.status)).toEqual(['completed', 'completed', 'completed']);
    expect(result.steps[1]).toMatchObject({ agent, tool });
    expect(run.onStepUpdate.mock.calls).toContainEqual([
      expect.arrayContaining([expect.objectContaining({ agent, tool, status: 'running' })]),
      agent, ['front_man', agent],
    ]);
    expect(run.onStepUpdate).toHaveBeenLastCalledWith(result.steps, null, null);
    expect(run.requestPeerConsent).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('uses the requested rubric grant and compares two distinct programs for a one-name query', async () => {
    const rubric = startRun('Compare Zcash', { forcedGrantIdForRubric: 'nlnet-codesupply' });
    const comparison = startRun('Compare Zcash');
    await vi.runAllTimersAsync();

    expect((await rubric.result).rubricData?.grantId).toBe('nlnet-codesupply');
    expect((await comparison.result).comparisonData).toMatchObject({
      grantA: { id: 'zcash-community-grants' },
      grantB: { id: 'solana-foundation-rolling-grants' },
    });
  });

  it.each(['$50,000', '$50k', '50.0k'])('parses an explicit KYC trigger cap of %s', async (amount) => {
    const run = startRun(`Audit India grants under ${amount} KYC threshold`);
    await vi.runAllTimersAsync();
    expect((await run.result).auditData?.profile).toMatchObject({
      country: 'IN', maxKycThresholdUsd: 50_000,
    });
  });

  it('keeps unrelated funding amounts out of the KYC filter', async () => {
    const run = startRun('Find grants in tech with a $50k award and no KYC');
    await vi.runAllTimersAsync();
    expect((await run.result).auditData?.profile).toMatchObject({
      country: 'CN', maxKycThresholdUsd: undefined,
    });
  });

  it.each(DEMO_QUERIES)('replays $label across different wall-clock times', async ({ query }) => {
    vi.setSystemTime(new Date('2026-11-30T10:00:00Z'));
    const first = startRun(query, {}, 'allow-once');
    await vi.runAllTimersAsync();
    const firstResult = await first.result;

    vi.setSystemTime(new Date('2026-11-30T12:00:00Z'));
    const second = startRun(query, {}, 'allow-once');
    await vi.runAllTimersAsync();
    const secondResult = await second.result;

    expect(firstResult.id).not.toBe(secondResult.id);
    expect(replayData(firstResult)).toEqual(replayData(secondResult));
  });
});

describe('peer consent negotiation', () => {
  it('pauses at consent and sends no request when denied, even with an active BYOK config', async () => {
    let decide!: (decision: PeerConsentDecision) => void;
    const onStepUpdate = vi.fn();
    const requestPeerConsent = vi.fn((_request: PeerConsentRequest) =>
      new Promise<PeerConsentDecision>((resolve) => { decide = resolve; }),
    );
    const result = runAgentWorkflow({
      query: 'Query peer NANDA',
      byokConfig: { ...DEFAULT_BYOK_CONFIG, apiKey: 'test-token' },
      callbacks: { onStepUpdate, requestPeerConsent },
    });

    await vi.advanceTimersByTimeAsync(180);
    expect(requestPeerConsent).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      requestingAgent: 'peer_federation_broker',
      origin: 'https://directory.nanda.mit.edu',
      payloadPreview: expect.objectContaining({
        include_byok_credentials: false, applicant_pii_attached: false,
      }),
    }));
    const [steps] = onStepUpdate.mock.lastCall as [ExecutionTraceStep[]];
    expect(steps.map((step) => step.status)).toEqual(['completed', 'waiting_consent']);
    expect(JSON.stringify(requestPeerConsent.mock.calls)).not.toContain('test-token');
    expect(fetch).not.toHaveBeenCalled();

    decide('deny');
    const denied = await result;
    expect(denied.peerData).toMatchObject({ consentDecision: 'deny', records: [] });
    expect(denied.steps.at(-1)).toMatchObject({
      tool: 'check_origin_policy', status: 'blocked', output: { network_packets_sent: 0 },
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    ['allow-once', 'NANDA', 3],
    ['session-allowlist', 'Otari', 1],
    ['auto-allowed-session', 'NLnet', 1],
  ] as const)('passes %s through the gate and verifies %s fixture records', async (decision, name, count) => {
    const run = startRun(`Query peer ${name}`, {
      byokConfig: { ...DEFAULT_BYOK_CONFIG, apiKey: 'test-token' },
    }, decision);
    await vi.runAllTimersAsync();
    const result = await run.result;

    expect(result.runtimeMode).toBe('deterministic_local');
    expect(result.peerData?.consentDecision).toBe(decision);
    expect(result.peerData?.records).toHaveLength(count);
    expect(result.steps.map((step) => step.tool)).toEqual([
      'parse_query_intent', 'check_origin_policy', 'query_peer_directory', 'verify_peer_attestations',
    ]);
    expect(result.steps.map((step) => step.status)).toEqual(Array(4).fill('completed'));
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    async () => { throw new Error('Consent UI unavailable'); },
    async () => 'unknown' as PeerConsentDecision,
  ])('fails closed when the consent handler fails or provides an invalid decision', async (requestPeerConsent) => {
    const result = runAgentWorkflow({
      query: 'Query peer NANDA',
      byokConfig: DEFAULT_BYOK_CONFIG,
      callbacks: { onStepUpdate: vi.fn(), requestPeerConsent },
    });
    await vi.runAllTimersAsync();
    expect((await result).peerData).toMatchObject({ consentDecision: 'deny', records: [] });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('handles an empty directory and avoids borrowing results from a different origin', async () => {
    const missing = startRun('Query peer NANDA', { peers: [] });
    const noDirectory = expect(missing.result).rejects.toThrow('No peer origins are configured.');
    const unknown = startRun('Query peer NANDA', {
      peers: [{ ...FALLBACK_LINKS.peers[0], origin: 'https://unlisted.example' }],
    }, 'allow-once');
    await vi.runAllTimersAsync();

    await noDirectory;
    expect(missing.requestPeerConsent).not.toHaveBeenCalled();
    expect((await unknown.result).peerData).toMatchObject({ origin: 'https://unlisted.example', records: [] });
    expect(fetch).not.toHaveBeenCalled();
  });
});
