import {
  AlertCircle,
  ArrowUpDown,
  CheckCircle2,
  Scale,
  Search,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { COUNTRY_OPTIONS, CURATED_GRANTS, TEAM_TYPE_OPTIONS } from '../data/grants';
import { auditAllGrants, formatUsd } from '../engine/eligibility';
import type {
  ApplicantProfile,
  CountryCode,
  EligibilityStatus,
  KycPreference,
  TeamType,
} from '../types/mesh';

interface GrantExplorerProps {
  onSimulateRubricInWorkbench: (grantId: string, grantName: string) => void;
}

type SortField = 'eligibility' | 'prize_usd' | 'review_weeks' | 'kyc_threshold_usd';

function StatusCell({ status }: { status: EligibilityStatus }) {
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

export function GrantExplorer({ onSimulateRubricInWorkbench }: GrantExplorerProps) {
  const [country, setCountry] = useState<CountryCode>('CN');
  const [teamType, setTeamType] = useState<TeamType>('solo');
  const [kycPreference, setKycPreference] = useState<KycPreference>('standard_ok');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | EligibilityStatus>('all');
  const [sortBy, setSortBy] = useState<SortField>('eligibility');
  const [selectedGrantId, setSelectedGrantId] = useState<string>(CURATED_GRANTS[0].id);

  const profile: ApplicantProfile = useMemo(
    () => ({ country, teamType, kycPreference }),
    [country, teamType, kycPreference]
  );

  const allEvaluations = useMemo(() => auditAllGrants(CURATED_GRANTS, profile), [profile]);

  const counts = useMemo(() => {
    const eligible = allEvaluations.filter((e) => e.status === 'eligible');
    const conditional = allEvaluations.filter((e) => e.status === 'conditional');
    const disqualified = allEvaluations.filter((e) => e.status === 'disqualified');
    const accessiblePoolUsd = [...eligible, ...conditional].reduce(
      (sum, e) => sum + e.grant.prize_usd,
      0
    );
    return {
      eligible: eligible.length,
      conditional: conditional.length,
      disqualified: disqualified.length,
      accessiblePoolUsd,
    };
  }, [allEvaluations]);

  const filteredEvaluations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = allEvaluations.filter((ev) => {
      if (statusFilter !== 'all' && ev.status !== statusFilter) return false;
      if (!q) return true;
      return (
        ev.grant.name.toLowerCase().includes(q) ||
        ev.grant.sponsor.toLowerCase().includes(q) ||
        ev.grant.category.toLowerCase().includes(q) ||
        ev.grant.license_req.toLowerCase().includes(q)
      );
    });

    if (sortBy === 'eligibility') return list;
    return [...list].sort((a, b) => {
      if (sortBy === 'prize_usd') return b.grant.prize_usd - a.grant.prize_usd;
      if (sortBy === 'review_weeks') return a.grant.review_weeks - b.grant.review_weeks;
      return b.grant.kyc_threshold_usd - a.grant.kyc_threshold_usd;
    });
  }, [allEvaluations, searchQuery, statusFilter, sortBy]);

  const selectedEvaluation =
    allEvaluations.find((e) => e.grant.id === selectedGrantId) ?? allEvaluations[0];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
          Grant Explorer & Instant Eligibility Matrix
        </h1>
        <p className="text-sm text-slate-400 mt-1.5 max-w-2xl">
          Configure your applicant jurisdiction, team structure, and KYC tolerance to evaluate 8
          curated developer grant and hackathon verification snapshots with rule citations and links
          to official sponsor terms.
        </p>
      </div>

      {/* Applicant Profile Controls */}
      <section
        aria-label="Applicant eligibility profile"
        className="rounded-xl border border-[#1F2A44] bg-[#131A2E] p-5 space-y-5"
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Country Selector */}
          <div>
            <label htmlFor="matrix-country" className="block text-xs font-medium text-slate-300 mb-1.5">
              Applicant Jurisdiction
            </label>
            <select
              id="matrix-country"
              value={country}
              onChange={(e) => setCountry(e.target.value as CountryCode)}
              className="w-full rounded-lg border border-[#263354] bg-[#0B1020] px-3.5 py-2.5 text-sm text-slate-100 focus:border-indigo-400 focus:outline-none cursor-pointer"
            >
              {COUNTRY_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Team Type Selector */}
          <div>
            <label htmlFor="matrix-team" className="block text-xs font-medium text-slate-300 mb-1.5">
              Team Structure
            </label>
            <select
              id="matrix-team"
              value={teamType}
              onChange={(e) => setTeamType(e.target.value as TeamType)}
              className="w-full rounded-lg border border-[#263354] bg-[#0B1020] px-3.5 py-2.5 text-sm text-slate-100 focus:border-indigo-400 focus:outline-none cursor-pointer"
            >
              {TEAM_TYPE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* KYC Preference Selector */}
          <div>
            <label htmlFor="matrix-kyc" className="block text-xs font-medium text-slate-300 mb-1.5">
              KYC Trigger Preference
            </label>
            <select
              id="matrix-kyc"
              value={kycPreference}
              onChange={(e) => setKycPreference(e.target.value as KycPreference)}
              className="w-full rounded-lg border border-[#263354] bg-[#0B1020] px-3.5 py-2.5 text-sm text-slate-100 focus:border-indigo-400 focus:outline-none cursor-pointer"
            >
              <option value="standard_ok">Standard KYC OK</option>
              <option value="threshold_10k">Prefer KYC triggers at $10,000 or higher</option>
              <option value="no_kyc">Prefer no KYC (flag verification requirements)</option>
            </select>
          </div>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-[#1F2A44]">
          <div>
            <div className="text-xs text-slate-400">Eligible Programs</div>
            <div className="font-mono text-xl font-semibold text-emerald-300 tabular-nums mt-0.5">
              {counts.eligible} / {CURATED_GRANTS.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Conditional (KYC Gate)</div>
            <div className="font-mono text-xl font-semibold text-amber-300 tabular-nums mt-0.5">
              {counts.conditional}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Disqualified</div>
            <div className="font-mono text-xl font-semibold text-rose-300 tabular-nums mt-0.5">
              {counts.disqualified}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Accessible Funding Pool</div>
            <div className="font-mono text-xl font-semibold text-slate-100 tabular-nums mt-0.5">
              {formatUsd(counts.accessiblePoolUsd)}
            </div>
          </div>
        </div>
      </section>

      {/* Filter & Search Toolbar + Table */}
      <section className="rounded-xl border border-[#1F2A44] bg-[#131A2E] overflow-hidden">
        <div className="p-4 border-b border-[#1F2A44] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by grant name, sponsor, license, or track..."
              aria-label="Filter grants"
              className="w-full rounded-lg border border-[#263354] bg-[#0B1020] pl-9 pr-3.5 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Status Filter Segmented Buttons */}
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B1020] border border-[#1F2A44]">
              {(['all', 'eligible', 'conditional', 'disqualified'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer whitespace-nowrap ${
                    statusFilter === status
                      ? 'bg-[#18223B] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>

            {/* Sort Control */}
            <div className="inline-flex items-center gap-1.5 text-xs text-slate-400">
              <ArrowUpDown className="w-3.5 h-3.5" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortField)}
                aria-label="Sort grants"
                className="rounded-lg border border-[#263354] bg-[#0B1020] px-2.5 py-1.5 text-xs text-slate-200 focus:border-indigo-400 focus:outline-none cursor-pointer"
              >
                <option value="eligibility">Sort: Eligibility</option>
                <option value="prize_usd">Sort: Prize Pool (High–Low)</option>
                <option value="review_weeks">Sort: Fastest Review</option>
                <option value="kyc_threshold_usd">Sort: Highest KYC Threshold</option>
              </select>
            </div>
          </div>
        </div>

        {/* High-Density Data Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#0D1326] border-b border-[#1F2A44] text-slate-400">
                <th className="py-3 px-4 font-medium">Program & Sponsor</th>
                <th className="py-3 px-3 font-medium">Status</th>
                <th className="py-3 px-3 font-medium text-right">Prize USD</th>
                <th className="py-3 px-3 font-medium text-right">KYC Threshold</th>
                <th className="py-3 px-3 font-medium text-right">Review</th>
                <th className="py-3 px-3 font-medium">License</th>
                <th className="py-3 px-4 font-medium">Primary Citation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F2A44]">
              {filteredEvaluations.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    No grant programs match the current filter criteria.{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setStatusFilter('all');
                      }}
                      className="text-indigo-300 underline cursor-pointer ml-1"
                    >
                      Reset filters
                    </button>
                  </td>
                </tr>
              ) : (
                filteredEvaluations.map((ev) => {
                  const isSelected = ev.grant.id === selectedEvaluation.grant.id;
                  return (
                    <tr
                      key={ev.grant.id}
                      onClick={() => setSelectedGrantId(ev.grant.id)}
                      className={`transition-colors cursor-pointer ${
                        isSelected ? 'bg-[#1A2444]' : 'hover:bg-[#162038]'
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-100 whitespace-nowrap">
                          {ev.grant.name}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 whitespace-nowrap">
                          {ev.grant.sponsor} · {ev.grant.submission_type}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <StatusCell status={ev.status} />
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-100 text-right tabular-nums whitespace-nowrap">
                        {formatUsd(ev.grant.prize_usd)}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-300 text-right tabular-nums whitespace-nowrap">
                        {formatUsd(ev.grant.kyc_threshold_usd)}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-300 text-right tabular-nums whitespace-nowrap">
                        {ev.grant.review_weeks}w
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-300 whitespace-nowrap">
                        {ev.grant.license_req}
                      </td>
                      <td className="py-3 px-4 text-slate-300 min-w-[230px] leading-relaxed">
                        {ev.reasons[0]}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Selected Grant Dossier Inspector */}
      {selectedEvaluation && (
        <section
          aria-label="Selected grant dossier"
          className="rounded-xl border border-[#1F2A44] bg-[#131A2E] p-5 space-y-5"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#1F2A44]">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="font-display text-lg font-semibold text-white">
                  {selectedEvaluation.grant.name}
                </h2>
                <StatusCell status={selectedEvaluation.status} />
              </div>
              <p className="text-xs text-slate-400 mt-1">
                {selectedEvaluation.grant.sponsor} · {selectedEvaluation.grant.category} ·{' '}
                {selectedEvaluation.grant.student_only ? 'Student-only gate' : 'Open to non-students'}
              </p>
            </div>

            <button
              type="button"
              onClick={() =>
                onSimulateRubricInWorkbench(
                  selectedEvaluation.grant.id,
                  selectedEvaluation.grant.name
                )
              }
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Scale className="w-4 h-4" />
              <span>Simulate Rubric in Workbench</span>
            </button>
          </div>

          <p className="text-sm text-slate-300 leading-relaxed">
            {selectedEvaluation.grant.summary}
          </p>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Exact Eligibility Citations */}
            <div className="space-y-2.5">
              <h3 className="font-display text-xs font-semibold text-slate-200">
                Audit Rule Citations ({country} · {teamType})
              </h3>
              <dl className="divide-y divide-[#1F2A44] rounded-lg border border-[#1F2A44] bg-[#0B1020] text-xs">
                <div className="p-3 flex flex-col sm:flex-row sm:justify-between gap-1">
                  <dt className="text-slate-400 font-medium">Jurisdiction</dt>
                  <dd className="text-slate-200 sm:text-right font-mono">
                    {selectedEvaluation.citations.jurisdiction}
                  </dd>
                </div>
                <div className="p-3 flex flex-col sm:flex-row sm:justify-between gap-1">
                  <dt className="text-slate-400 font-medium">KYC Threshold</dt>
                  <dd className="text-slate-200 sm:text-right font-mono">
                    {selectedEvaluation.citations.kyc}
                  </dd>
                </div>
                <div className="p-3 flex flex-col sm:flex-row sm:justify-between gap-1">
                  <dt className="text-slate-400 font-medium">Team Gate</dt>
                  <dd className="text-slate-200 sm:text-right font-mono">
                    {selectedEvaluation.citations.teamGate}
                  </dd>
                </div>
                <div className="p-3 flex flex-col sm:flex-row sm:justify-between gap-1">
                  <dt className="text-slate-400 font-medium">License</dt>
                  <dd className="text-slate-200 sm:text-right font-mono">
                    {selectedEvaluation.citations.license}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Rubric Weights Breakdown */}
            <div className="space-y-2.5">
              <h3 className="font-display text-xs font-semibold text-slate-200">
                Judging Rubric Weights (100% Total)
              </h3>
              <div className="rounded-lg border border-[#1F2A44] bg-[#0B1020] p-4 space-y-3">
                {Object.entries(selectedEvaluation.grant.rubric_weights).map(
                  ([criterion, weight]) => (
                    <div key={criterion} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-200">{criterion}</span>
                        <span className="font-mono text-indigo-300 tabular-nums">{weight}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#18223B] overflow-hidden">
                        <div
                          className="h-full bg-indigo-500 rounded-full"
                          style={{ width: `${weight}%` }}
                        />
                      </div>
                    </div>
                  )
                )}
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
