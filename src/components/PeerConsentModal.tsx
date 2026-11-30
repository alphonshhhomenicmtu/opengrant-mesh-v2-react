import { ShieldAlert, ShieldCheck, ShieldOff } from 'lucide-react';
import type { ConsentDecision, PeerConsentRequest } from '../types/mesh';
import { JsonViewer } from './JsonViewer';

interface PeerConsentModalProps {
  request: PeerConsentRequest | null;
  onDecide: (decision: ConsentDecision) => void;
}

export function PeerConsentModal({ request, onDecide }: PeerConsentModalProps) {
  if (!request) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="peer-consent-title"
    >
      <div className="w-full max-w-xl rounded-xl border border-amber-500/40 bg-[#131A2E] shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#1F2A44] flex items-start gap-3 bg-[#18223B]">
          <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <h2 id="peer-consent-title" className="font-display text-base font-semibold text-white">
              Peer-Origin Consent Required (Fail-Closed)
            </h2>
            <p className="text-xs text-slate-300 mt-1">
              Agent <code className="font-mono text-indigo-300">{request.requestingAgent}</code>{' '}
              requested permission to simulate discovery for an external peer origin. Execution is paused until you
              approve or deny.
            </p>
          </div>
        </div>

        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg border border-[#1F2A44] bg-[#0B1020] p-3">
              <div className="text-slate-400">Peer Directory</div>
              <div className="text-slate-100 font-medium mt-1">{request.peerName}</div>
            </div>
            <div className="rounded-lg border border-[#1F2A44] bg-[#0B1020] p-3">
              <div className="text-slate-400">Target Origin</div>
              <div className="font-mono text-amber-300 mt-1 break-all">{request.origin}</div>
            </div>
            <div className="rounded-lg border border-[#1F2A44] bg-[#0B1020] p-3">
              <div className="text-slate-400">Endpoint Path</div>
              <div className="font-mono text-slate-200 mt-1 break-all">{request.endpoint}</div>
            </div>
            <div className="rounded-lg border border-[#1F2A44] bg-[#0B1020] p-3">
              <div className="text-slate-400">Requested Scopes</div>
              <div className="font-mono text-indigo-300 mt-1">{request.scopes.join(', ')}</div>
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-300 mb-2">
              Outbound Payload Inspection (Zero PII · Zero BYOK Credentials)
            </div>
            <JsonViewer data={request.payloadPreview} maxHeightClass="max-h-40" />
          </div>
        </div>

        <div className="px-6 py-4 border-t border-[#1F2A44] bg-[#0D1326] flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onDecide('deny')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-rose-500/50 bg-rose-500/15 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ShieldOff className="w-4 h-4" />
            <span>Deny</span>
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onDecide('allow-once')}
              className="px-4 py-2 rounded-lg border border-[#2A3759] bg-[#131A2E] text-xs font-medium text-slate-100 hover:border-indigo-400/60 hover:bg-[#18223B] transition-colors cursor-pointer whitespace-nowrap"
            >
              Allow Once
            </button>
            <button
              type="button"
              onClick={() => onDecide('session-allowlist')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Add to Session Allowlist</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
