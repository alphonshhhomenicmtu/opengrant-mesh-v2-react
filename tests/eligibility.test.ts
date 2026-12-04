import { describe, expect, it } from 'vitest';
import { CURATED_GRANTS } from '../src/data/grants';
import { auditAllGrants, compareGrantPrograms, evaluateGrantEligibility } from '../src/engine/eligibility';
import { simulateGrantRubric } from '../src/engine/rubric';
import type { ApplicantProfile, GrantProgram } from '../src/types/mesh';

const profile: ApplicantProfile = { country: 'CN', teamType: 'solo', kycPreference: 'standard_ok' };
const grant: GrantProgram = {
  ...CURATED_GRANTS[0],
  jurisdiction_exclusions: [],
  student_only: false,
  allowed_teams: ['solo'],
  kyc_threshold_usd: 10_000,
};

describe('eligibility rules', () => {
  it('keeps hard exclusions disqualified when KYC also triggers a condition', () => {
    const evaluation = evaluateGrantEligibility({
      ...grant, jurisdiction_exclusions: ['CN'], student_only: true, kyc_threshold_usd: 500,
    }, { ...profile, kycPreference: 'threshold_10k' });

    expect(evaluation.status).toBe('disqualified');
    expect(evaluation.reasons).toEqual([
      expect.stringContaining('Jurisdiction excluded'),
      expect.stringContaining('Student-only'),
      expect.stringContaining('below $10,000'),
    ]);
    expect(evaluation.citations.license).toContain(grant.license_req);
  });

  it.each([
    [9999, 'conditional'],
    [10000, 'eligible'],
    [10001, 'eligible'],
  ] as const)('handles the minimum buffer at %i USD', (amount, status) => {
    expect(evaluateGrantEligibility({ ...grant, kyc_threshold_usd: amount }, {
      ...profile, kycPreference: 'threshold_10k',
    }).status).toBe(status);
  });

  it.each([
    [9999, 'eligible'],
    [10000, 'eligible'],
    [10001, 'conditional'],
  ] as const)('handles an explicit trigger cap at %i USD', (amount, status) => {
    expect(evaluateGrantEligibility({ ...grant, kyc_threshold_usd: amount }, {
      ...profile, maxKycThresholdUsd: 10_000,
    }).status).toBe(status);
  });

  it('sorts by eligibility and then award amount without altering the catalog', () => {
    const grants = [
      { ...grant, id: 'small', prize_usd: 1000 },
      { ...grant, id: 'excluded', jurisdiction_exclusions: ['CN'], prize_usd: 50_000 },
      { ...grant, id: 'large', prize_usd: 10_000 },
    ];
    expect(auditAllGrants(grants, profile).map(({ grant: item }) => item.id)).toEqual([
      'large', 'small', 'excluded',
    ]);
    expect(grants.map(({ id }) => id)).toEqual(['small', 'excluded', 'large']);
  });

  it('favors the later KYC trigger and the larger award in separate comparison metrics', () => {
    const comparison = compareGrantPrograms(
      { ...grant, id: 'A', kyc_threshold_usd: 5000, prize_usd: 50_000 },
      { ...grant, id: 'B', kyc_threshold_usd: 20_000, prize_usd: 10_000 },
    );
    expect(comparison.metrics).toEqual(expect.arrayContaining([
      { label: 'Max Award / Pool', advantage: 'A', valueA: '$50,000', valueB: '$10,000' },
      { label: 'KYC Trigger Threshold', advantage: 'B', valueA: '$5,000', valueB: '$20,000' },
    ]));
  });

  it('keeps curated catalog rules aligned with official Open Agentic Web and Encode FLUX terms', () => {
    const oaw = CURATED_GRANTS.find((item) => item.id === 'open-agentic-web-challenge');
    const flux = CURATED_GRANTS.find((item) => item.id === 'encode-flux');

    expect(oaw).toBeDefined();
    expect(oaw?.prize_usd).toBe(10_000);
    expect(oaw?.jurisdiction_exclusions).toContain('BR');
    expect(oaw?.url).toBe('https://cognizant-agenticweb.devpost.com/');
    expect(evaluateGrantEligibility(oaw!, { ...profile, country: 'BR' }).status).toBe('disqualified');
    expect(evaluateGrantEligibility(oaw!, { ...profile, country: 'CN' }).status).toBe('eligible');

    expect(flux).toBeDefined();
    expect(flux?.prize_usd).toBe(25_000);
    expect(flux?.jurisdiction_exclusions).not.toContain('CN');
    expect(flux?.url).toBe('https://www.encodeclub.com/programmes/bfl-flux-in-production');
    expect(evaluateGrantEligibility(flux!, { ...profile, country: 'CN' }).status).toBe('eligible');

    for (const item of CURATED_GRANTS) {
      const weightSum = Object.values(item.rubric_weights).reduce((sum, weight) => sum + weight, 0);
      expect(weightSum).toBe(100);
    }
  });
});

describe('rubric scoring', () => {
  it('clamps scores and reports the highest weighted upside', () => {
    const rubricGrant = {
      ...grant,
      rubric_weights: { Impact: 70, Design: 20, Technology: 10 },
    };
    const scores = { Impact: -3, Design: 105, Technology: Number.NaN };
    const result = simulateGrantRubric(rubricGrant, scores);

    expect(result.dimensions.map(({ score }) => score)).toEqual([0, 100, 78]);
    expect(result.totalWeightedScore).toBe(27.8);
    expect(result.topWeakSpot.criterion).toBe('Impact');
    expect(result.actionablePlan.every((item) => !item.includes('+-'))).toBe(true);
    expect(simulateGrantRubric(rubricGrant, scores)).toEqual(result);
  });
});
