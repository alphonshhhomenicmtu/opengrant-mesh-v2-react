import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  GlobeLock,
  LayoutGrid,
  Play,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { CURATED_GRANTS } from '../data/grants';
import { getEndpointHostLabel, isByokActive } from '../engine/byok';
import { formatUsd } from '../engine/eligibility';
import { DEMO_QUERIES } from '../engine/orchestrator';
import { getDefaultScoresForGrant, simulateGrantRubric } from '../engine/rubric';
import type {
  AgentNodeId,
  ByokConfig,
  EligibilityStatus,
  ExecutionTraceStep,
  NetworkGraphArtifact,
  RubricSimulationResult,
  WorkbenchResult,
} from '../types/mesh';
import { AgentTopologyGraph } from './AgentTopologyGraph';
import { JsonViewer } from './JsonViewer';

interface ExecutionWorkbenchProps {
  network: NetworkGraphArtifact;
  byokConfig: ByokConfig;
  isRunning: boolean;
  activeAgent: AgentNodeId | null;
  activeEdge: [AgentNodeId, AgentNodeId] | null;
  traceSteps: ExecutionTraceStep[];
  result: WorkbenchResult | null;
  runError: string | null;
  onRunQuery: (query: string, forcedGrantIdForRubric?: string) => void;
  onOpenByok: () => void;
}

function StatusBadge({ status }: { status: EligibilityStatus }) {
  if (status === 'eligible') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border border-emerald-500/35 bg-emerald-500/10 text-emerald-300 text-xs font-medium whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>Eligible</span>
      </span>
    );
  }
  if (status === 'conditional') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border border-amber-500/35 bg-amber-500/10 text-amber-300 text-xs font-medium whitespace-nowrap">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
        <span>Conditional</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border border-rose-500/35 bg-rose-500/10 text-rose-300 text-xs font-medium whitespace-nowrap">
      <XCircle className="w-3.5 h-3.5 shrink-0" />
      <span>Disqualified</span>
    </span>
  );
}

function InteractiveRubricCard({ initial }: { initial: RubricSimulationResult }) {
  const grant = useMemo(
    () => CURATED_GRANTS.find((g) => g.id === initial.grantId) ?? CURATED_GRANTS[0],
    [initial.grantId]
  );

  const [scores, setScores] = useState<Record<string, number>>(() =>
    getDefaultScoresForGrant(grant)
  );

  useEffect(() => {
    setScores(getDefaultScoresForGrant(grant));
  }, [grant]);

  const liveResult = useMemo(() => simulateGrantRubric(grant, scores), [grant, scores]);

  const bandStyle =
    liveResult.projectedBand === 'Shortlist Contender'
      ? 'text-emerald-300 border-emerald-500/35 bg-emerald-500/10'
      : liveResult.projectedBand === 'Competitive Finalist'
        ? 'text-amber-300 border-amber-500/35 bg-amber-500/10'
        : 'text-rose-300 border-rose-500/35 bg-rose-500/10';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-lg border border-[#1F2A44] bg-[#0B1020]">
        <div>
          <div className="text-xs text-slate-400">Weighted Composite Score ({grant.name})</div>
          <div className="flex items-baseline gap-2.5 mt-1">
            <span className="font-mono text-2xl font-semibold text-white tabular-nums">
              {liveResult.totalWeightedScore.toFixed(1)}
            </span>
            <span className="font-mono text-xs text-slate-400">/ 100.0</span>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className={`px-3 py-1 rounded-md border text-xs font-medium ${bandStyle}`}>
            {liveResult.projectedBand}
          </span>
          <button
            type="button"
            onClick={() => setScores(getDefaultScoresForGrant(grant))}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#263354] text-xs text-slate-300 hover:text-white hover:bg-[#18223B] transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Interactive Sliders */}
      <div className="space-y-3">
        {liveResult.dimensions.map((dim) => {
          const isTopWeakSpot = dim.criterion === liveResult.topWeakSpot.criterion;
          return (
            <div
              key={dim.criterion}
              className="p-3.5 rounded-lg border border-[#1F2A44] bg-[#0D1326] space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-medium text-slate-100">{dim.criterion}</span>
                  <span className="font-mono text-slate-400 tabular-nums">
                    ({dim.weight}% wt)
                  </span>
                  {isTopWeakSpot && (
                    <span className="font-mono text-amber-300">· Highest-Leverage Weak Spot</span>
                  )}
                </div>
                <div className="font-mono text-slate-200 tabular-nums shrink-0">
                  {dim.score}/100{' '}
                  <span className="text-indigo-300">
                    (+{dim.weightedContribution.toFixed(1)} pts)
                  </span>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={scores[dim.criterion] ?? dim.score}
                aria-label={`Score for ${dim.criterion}`}
                onChange={(e) =>
                  setScores((prev) => ({
                    ...prev,
                    [dim.criterion]: Number(e.target.value),
                  }))
                }
                className="w-full accent-indigo-500 cursor-pointer"
              />
              <p className="text-xs text-slate-400 leading-relaxed">{dim.advice}</p>
            </div>
          );
        })}
      </div>

      {/* Prioritized Weak-Spot Plan */}
      <div className="p-4 rounded-lg border border-[#1F2A44] bg-[#0B1020]">
        <div className="text-xs font-semibold text-slate-200 mb-2">
          Rubric Strategist Improvement Priority
        </div>
        <ul className="space-y-1.5 text-xs text-slate-300 leading-relaxed">
          {liveResult.actionablePlan.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function ExecutionWorkbench({
  network,
  byokConfig,
  isRunning,
  activeAgent,
  activeEdge,
  traceSteps,
  result,
  runError,
  onRunQuery,
  onOpenByok,
}: ExecutionWorkbenchProps) {
  const [queryInput, setQueryInput] = useState(DEMO_QUERIES[0].query);
  const [outputView, setOutputView] = useState<'cards' | 'json'>('cards');
  const [expandedStepId, setExpandedStepId] = useState<string | null>(null);

  const byokEnabled = isByokActive(byokConfig);

  const completedAgents = useMemo(() => {
    const set = new Set<AgentNodeId>();
    traceSteps.forEach((s) => {
      if (s.status === 'completed') set.add(s.agent);
    });
    return set;
  }, [traceSteps]);

  const blockedAgent = useMemo(() => {
    const found = traceSteps.find((s) => s.status === 'blocked');
    return found ? found.agent : null;
  }, [traceSteps]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = queryInput.trim();
    if (!trimmed || isRunning) return;
    onRunQuery(trimmed);
  };

  return (
    <div className="space-y-6">
      {/* Contextual Workbench Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Multi-Agent Grant Execution Workbench
          </h1>
          <p className="text-sm text-slate-400 mt-1.5 max-w-2xl">
            Audit cross-border developer grants, compare program constraints, simulate weighted
            judging rubrics, and test fail-closed peer discovery locally in your browser.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 shrink-0">
          <span className="font-mono text-slate-300">
            Runtime:{' '}
            <strong className={byokEnabled ? 'text-emerald-300' : 'text-indigo-300'}>
              {byokEnabled
                ? `BYOK (${getEndpointHostLabel(byokConfig.baseUrl)})`
                : 'Deterministic Local'}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={onOpenByok}
            className="text-indigo-300 hover:text-indigo-200 underline underline-offset-4 cursor-pointer whitespace-nowrap"
          >
            Configure Router
          </button>
        </div>
      </div>

      {runError && <p role="alert" className="text-sm text-rose-300">{runError}</p>}

      {/* 4-Agent Visual Topology Graph */}
      <AgentTopologyGraph
        network={network}
        activeAgent={activeAgent}
        activeEdge={activeEdge}
        completedAgents={completedAgents}
        blockedAgent={blockedAgent}
        steps={traceSteps}
      />

      {/* Workbench Main Grid: Query + Output (Left) | Execution Trace (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Query Console + Structured Output */}
        <div className="lg:col-span-7 space-y-6">
          {/* Interactive Query Console */}
          <section
            aria-label="Agent query console"
            className="rounded-xl border border-[#1F2A44] bg-[#131A2E] p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-sm font-semibold text-slate-100">
                Query Console
              </h2>
              <span className="text-xs text-slate-400">
                Select a preset or enter a custom grant query
              </span>
            </div>

            {/* 4 One-Click Realistic Demo Queries */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {DEMO_QUERIES.map((preset) => {
                const isSelected = result?.query === preset.query;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={isRunning}
                    onClick={() => {
                      setQueryInput(preset.query);
                      onRunQuery(preset.query);
                    }}
                    className={`text-left p-3 rounded-lg border transition-colors cursor-pointer disabled:opacity-50 ${
                      isSelected
                        ? 'border-indigo-400/70 bg-indigo-500/10'
                        : 'border-[#243152] bg-[#0D1326] hover:border-indigo-400/50 hover:bg-[#162038]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-indigo-300">
                        {preset.label}
                      </span>
                      <Play className="w-3 h-3 text-slate-400 shrink-0" />
                    </div>
                    <p className="text-xs text-slate-200 mt-1 line-clamp-2 leading-relaxed">
                      {preset.query}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Custom Query Input */}
            <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5">
              <label htmlFor="workbench-query-input" className="sr-only">
                Enter agent query
              </label>
              <input
                id="workbench-query-input"
                data-agent-check="input"
                type="text"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                placeholder="e.g., Audit EU student grants under $25k KYC or Compare NLnet vs Starknet..."
                className="flex-1 rounded-lg border border-[#263354] bg-[#0B1020] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
              />
              <button
                type="submit"
                data-agent-check="send"
                disabled={isRunning || !queryInput.trim()}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>{isRunning ? 'Running...' : 'Run Agents'}</span>
              </button>
            </form>
          </section>

          {/* Structured Output Panel */}
          <section
            aria-label="Structured agent output"
            className="rounded-xl border border-[#1F2A44] bg-[#131A2E] overflow-hidden"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-[#1F2A44]">
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-100">
                  {result ? result.headline : 'Structured Output'}
                </h2>
                {result && (
                  <p className="text-xs text-slate-400 font-mono mt-0.5 tabular-nums">
                    Intent: {result.intent} · Latency: {result.totalLatencyMs} ms ·{' '}
                    {result.runtimeMode === 'byok_augmented'
                      ? `BYOK (${result.byokProviderLabel})`
                      : 'Deterministic Local'}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B1020] border border-[#1F2A44]">
                <button
                  type="button"
                  onClick={() => setOutputView('cards')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    outputView === 'cards'
                      ? 'bg-[#18223B] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Structured</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOutputView('json')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    outputView === 'json'
                      ? 'bg-[#18223B] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>JSON</span>
                </button>
              </div>
            </div>

            <div className="p-5">
              {!result ? (
                <div className="py-10 text-center text-sm text-slate-400">
                  Choose one of the demo queries above or type your own prompt to invoke the
                  multi-agent mesh.
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Narrative Brief */}
                  <p className="text-sm text-slate-200 leading-relaxed">{result.narrative}</p>

                  {result.byokNotice && (
                    <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                      {result.byokNotice}
                    </div>
                  )}

                  {outputView === 'json' ? (
                    <JsonViewer
                      data={{
                        query: result.query,
                        intent: result.intent,
                        runtime: result.runtimeMode,
                        total_latency_ms: result.totalLatencyMs,
                        payload:
                          result.auditData ??
                          result.comparisonData ??
                          result.rubricData ??
                          result.peerData,
                      }}
                      title="Structured Result Payload"
                    />
                  ) : (
                    <>
                      {/* Audit Matrix Cards */}
                      {result.auditData && (
                        <div className="overflow-x-auto rounded-lg border border-[#1F2A44]">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="bg-[#0D1326] border-b border-[#1F2A44] text-slate-400">
                                <th className="py-2.5 px-3.5 font-medium">Program</th>
                                <th className="py-2.5 px-3 font-medium text-right">Prize</th>
                                <th className="py-2.5 px-3 font-medium text-right">KYC Cap</th>
                                <th className="py-2.5 px-3 font-medium">Status</th>
                                <th className="py-2.5 px-3.5 font-medium">Exact Citation</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#1F2A44] bg-[#0B1020]">
                              {result.auditData.evaluations.map((ev) => (
                                <tr key={ev.grant.id} className="hover:bg-[#131A2E]/60">
                                  <td className="py-2.5 px-3.5 font-medium text-slate-100 whitespace-nowrap">
                                    {ev.grant.name}
                                  </td>
                                  <td className="py-2.5 px-3 font-mono text-slate-200 text-right tabular-nums whitespace-nowrap">
                                    {formatUsd(ev.grant.prize_usd)}
                                  </td>
                                  <td className="py-2.5 px-3 font-mono text-slate-300 text-right tabular-nums whitespace-nowrap">
                                    {formatUsd(ev.grant.kyc_threshold_usd)}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <StatusBadge status={ev.status} />
                                  </td>
                                  <td className="py-2.5 px-3.5 text-slate-300 leading-relaxed min-w-[220px]">
                                    {ev.reasons[0]}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {/* Head-to-Head Comparison */}
                      {result.comparisonData && (
                        <div className="overflow-x-auto rounded-lg border border-[#1F2A44]">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="bg-[#0D1326] border-b border-[#1F2A44] text-slate-400">
                                <th className="py-2.5 px-3.5 font-medium">Criterion</th>
                                <th className="py-2.5 px-3.5 font-medium text-indigo-300">
                                  {result.comparisonData.grantA.name}
                                </th>
                                <th className="py-2.5 px-3.5 font-medium text-emerald-300">
                                  {result.comparisonData.grantB.name}
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#1F2A44] bg-[#0B1020]">
                              {result.comparisonData.metrics.map((row) => (
                                <tr key={row.label} className="hover:bg-[#131A2E]/60">
                                  <td className="py-2.5 px-3.5 font-medium text-slate-300 whitespace-nowrap">
                                    {row.label}
                                  </td>
                                  <td
                                    className={`py-2.5 px-3.5 font-mono tabular-nums ${
                                      row.advantage === 'A'
                                        ? 'text-emerald-300 font-semibold'
                                        : 'text-slate-200'
                                    }`}
                                  >
                                    {row.valueA}
                                  </td>
                                  <td
                                    className={`py-2.5 px-3.5 font-mono tabular-nums ${
                                      row.advantage === 'B'
                                        ? 'text-emerald-300 font-semibold'
                                        : 'text-slate-200'
                                    }`}
                                  >
                                    {row.valueB}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {/* Interactive Rubric Simulation */}
                      {result.rubricData && <InteractiveRubricCard initial={result.rubricData} />}

                      {/* Peer Discovery Output */}
                      {result.peerData && (
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-lg border border-[#1F2A44] bg-[#0B1020] text-xs">
                            <div className="flex items-center gap-2">
                              <GlobeLock className="w-4 h-4 text-indigo-400 shrink-0" />
                              <span className="font-mono text-slate-200">
                                {result.peerData.origin}
                              </span>
                            </div>
                            {result.peerData.consentDecision === 'deny' ? (
                              <span className="inline-flex items-center gap-1.5 text-rose-300 font-medium">
                                <ShieldAlert className="w-3.5 h-3.5" />
                                <span>Blocked (Deny)</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
                                <ShieldCheck className="w-3.5 h-3.5" />
                                <span>
                                  {result.peerData.consentDecision === 'allow-once'
                                    ? 'Approved (Allow Once)'
                                    : 'Approved (Session Allowlist)'}
                                </span>
                              </span>
                            )}
                          </div>

                          {result.peerData.records.length > 0 && (
                            <div className="divide-y divide-[#1F2A44] rounded-lg border border-[#1F2A44] bg-[#0B1020]">
                              {result.peerData.records.map((rec) => (
                                <div key={rec.agent_id} className="p-3.5 space-y-1.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-xs font-semibold text-slate-100">
                                      {rec.name}
                                    </span>
                                    <span className="font-mono text-xs text-emerald-300 tabular-nums">
                                      OAW {rec.oaw_profile} · {rec.indexed_programs} grants
                                    </span>
                                  </div>
                                  <div className="font-mono text-[11px] text-indigo-300 break-all">
                                    {rec.agent_id}
                                  </div>
                                  <div className="text-xs text-slate-400 font-mono">
                                    Capabilities: {rec.capabilities.join(' · ')}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Right Column: Live Step-by-Step Execution Trace */}
        <aside
          aria-label="Live execution trace"
          className="lg:col-span-5 rounded-xl border border-[#1F2A44] bg-[#131A2E] overflow-hidden"
        >
          <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-[#1F2A44]">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-100">
                Execution Trace
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Agent handoffs, deterministic local tools, and measured latency
              </p>
            </div>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {traceSteps.length} {traceSteps.length === 1 ? 'step' : 'steps'}
            </span>
          </div>

          <div className="p-4 space-y-3">
            {traceSteps.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                Execution trace will stream here when an agent workflow starts.
              </div>
            ) : (
              traceSteps.map((step, index) => {
                const isExpanded = expandedStepId === step.id;
                const statusColor =
                  step.status === 'completed'
                    ? 'text-emerald-300'
                    : step.status === 'waiting_consent'
                      ? 'text-amber-300'
                      : step.status === 'blocked'
                        ? 'text-rose-300'
                        : 'text-indigo-300';

                const statusLabel =
                  step.status === 'completed'
                    ? 'Completed'
                    : step.status === 'waiting_consent'
                      ? 'Awaiting Consent'
                      : step.status === 'blocked'
                        ? 'Blocked'
                        : 'Running';

                return (
                  <div
                    key={step.id}
                    className={`rounded-lg border transition-colors ${
                      step.status === 'running' || step.status === 'waiting_consent'
                        ? 'border-indigo-400/60 bg-[#18223B]'
                        : step.status === 'blocked'
                          ? 'border-rose-500/40 bg-rose-950/20'
                          : 'border-[#1F2A44] bg-[#0D1326]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedStepId(isExpanded ? null : step.id)}
                      className="w-full text-left p-3.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded-lg"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          )}
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                            0{index + 1}
                          </span>
                          <span className="font-mono text-xs font-semibold text-indigo-300 truncate">
                            {step.agent}
                          </span>
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0 font-mono text-[11px] tabular-nums">
                          <span className={statusColor}>{statusLabel}</span>
                          <span className="inline-flex items-center gap-1 text-slate-400">
                            <Clock className="w-3 h-3" />
                            {step.latencyMs} ms
                          </span>
                        </div>
                      </div>

                      <div className="mt-2 pl-6 space-y-1">
                        <div className="font-mono text-[11px] text-slate-300">
                          tool: <span className="text-emerald-300">{step.tool}()</span>
                          {step.edgeFrom && (
                            <span className="text-slate-500"> · from {step.edgeFrom}</span>
                          )}
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">{step.summary}</p>
                      </div>
                    </button>

                    {isExpanded && step.output !== undefined && (
                      <div className="px-3.5 pb-3.5 pt-1">
                        <JsonViewer data={step.output} maxHeightClass="max-h-56" />
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
