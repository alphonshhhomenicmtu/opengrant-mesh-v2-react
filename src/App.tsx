import { useCallback, useEffect, useRef, useState } from 'react';
import { ByokDrawer } from './components/ByokDrawer';
import { ExecutionWorkbench } from './components/ExecutionWorkbench';
import { GrantExplorer } from './components/GrantExplorer';
import { ManifestInspector } from './components/ManifestInspector';
import { PeerConsentModal } from './components/PeerConsentModal';
import { type AppTab, TopBar } from './components/TopBar';
import {
  FALLBACK_AGENT_MANIFEST,
  FALLBACK_LINKS,
  FALLBACK_NETWORK_GRAPH,
  OAW_ARTIFACT_PATHS,
  type LoadedArtifacts,
  loadOawArtifacts,
} from './data/manifests';
import {
  clearByokConfig,
  isByokActive,
  loadByokConfig,
  saveByokConfig,
} from './engine/byok';
import { DEMO_QUERIES, runAgentWorkflow } from './engine/orchestrator';
import type {
  AgentNodeId,
  ByokConfig,
  ConsentDecision,
  ExecutionTraceStep,
  FirewallAuditEntry,
  PeerConsentDecision,
  PeerConsentRequest,
  PeerDirectoryEntry,
  WorkbenchResult,
} from './types/mesh';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('workbench');
  const [artifacts, setArtifacts] = useState<LoadedArtifacts>({
    manifest: FALLBACK_AGENT_MANIFEST,
    network: FALLBACK_NETWORK_GRAPH,
    links: FALLBACK_LINKS,
    loadedFromStaticPublic: false,
  });

  // BYOK Router State (sessionStorage only)
  const [byokConfig, setByokConfig] = useState<ByokConfig>(() => loadByokConfig());
  const [byokDrawerOpen, setByokDrawerOpen] = useState(false);

  // Workbench Runtime State
  const [isRunning, setIsRunning] = useState(false);
  const runInProgressRef = useRef(false);
  const [activeAgent, setActiveAgent] = useState<AgentNodeId | null>(null);
  const [activeEdge, setActiveEdge] = useState<[AgentNodeId, AgentNodeId] | null>(null);
  const [traceSteps, setTraceSteps] = useState<ExecutionTraceStep[]>([]);
  const [result, setResult] = useState<WorkbenchResult | null>(null);
  const [runError, setRunError] = useState<string | null>(null);

  // Fail-Closed Peer Firewall State
  const [sessionAllowlist, setSessionAllowlist] = useState<string[]>([]);
  const sessionAllowlistRef = useRef<string[]>([]);
  const [firewallLogs, setFirewallLogs] = useState<FirewallAuditEntry[]>([]);
  const [pendingConsent, setPendingConsent] = useState<PeerConsentRequest | null>(null);
  const consentResolverRef = useRef<((decision: ConsentDecision) => void) | null>(null);
  const [pendingActionConfirm, setPendingActionConfirm] = useState<{
    actionName: string;
    args: Record<string, unknown>;
  } | null>(null);
  const actionConfirmResolverRef = useRef<((approved: boolean) => void) | null>(null);

  const requestActionConfirmation = useCallback(
    (actionName: string, args: Record<string, unknown>) =>
      new Promise<boolean>((resolve) => {
        actionConfirmResolverRef.current = resolve;
        setPendingActionConfirm({ actionName, args });
      }),
    []
  );

  const handleActionConfirmDecision = useCallback((approved: boolean) => {
    const resolver = actionConfirmResolverRef.current;
    actionConfirmResolverRef.current = null;
    setPendingActionConfirm(null);
    if (resolver) resolver(approved);
  }, []);

  useEffect(() => {
    if (!pendingActionConfirm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleActionConfirmDecision(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingActionConfirm, handleActionConfirmDecision]);

  const updateSessionAllowlist = useCallback((origins: string[]) => {
    sessionAllowlistRef.current = origins;
    setSessionAllowlist(origins);
  }, []);

  // Load real static OAW Profile 0.3 artifacts from /public on mount
  useEffect(() => {
    let active = true;
    loadOawArtifacts().then((loaded) => {
      if (active) setArtifacts(loaded);
    });
    return () => {
      active = false;
    };
  }, []);

  const appendFirewallLog = useCallback((entry: FirewallAuditEntry) => {
    setFirewallLogs((prev) => [entry, ...prev]);
  }, []);

  const requestPeerConsent = useCallback(
    (req: PeerConsentRequest): Promise<PeerConsentDecision> => {
      if (sessionAllowlistRef.current.includes(req.origin)) {
        appendFirewallLog({
          id: req.id,
          timestamp: req.timestamp,
          agent: req.requestingAgent,
          origin: req.origin,
          endpoint: req.endpoint,
          scopes: req.scopes,
          decision: 'auto-allowed-session',
          reason: 'Origin previously added to tab-scoped session allowlist.',
        });
        return Promise.resolve('auto-allowed-session');
      }

      if (consentResolverRef.current) {
        appendFirewallLog({
          id: req.id,
          timestamp: req.timestamp,
          agent: req.requestingAgent,
          origin: req.origin,
          endpoint: req.endpoint,
          scopes: req.scopes,
          decision: 'deny',
          reason: 'A separate consent request is pending.',
        });
        return Promise.resolve('deny');
      }

      return new Promise<ConsentDecision>((resolve) => {
        consentResolverRef.current = resolve;
        setPendingConsent(req);
      });
    },
    [appendFirewallLog]
  );

  const handleConsentDecision = useCallback(
    (decision: ConsentDecision) => {
      const resolver = consentResolverRef.current;
      if (!pendingConsent || !resolver) return;

      if (decision === 'session-allowlist') {
        updateSessionAllowlist([...sessionAllowlistRef.current, pendingConsent.origin]);
      }

      appendFirewallLog({
        id: pendingConsent.id,
        timestamp: pendingConsent.timestamp,
        agent: pendingConsent.requestingAgent,
        origin: pendingConsent.origin,
        endpoint: pendingConsent.endpoint,
        scopes: pendingConsent.scopes,
        decision,
        reason:
          decision === 'deny'
            ? 'Blocked by user under fail-closed peer-origin policy.'
            : decision === 'allow-once'
              ? 'One-time outbound query permitted without persisting origin.'
              : 'Origin added to in-memory session allowlist for this browser tab.',
      });

      consentResolverRef.current = null;
      setPendingConsent(null);
      resolver(decision);
    },
    [pendingConsent, appendFirewallLog, updateSessionAllowlist]
  );

  const handleRunQuery = useCallback(
    async (query: string, forcedGrantIdForRubric?: string) => {
      if (runInProgressRef.current) return;
      runInProgressRef.current = true;
      setIsRunning(true);
      setRunError(null);
      setResult(null);
      setTraceSteps([]);
      setActiveAgent('front_man');
      setActiveEdge(null);

      try {
        const runResult = await runAgentWorkflow({
          query,
          byokConfig,
          peers: artifacts.links.peers,
          forcedGrantIdForRubric,
          callbacks: {
            onStepUpdate: (steps, agent, edge) => {
              setTraceSteps(steps);
              setActiveAgent(agent);
              setActiveEdge(edge ?? null);
            },
            requestPeerConsent,
            requestActionConfirmation,
          },
        });
        setResult(runResult);
      } catch {
        setRunError('The workflow stopped unexpectedly. Run the query again to retry.');
      } finally {
        runInProgressRef.current = false;
        setIsRunning(false);
        setActiveAgent(null);
        setActiveEdge(null);
      }
    },
    [byokConfig, artifacts.links.peers, requestPeerConsent, requestActionConfirmation]
  );

  // Run the default realistic demo query automatically on initial load so the workbench opens rich & populated
  const didBootRunRef = useRef(false);
  useEffect(() => {
    if (didBootRunRef.current) return;
    didBootRunRef.current = true;
    void handleRunQuery(DEMO_QUERIES[0].query);
  }, [handleRunQuery]);

  const handleSaveByok = (next: ByokConfig) => {
    saveByokConfig(next);
    setByokConfig(next);
  };

  const handleClearByok = () => {
    const cleared = clearByokConfig();
    setByokConfig(cleared);
  };

  const handleSimulateRubricFromExplorer = (grantId: string, grantName: string) => {
    setActiveTab('workbench');
    void handleRunQuery(`Simulate judging rubric score for ${grantName}`, grantId);
  };

  const handleTestPeerGateFromInspector = (peer: PeerDirectoryEntry) => {
    void requestPeerConsent({
      id: `consent-test-${Date.now()}`,
      requestingAgent: 'peer_federation_broker',
      peerName: peer.name,
      origin: peer.origin,
      endpoint: peer.endpoint,
      scopes: peer.scopes,
      payloadPreview: {
        oaw_profile: '0.3',
        action: 'policy_probe',
        include_byok_credentials: false,
      },
      timestamp: new Date().toLocaleTimeString('en-US', {
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
    });
  };

  return (
    <div className="min-h-screen bg-[#0B1020] text-slate-100 flex flex-col">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenByok={() => setByokDrawerOpen(true)}
        byokActive={isByokActive(byokConfig)}
      />

      <main className="flex-1 max-w-[1400px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {activeTab === 'workbench' && (
          <ExecutionWorkbench
            network={artifacts.network}
            byokConfig={byokConfig}
            isRunning={isRunning}
            activeAgent={activeAgent}
            activeEdge={activeEdge}
            traceSteps={traceSteps}
            result={result}
            runError={runError}
            onRunQuery={handleRunQuery}
            onOpenByok={() => setByokDrawerOpen(true)}
          />
        )}

        {activeTab === 'explorer' && (
          <GrantExplorer onSimulateRubricInWorkbench={handleSimulateRubricFromExplorer} />
        )}

        {activeTab === 'inspector' && (
          <ManifestInspector
            artifacts={artifacts}
            sessionAllowlist={sessionAllowlist}
            firewallLogs={firewallLogs}
            onRevokeOrigin={(origin) =>
              updateSessionAllowlist(sessionAllowlistRef.current.filter((item) => item !== origin))
            }
            onClearAllowlist={() => updateSessionAllowlist([])}
            onTestPeerConsent={handleTestPeerGateFromInspector}
          />
        )}
      </main>

      <footer className="border-t border-[#1F2A44] bg-[#0B1020]">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
          <span>
            OpenGrant Mesh · Open Agentic Web MVP Profile 0.3 Reference Application
          </span>
          <div className="flex items-center gap-4 font-mono">
            <a
              href={OAW_ARTIFACT_PATHS.manifest}
              target="_blank"
              rel="noreferrer"
              className="hover:text-slate-200 transition-colors"
            >
              /agent-manifest.json
            </a>
            <a
              href={OAW_ARTIFACT_PATHS.network}
              target="_blank"
              rel="noreferrer"
              className="hover:text-slate-200 transition-colors"
            >
              /grant_mesh.network.json
            </a>
            <a
              href={OAW_ARTIFACT_PATHS.links}
              target="_blank"
              rel="noreferrer"
              className="hover:text-slate-200 transition-colors"
            >
              /links.json
            </a>
          </div>
        </div>
      </footer>

      <ByokDrawer
        open={byokDrawerOpen}
        config={byokConfig}
        onClose={() => setByokDrawerOpen(false)}
        onSave={handleSaveByok}
        onClear={handleClearByok}
      />

      <PeerConsentModal request={pendingConsent} onDecide={handleConsentDecision} />

      {pendingActionConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="irreversible-action-title"
        >
          <div className="w-full max-w-md rounded-xl border border-amber-500/40 bg-[#131A2E] p-6 shadow-2xl space-y-4">
            <h2 id="irreversible-action-title" className="font-display text-base font-semibold text-white">
              Confirm Irreversible Action: {pendingActionConfirm.actionName}
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              The agent requested to execute <code className="font-mono text-amber-300">{pendingActionConfirm.actionName}</code>.
              Review the arguments below before allowing this operation.
            </p>
            <pre className="rounded-lg border border-[#1F2A44] bg-[#0B1020] p-3 text-xs font-mono text-slate-200 overflow-x-auto max-h-40">
              {JSON.stringify(pendingActionConfirm.args, null, 2)}
            </pre>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => handleActionConfirmDecision(false)}
                className="px-4 py-2 rounded-lg border border-[#263354] text-xs font-medium text-slate-300 hover:text-white hover:bg-[#18223B] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleActionConfirmDecision(true)}
                className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-xs font-medium text-white cursor-pointer"
              >
                Allow
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
