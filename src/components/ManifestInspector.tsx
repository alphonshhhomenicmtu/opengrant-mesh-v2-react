import {
  CheckCircle2,
  GlobeLock,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { OAW_ARTIFACT_PATHS, evaluateConformance, type LoadedArtifacts } from '../data/manifests';
import type { FirewallAuditEntry, PeerDirectoryEntry } from '../types/mesh';
import { JsonViewer } from './JsonViewer';

interface ManifestInspectorProps {
  artifacts: LoadedArtifacts;
  sessionAllowlist: string[];
  firewallLogs: FirewallAuditEntry[];
  onRevokeOrigin: (origin: string) => void;
  onClearAllowlist: () => void;
  onTestPeerConsent: (peer: PeerDirectoryEntry) => void;
}

type ArtifactTab = 'manifest' | 'network' | 'links';

export function ManifestInspector({
  artifacts,
  sessionAllowlist,
  firewallLogs,
  onRevokeOrigin,
  onClearAllowlist,
  onTestPeerConsent,
}: ManifestInspectorProps) {
  const [selectedArtifact, setSelectedArtifact] = useState<ArtifactTab>('manifest');

  const conformanceItems = useMemo(() => evaluateConformance(artifacts), [artifacts]);
  const allPassed = conformanceItems.every((c) => c.passed);

  const activeArtifactConfig =
    selectedArtifact === 'manifest'
      ? {
          filename: 'agent-manifest.json',
          href: OAW_ARTIFACT_PATHS.manifest,
          data: artifacts.manifest,
        }
      : selectedArtifact === 'network'
        ? {
            filename: 'grant_mesh.network.json',
            href: OAW_ARTIFACT_PATHS.network,
            data: artifacts.network,
          }
        : {
            filename: 'links.json',
            href: OAW_ARTIFACT_PATHS.links,
            data: artifacts.links,
          };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
          Open Agentic Web Profile 0.3 Inspector & Firewall
        </h1>
        <p className="text-sm text-slate-400 mt-1.5 max-w-2xl">
          Inspect live static OAW MVP Profile 0.3 artifacts served from this origin, verify live
          conformance assertions, and audit the fail-closed peer-origin consent firewall.
        </p>
      </div>

      {/* Live Conformance Checklist */}
      <section
        aria-label="OAW Profile 0.3 Conformance Checklist"
        className="rounded-xl border border-[#1F2A44] bg-[#131A2E] overflow-hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-[#1F2A44]">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-100">
              Live Conformance Checklist
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Validated programmatically against{' '}
              {artifacts.loadedFromStaticPublic
                ? 'live static /public artifacts'
                : 'bundled fallback artifacts'}
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md border text-xs font-mono font-medium ${
              allPassed
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                : 'border-rose-500/35 bg-rose-500/10 text-rose-300'
            }`}
          >
            {allPassed ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>5/5 Checks Passed · Profile 0.3</span>
              </>
            ) : (
              <>
                <XCircle className="w-3.5 h-3.5" />
                <span>Conformance Attention Needed</span>
              </>
            )}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 divide-y md:divide-y-0 md:divide-x divide-[#1F2A44]">
          {conformanceItems.map((item) => (
            <div key={item.id} className="p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold">
                {item.passed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                )}
                <span className="text-slate-100">{item.label}</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Main Split: Artifacts JSON Viewer (Left) | Peer Firewall & Policy Log (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Static OAW Artifacts Viewer */}
        <section
          aria-label="OAW static JSON artifacts"
          className="lg:col-span-7 rounded-xl border border-[#1F2A44] bg-[#131A2E] p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-sm font-semibold text-slate-100">
              Published Profile 0.3 Artifacts
            </h2>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B1020] border border-[#1F2A44] overflow-x-auto">
              {(
                [
                  { id: 'manifest', label: 'agent-manifest.json' },
                  { id: 'network', label: 'grant_mesh.network.json' },
                  { id: 'links', label: 'links.json' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSelectedArtifact(tab.id)}
                  className={`px-3 py-1.5 rounded-md font-mono text-xs transition-colors whitespace-nowrap cursor-pointer ${
                    selectedArtifact === tab.id
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <JsonViewer
            data={activeArtifactConfig.data}
            title={`public/${activeArtifactConfig.filename}`}
            rawHref={activeArtifactConfig.href}
            maxHeightClass="max-h-[540px]"
          />
        </section>

        {/* Peer-Origin Firewall & Audit Log */}
        <div className="lg:col-span-5 space-y-6">
          {/* Federated Peers & Consent Trigger */}
          <section
            aria-label="Federated peer origins"
            className="rounded-xl border border-[#1F2A44] bg-[#131A2E] overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-[#1F2A44] flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-100">
                  Peer-Origin Consent Firewall
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Default policy: <span className="font-mono text-amber-300">fail-closed</span>
                </p>
              </div>
              <GlobeLock className="w-4 h-4 text-indigo-400 shrink-0" />
            </div>

            <div className="divide-y divide-[#1F2A44]">
              {artifacts.links.peers.map((peer) => {
                const isAllowlisted = sessionAllowlist.includes(peer.origin);
                return (
                  <div key={peer.peer_id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-100">{peer.name}</div>
                        <div className="font-mono text-[11px] text-indigo-300 break-all mt-0.5">
                          {peer.origin}
                          {peer.endpoint}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 font-mono text-[11px] px-2 py-0.5 rounded border ${
                          isAllowlisted
                            ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                            : 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                        }`}
                      >
                        {isAllowlisted ? 'Allowlisted' : 'Consent Gated'}
                      </span>
                    </div>

                    <p className="text-xs text-slate-400 leading-relaxed">{peer.description}</p>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="font-mono text-[11px] text-slate-500 truncate">
                        Scopes: {peer.scopes.join(', ')}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        {isAllowlisted && (
                          <button
                            type="button"
                            onClick={() => onRevokeOrigin(peer.origin)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-rose-500/40 bg-rose-500/10 text-xs text-rose-300 hover:bg-rose-500/20 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Revoke</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onTestPeerConsent(peer)}
                          className="px-2.5 py-1 rounded-md border border-[#2A3759] bg-[#0B1020] text-xs font-medium text-slate-200 hover:border-indigo-400/60 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Test Gate
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {sessionAllowlist.length > 0 && (
              <div className="px-4 py-3 bg-[#0D1326] border-t border-[#1F2A44] flex items-center justify-between gap-2">
                <span className="text-xs text-slate-400 tabular-nums">
                  {sessionAllowlist.length} origin{sessionAllowlist.length === 1 ? '' : 's'} in
                  session allowlist
                </span>
                <button
                  type="button"
                  onClick={onClearAllowlist}
                  className="text-xs font-medium text-rose-300 hover:text-rose-200 cursor-pointer whitespace-nowrap"
                >
                  Revoke All
                </button>
              </div>
            )}
          </section>

          {/* Live Firewall Audit Log */}
          <section
            aria-label="Live firewall policy log"
            className="rounded-xl border border-[#1F2A44] bg-[#131A2E] overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-[#1F2A44] flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-semibold text-slate-100">
                Policy Audit Log
              </h2>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {firewallLogs.length} {firewallLogs.length === 1 ? 'event' : 'events'}
              </span>
            </div>

            <div className="max-h-72 overflow-y-auto divide-y divide-[#1F2A44]">
              {firewallLogs.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  No peer-origin requests logged yet. Click{' '}
                  <strong className="text-slate-200">Test Gate</strong> above or run the{' '}
                  <strong className="text-slate-200">Query Peer NANDA</strong> demo in the
                  Workbench.
                </div>
              ) : (
                firewallLogs.map((entry) => {
                  const denied = entry.decision === 'deny';
                  const allowlisted =
                    entry.decision === 'session-allowlist' ||
                    entry.decision === 'auto-allowed-session';

                  return (
                    <div key={entry.id} className="p-3.5 space-y-1 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-slate-400 tabular-nums">
                          {entry.timestamp}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-mono text-[11px] font-medium ${
                            denied
                              ? 'text-rose-300'
                              : allowlisted
                                ? 'text-emerald-300'
                                : 'text-amber-300'
                          }`}
                        >
                          {denied ? (
                            <ShieldOff className="w-3 h-3" />
                          ) : allowlisted ? (
                            <ShieldCheck className="w-3 h-3" />
                          ) : (
                            <ShieldAlert className="w-3 h-3" />
                          )}
                          <span>
                            {entry.decision === 'deny'
                              ? 'Denied'
                              : entry.decision === 'allow-once'
                                ? 'Allow Once'
                                : entry.decision === 'session-allowlist'
                                  ? 'Added to Allowlist'
                                  : 'Session Allowlist Hit'}
                          </span>
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-indigo-300 break-all">
                        {entry.origin}
                        {entry.endpoint}
                      </div>
                      <p className="text-slate-400">{entry.reason}</p>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
