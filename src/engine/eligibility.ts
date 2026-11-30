import type {
  ApplicantProfile,
  EligibilityEvaluation,
  EligibilityStatus,
  GrantComparison,
  GrantProgram,
} from '../types/mesh';

export function formatUsd(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function evaluateGrantEligibility(
  grant: GrantProgram,
  profile: ApplicantProfile
): EligibilityEvaluation {
  const reasons: string[] = [];
  let status: EligibilityStatus = 'eligible';

  // 1. Jurisdiction exclusion check
  const isExcludedCountry =
    profile.country !== 'GLOBAL' && grant.jurisdiction_exclusions.includes(profile.country);

  const jurisdictionCitation = isExcludedCountry
    ? `Jurisdiction excluded: ${profile.country} is listed in [${grant.jurisdiction_exclusions.join(', ')}]`
    : `Jurisdiction permitted: ${profile.country} not in excluded list [${grant.jurisdiction_exclusions.join(', ')}]`;

  if (isExcludedCountry) {
    status = 'disqualified';
    reasons.push(jurisdictionCitation);
  }

  // 2. Student-only & Team type gate check
  let teamGateCitation = `Team type "${profile.teamType}" permitted`;
  if (grant.student_only && profile.teamType !== 'student') {
    status = 'disqualified';
    teamGateCitation = `Student-only program gate: requires verified academic enrollment (applicant is ${profile.teamType})`;
    reasons.push(teamGateCitation);
  } else if (!grant.allowed_teams.includes(profile.teamType)) {
    status = 'disqualified';
    teamGateCitation = `Team gate mismatch: only [${grant.allowed_teams.join(', ')}] accepted`;
    reasons.push(teamGateCitation);
  }

  // 3. KYC threshold check
  let kycCitation = `KYC threshold at ${formatUsd(grant.kyc_threshold_usd)} (standard KYC accepted)`;

  if (profile.maxKycThresholdUsd !== undefined) {
    if (grant.kyc_threshold_usd > profile.maxKycThresholdUsd) {
      if (status !== 'disqualified') {
        status = 'conditional';
      }
      kycCitation = `KYC threshold ${formatUsd(grant.kyc_threshold_usd)} exceeds requested ${formatUsd(profile.maxKycThresholdUsd)} filter`;
      reasons.push(kycCitation);
    } else {
      kycCitation = `KYC threshold ${formatUsd(grant.kyc_threshold_usd)} is within ${formatUsd(profile.maxKycThresholdUsd)} cap`;
    }
  } else if (profile.kycPreference === 'no_kyc') {
    if (grant.kyc_threshold_usd <= 5000) {
      if (status !== 'disqualified') {
        status = 'conditional';
      }
      kycCitation = `Strict KYC triggers early at ${formatUsd(grant.kyc_threshold_usd)} (conflicts with No-KYC preference)`;
      reasons.push(kycCitation);
    } else {
      if (status !== 'disqualified') {
        status = 'conditional';
      }
      kycCitation = `No KYC required below ${formatUsd(grant.kyc_threshold_usd)}; identity verification triggers for larger payouts`;
      reasons.push(kycCitation);
    }
  } else if (profile.kycPreference === 'threshold_10k') {
    if (grant.kyc_threshold_usd < 10000) {
      if (status !== 'disqualified') {
        status = 'conditional';
      }
      kycCitation = `KYC triggers at ${formatUsd(grant.kyc_threshold_usd)} (below $10,000 preference)`;
      reasons.push(kycCitation);
    } else {
      kycCitation = `KYC threshold ${formatUsd(grant.kyc_threshold_usd)} meets >= $10,000 threshold preference`;
    }
  }

  const licenseCitation = `Requires ${grant.license_req}`;

  if (reasons.length === 0) {
    reasons.push(
      `Cleared for ${profile.country} ${profile.teamType} applicants · ${kycCitation} · ${licenseCitation}`
    );
  }

  return {
    grant,
    status,
    reasons,
    citations: {
      jurisdiction: jurisdictionCitation,
      kyc: kycCitation,
      teamGate: teamGateCitation,
      license: licenseCitation,
    },
  };
}

export function auditAllGrants(
  grants: GrantProgram[],
  profile: ApplicantProfile
): EligibilityEvaluation[] {
  const rank: Record<EligibilityStatus, number> = {
    eligible: 0,
    conditional: 1,
    disqualified: 2,
  };

  return grants
    .map((grant) => evaluateGrantEligibility(grant, profile))
    .sort((a, b) => {
      const statusDiff = rank[a.status] - rank[b.status];
      if (statusDiff !== 0) return statusDiff;
      return b.grant.prize_usd - a.grant.prize_usd;
    });
}

export function compareGrantPrograms(
  grantA: GrantProgram,
  grantB: GrantProgram
): GrantComparison {
  const metrics: GrantComparison['metrics'] = [
    {
      label: 'Max Award / Pool',
      valueA: formatUsd(grantA.prize_usd),
      valueB: formatUsd(grantB.prize_usd),
      advantage:
        grantA.prize_usd === grantB.prize_usd
          ? 'tie'
          : grantA.prize_usd > grantB.prize_usd
            ? 'A'
            : 'B',
    },
    {
      label: 'Review Turnaround',
      valueA: `${grantA.review_weeks} weeks`,
      valueB: `${grantB.review_weeks} weeks`,
      advantage:
        grantA.review_weeks === grantB.review_weeks
          ? 'tie'
          : grantA.review_weeks < grantB.review_weeks
            ? 'A'
            : 'B',
    },
    {
      label: 'KYC Trigger Threshold',
      valueA: formatUsd(grantA.kyc_threshold_usd),
      valueB: formatUsd(grantB.kyc_threshold_usd),
      advantage:
        grantA.kyc_threshold_usd === grantB.kyc_threshold_usd
          ? 'tie'
          : grantA.kyc_threshold_usd > grantB.kyc_threshold_usd
            ? 'A'
            : 'B',
    },
    {
      label: 'Jurisdiction Exclusions',
      valueA: `${grantA.jurisdiction_exclusions.length} regions (${grantA.jurisdiction_exclusions.includes('CN') ? 'Excludes CN' : 'CN OK'})`,
      valueB: `${grantB.jurisdiction_exclusions.length} regions (${grantB.jurisdiction_exclusions.includes('CN') ? 'Excludes CN' : 'CN OK'})`,
      advantage:
        grantA.jurisdiction_exclusions.length === grantB.jurisdiction_exclusions.length
          ? 'tie'
          : grantA.jurisdiction_exclusions.length < grantB.jurisdiction_exclusions.length
            ? 'A'
            : 'B',
    },
    {
      label: 'License Requirement',
      valueA: grantA.license_req,
      valueB: grantB.license_req,
      advantage: 'tie',
    },
    {
      label: 'Top Rubric Criterion',
      valueA: getTopCriterion(grantA),
      valueB: getTopCriterion(grantB),
      advantage: 'tie',
    },
  ];

  const fasterGrant = grantA.review_weeks <= grantB.review_weeks ? grantA : grantB;
  const largerGrant = grantA.prize_usd >= grantB.prize_usd ? grantA : grantB;
  const higherKycBuffer =
    grantA.kyc_threshold_usd >= grantB.kyc_threshold_usd ? grantA : grantB;

  const summaryRecommendation =
    fasterGrant.id === largerGrant.id
      ? `${fasterGrant.name} leads on both ceiling (${formatUsd(fasterGrant.prize_usd)}) and review speed (${fasterGrant.review_weeks}w).`
      : `Choose ${fasterGrant.name} for faster turnaround (${fasterGrant.review_weeks}w vs ${fasterGrant.id === grantA.id ? grantB.review_weeks : grantA.review_weeks}w) and ${higherKycBuffer.name} for a higher pre-KYC runway (${formatUsd(higherKycBuffer.kyc_threshold_usd)}), or target ${largerGrant.name} when scoping a larger milestone budget (${formatUsd(largerGrant.prize_usd)}).`;

  return {
    grantA,
    grantB,
    metrics,
    summaryRecommendation,
  };
}

function getTopCriterion(grant: GrantProgram): string {
  const entries = Object.entries(grant.rubric_weights).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) return 'N/A';
  return `${entries[0][0]} (${entries[0][1]}%)`;
}
