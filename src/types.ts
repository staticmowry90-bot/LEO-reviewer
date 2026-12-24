export type VerificationTier =
  | 'convicted_decertified'
  | 'substantiated_settled'
  | 'pending_indicted'
  | 'verified_news_public';

export type IncidentCategory =
  | 'violent_excessive_force'
  | 'court_cases_legal'
  | 'oui_dui_arrests'
  | 'domestic_violence'
  | 'other_policy_violations';

export type SourceOrigin =
  | 'official_public_records'
  | 'accountability_databases'
  | 'social_news_video';

export type EmploymentStatus =
  | 'Decertified'
  | 'Terminated'
  | 'Resigned Under Investigation'
  | 'Suspended / Pending'
  | 'Active Duty'
  | 'Retired';

export type CaseStatus =
  | 'Decertified / Revoked'
  | 'Closed / Adjudicated'
  | 'Civil Settlement'
  | 'Pending Trial'
  | 'Under Investigation';

export type RecordDestination = 'local_ledger' | 'community_queue';

export interface SourceLink {
  id: string;
  title: string;
  url: string;
  origin: SourceOrigin;
  publisher?: string;
  datePublished?: string;
  isUserSubmitted?: boolean;
}

export interface IncidentRecord {
  id: string;
  date: string; // YYYY-MM-DD
  year: number;
  category: IncidentCategory;
  title: string;
  summary: string;
  docketNumber?: string;
  caseStatus: CaseStatus;
  verificationTier: VerificationTier;
  dvChargeDetail?: string;
  lautenbergFlag?: boolean;
  sources: SourceLink[];
  isUserSubmitted?: boolean;
}

export interface LinkedDevice {
  id: string;
  deviceName: string;
  platform: 'web' | 'ios' | 'android' | 'mobile_pwa';
  lastSyncedAt: string;
}

export interface OfficerDossier {
  id: string;
  fullName: string;
  badgeNumber: string;
  department: string;
  city: string;
  state: string; // 2-letter postal code, e.g. 'ME'
  zip: string; // 5-digit ZIP
  lat: number;
  lng: number;
  employmentStatus: EmploymentStatus;
  postAgency?: string;
  incidents: IncidentRecord[];
  isUserSubmitted?: boolean;
  destination?: RecordDestination;
  submittedAt?: string;
}

export type IceReportType = 'Raid' | 'Checkpoint' | 'Sighting' | 'Transport';

export interface IceActivityReport {
  id: string;
  type: IceReportType;
  city: string;
  state: string;
  zip: string;
  lat: number;
  lng: number;
  timestamp: string; // ISO string
  summary: string;
  sourceUrl?: string;
  corroborations: number;
  disputes: number;
  isUserSubmitted?: boolean;
}

export type IceDivision =
  | 'ICE ERO'
  | 'ICE HSI'
  | 'DHS / Detention Contractor'
  | 'ICE OPLA / Joint Task Force';

export type IceMisconductCategory =
  | 'detention_abuse_medical'
  | 'excessive_force_raids'
  | 'wrongful_detention_citizens'
  | 'agent_criminal_misconduct'
  | 'oversight_news_foia';

export interface IceMisconductRecord {
  id: string;
  title: string;
  division: IceDivision;
  facilityOrUnit: string;
  city: string;
  state: string;
  zip: string;
  lat: number;
  lng: number;
  date: string; // YYYY-MM-DD
  year: number;
  category: IceMisconductCategory;
  verificationTier: VerificationTier;
  caseStatus: CaseStatus;
  docketOrReportNumber?: string;
  summary: string;
  sources: SourceLink[];
  isUserSubmitted?: boolean;
  submittedAt?: string;
}

export const ICE_MISCONDUCT_CATEGORIES: Record<
  IceMisconductCategory,
  { label: string; shortLabel: string }
> = {
  detention_abuse_medical: {
    label: 'Detention Abuse & Medical Neglect',
    shortLabel: 'Detention Abuse',
  },
  excessive_force_raids: {
    label: 'Excessive Force & Warrantless Raids',
    shortLabel: 'Force / Raids',
  },
  wrongful_detention_citizens: {
    label: 'Wrongful Detention (U.S. Citizens / Legal Residents)',
    shortLabel: 'Wrongful Detention',
  },
  agent_criminal_misconduct: {
    label: 'Agent Criminal Charges, Bribery & Abuse',
    shortLabel: 'Agent Criminal',
  },
  oversight_news_foia: {
    label: 'DHS OIG / CRCL Audits & Investigative News',
    shortLabel: 'OIG / News Reports',
  },
};

export interface StateMetadata {
  code: string;
  name: string;
  capital: string;
  majorCity: string;
  zipSample: string;
  lat: number;
  lng: number;
  neighbors: string[];
  postAgencyName: string;
  postPortalUrl: string;
  judicialPortalUrl: string;
  subreddit: string;
  gridRow: number; // 0-indexed row for 12x8 US tile cartogram
  gridCol: number; // 0-indexed col for 12x8 US tile cartogram
}

export interface LocationFilter {
  mode: 'national' | 'state' | 'zip' | 'city';
  state?: string;
  city?: string;
  zip?: string;
  lat?: number;
  lng?: number;
  label: string;
  expandNeighbors: boolean;
}

export interface ProximityMatch {
  officer: OfficerDossier;
  distanceMiles: number;
  matchTier: 'exact_zip' | 'zip_prefix' | 'same_state' | 'border_state' | 'nearest_national';
  proximityLabel: string;
}

export interface VerificationTierMeta {
  id: VerificationTier;
  rank: number; // 1 = highest
  label: string;
  shortLabel: string;
  description: string;
  badgeClasses: string;
  requiresPresumedInnocentNotice: boolean;
}

export const VERIFICATION_TIERS: Record<VerificationTier, VerificationTierMeta> = {
  convicted_decertified: {
    id: 'convicted_decertified',
    rank: 1,
    label: 'Convicted / Decertified (High Verification)',
    shortLabel: 'Tier 1 · Convicted / Decertified',
    description:
      'Criminal conviction, guilty plea, or official state POST / MCJA certification revocation.',
    badgeClasses:
      'bg-red-50 text-red-900 border-red-200 dark:bg-red-950/60 dark:text-red-200 dark:border-red-800/80',
    requiresPresumedInnocentNotice: false,
  },
  substantiated_settled: {
    id: 'substantiated_settled',
    rank: 2,
    label: 'Substantiated / Settled (Verified Record)',
    shortLabel: 'Tier 2 · Substantiated / Settled',
    description:
      'Sustained internal affairs finding, civil lawsuit settlement, or official FOIA / FOAA release.',
    badgeClasses:
      'bg-blue-50 text-blue-950 border-blue-200 dark:bg-blue-950/60 dark:text-blue-200 dark:border-blue-800/80',
    requiresPresumedInnocentNotice: false,
  },
  pending_indicted: {
    id: 'pending_indicted',
    rank: 3,
    label: 'Pending Charges / Indicted',
    shortLabel: 'Tier 3 · Pending Charges / Indicted',
    description:
      'Active court docket, grand jury indictment, or arrest record awaiting legal disposition.',
    badgeClasses:
      'bg-amber-50 text-amber-950 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-700/80',
    requiresPresumedInnocentNotice: true,
  },
  verified_news_public: {
    id: 'verified_news_public',
    rank: 4,
    label: 'Verified News / Public Accusation',
    shortLabel: 'Tier 4 · Verified News / Public Report',
    description:
      'Two or more reputable news reports, public bodycam/bystander video, or formal civilian complaint under review.',
    badgeClasses:
      'bg-slate-100 text-slate-800 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
    requiresPresumedInnocentNotice: false,
  },
};

export const INCIDENT_CATEGORIES: Record<IncidentCategory, { label: string; shortLabel: string }> = {
  violent_excessive_force: {
    label: 'Violent Offenses / Excessive Force',
    shortLabel: 'Excessive Force',
  },
  court_cases_legal: {
    label: 'Court Cases & Legal Outcomes',
    shortLabel: 'Court Cases',
  },
  oui_dui_arrests: {
    label: 'OUI / DUI Arrests',
    shortLabel: 'OUI / DUI',
  },
  domestic_violence: {
    label: 'Domestic Violence Reports',
    shortLabel: 'Domestic Violence',
  },
  other_policy_violations: {
    label: 'Other Policy Violations',
    shortLabel: 'Policy Violations',
  },
};

export const SOURCE_ORIGINS: Record<SourceOrigin, { label: string; subtitle: string }> = {
  official_public_records: {
    label: 'Official Public Records & Court Dockets',
    subtitle: 'FOIA / FOAA releases, state POST / MCJA decertification filings, PACER & court dockets',
  },
  accountability_databases: {
    label: 'Existing Accountability Databases',
    subtitle: 'OpenOversight, Brady / Giglio List, CopCheck, USA TODAY NDI',
  },
  social_news_video: {
    label: 'Social Media, News & Video Evidence',
    subtitle: 'YouTube bodycam / bystander video, Reddit threads, investigative journalism',
  },
};
