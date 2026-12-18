import { AlertTriangle, CheckCircle2, Eye, EyeOff, KeyRound, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  BYOK_PRESETS,
  getEndpointHostLabel,
  isByokActive,
  validateEndpointUrl,
} from '../engine/byok';
import type { ByokConfig } from '../types/mesh';

interface ByokDrawerProps {
  open: boolean;
  config: ByokConfig;
  onClose: () => void;
  onSave: (next: ByokConfig) => void;
  onClear: () => void;
}

export function ByokDrawer({ open, config, onClose, onSave, onClear }: ByokDrawerProps) {
  const [draft, setDraft] = useState<ByokConfig>(config);
  const [showKey, setShowKey] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedFeedback, setSavedFeedback] = useState(false);

  useEffect(() => {
    setDraft(config);
    setErrorMsg(null);
    setSavedFeedback(false);
  }, [config, open]);

  if (!open) return null;

  const active = isByokActive(config);

  const handlePresetChange = (preset: ByokConfig['preset']) => {
    const info = BYOK_PRESETS[preset];
    setDraft((prev) => ({
      ...prev,
      preset,
      baseUrl: preset === 'custom' ? prev.baseUrl : info.baseUrl,
      model: info.defaultModel,
    }));
    setErrorMsg(null);
  };

  const handleSave = () => {
    if (draft.apiKey.trim()) {
      const check = validateEndpointUrl(draft.baseUrl);
      if (!check.valid) {
        setErrorMsg(check.reason ?? 'Invalid endpoint URL.');
        return;
      }
    }
    setErrorMsg(null);
    onSave({
      ...draft,
      baseUrl: draft.baseUrl.trim(),
      model: draft.model.trim() || BYOK_PRESETS[draft.preset].defaultModel,
      apiKey: draft.apiKey.trim(),
    });
    setSavedFeedback(true);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="byok-drawer-title"
    >
      <div className="w-full max-w-md bg-[#131A2E] border-l border-[#1F2A44] h-full flex flex-col shadow-2xl">
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[#1F2A44]">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-4 h-4 text-indigo-400 shrink-0" />
            <h2 id="byok-drawer-title" className="font-display text-base font-semibold text-white">
              BYOK LLM Router
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close BYOK drawer"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-[#18223B] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Active Runtime Status */}
          <div className="rounded-lg border border-[#1F2A44] bg-[#0B1020] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-400">Active Runtime Mode</span>
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-mono font-medium ${
                  active ? 'text-emerald-300' : 'text-indigo-300'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {active ? `BYOK (${getEndpointHostLabel(config.baseUrl)})` : 'Deterministic Local Runtime'}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-2 leading-relaxed">
              OpenGrant Mesh executes all eligibility audits, grant comparisons, and rubric
              simulations deterministically in-browser with zero API key. Adding a BYOK key
              optionally enhances natural-language synthesis via your own endpoint.
            </p>
          </div>

          {/* Security Notice */}
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5 flex gap-3">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-100/90 leading-relaxed">
              <strong className="font-semibold text-amber-200">Session-Only Storage:</strong> Your
              API key is stored strictly in <code className="font-mono">sessionStorage</code> for
              this browser tab. It is never hardcoded, never logged, never saved to{' '}
              <code className="font-mono">localStorage</code>, and never forwarded to federated
              peer origins.
            </div>
          </div>

          {/* Provider Preset Selector */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-2">
              Provider Endpoint Preset
            </label>
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-[#0B1020] border border-[#1F2A44]">
              {(Object.keys(BYOK_PRESETS) as ByokConfig['preset'][]).map((presetKey) => {
                const selected = draft.preset === presetKey;
                return (
                  <button
                    key={presetKey}
                    type="button"
                    onClick={() => handlePresetChange(presetKey)}
                    className={`px-2.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap truncate cursor-pointer ${
                      selected
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {presetKey === 'mozilla-otari'
                      ? 'Mozilla Otari'
                      : presetKey === 'openai-compatible'
                        ? 'OpenAI'
                        : 'Custom'}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Base URL */}
          <div>
            <label htmlFor="byok-base-url" className="block text-xs font-medium text-slate-300 mb-1.5">
              OpenAI-Compatible Base URL
            </label>
            <input
              id="byok-base-url"
              type="url"
              value={draft.baseUrl}
              onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
              placeholder="https://api.otari.ai/api/v1"
              className="w-full rounded-lg border border-[#263354] bg-[#0B1020] px-3.5 py-2.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
            />
          </div>

          {/* Model ID */}
          <div>
            <label htmlFor="byok-model" className="block text-xs font-medium text-slate-300 mb-1.5">
              Model Identifier
            </label>
            <input
              id="byok-model"
              type="text"
              value={draft.model}
              onChange={(e) => setDraft({ ...draft, model: e.target.value })}
              placeholder="otari-default"
              className="w-full rounded-lg border border-[#263354] bg-[#0B1020] px-3.5 py-2.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
            />
          </div>

          {/* API Key */}
          <div>
            <label htmlFor="byok-api-key" className="block text-xs font-medium text-slate-300 mb-1.5">
              API Key (optional · leave blank for Deterministic Local Runtime)
            </label>
            <div className="relative">
              <input
                id="byok-api-key"
                data-agent-check="key"
                type={showKey ? 'text' : 'password'}
                value={draft.apiKey}
                onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                placeholder="sk-... or otari_..."
                autoComplete="off"
                spellCheck={false}
                className="w-full rounded-lg border border-[#263354] bg-[#0B1020] pl-3.5 pr-10 py-2.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowKey((s) => !s)}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {errorMsg && (
            <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
              {errorMsg}
            </p>
          )}

          {savedFeedback && (
            <p className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-3 py-2">
              Router configuration saved to sessionStorage for this tab.
            </p>
          )}
        </div>

        <div className="px-6 py-4 border-t border-[#1F2A44] flex items-center justify-between gap-3 bg-[#0D1326]">
          <button
            type="button"
            onClick={() => {
              onClear();
              setErrorMsg(null);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs font-medium text-rose-300 hover:bg-rose-500/20 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear Key</span>
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[#263354] text-xs font-medium text-slate-300 hover:text-white hover:bg-[#18223B] transition-colors cursor-pointer whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="button"
              data-agent-check="key-save"
              onClick={handleSave}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              Save to Session
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
