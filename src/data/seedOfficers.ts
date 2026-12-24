import { MAINE_SEED_OFFICERS } from './maineOfficers';
import { NATIONAL_SEED_OFFICERS } from './nationalOfficers';
import { OfficerDossier, SourceOrigin, VERIFICATION_TIERS, VerificationTier } from '../types';

export const SEED_OFFICERS: OfficerDossier[] = [
  ...MAINE_SEED_OFFICERS,
  ...NATIONAL_SEED_OFFICERS,
];

export function getHighestVerificationTier(officer: OfficerDossier): VerificationTier {
  if (!officer.incidents.length) return 'verified_news_public';
  let best: VerificationTier = 'verified_news_public';
  let bestRank = VERIFICATION_TIERS[best].rank;
  for (const inc of officer.incidents) {
    const rank = VERIFICATION_TIERS[inc.verificationTier].rank;
    if (rank < bestRank) {
      bestRank = rank;
      best = inc.verificationTier;
    }
  }
  return best;
}

export function hasPendingIndictedIncident(officer: OfficerDossier): boolean {
  return officer.incidents.some((i) => i.verificationTier === 'pending_indicted');
}

export function hasDomesticViolenceIncident(officer: OfficerDossier): boolean {
  return officer.incidents.some((i) => i.category === 'domestic_violence');
}

export function getSourceOriginCounts(officer: OfficerDossier): Record<SourceOrigin, number> {
  const counts: Record<SourceOrigin, number> = {
    official_public_records: 0,
    accountability_databases: 0,
    social_news_video: 0,
  };
  for (const inc of officer.incidents) {
    for (const src of inc.sources) {
      counts[src.origin] = (counts[src.origin] || 0) + 1;
    }
  }
  return counts;
}
