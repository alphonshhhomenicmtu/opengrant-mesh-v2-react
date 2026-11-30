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
