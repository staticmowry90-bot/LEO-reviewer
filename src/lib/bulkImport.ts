import { STATES_BY_CODE } from '../data/statesMetadata';
import { resolveZipPlace } from './geo';
import { isValidHttpsUrl } from './storage';
import {
  CaseStatus,
  EmploymentStatus,
  IncidentCategory,
  OfficerDossier,
  RecordDestination,
  SourceOrigin,
  VerificationTier,
} from '../types';

export interface SkippedImportRow {
  rowNumber: number;
  identifier: string;
  reason: string;
}

export interface BulkImportPreview {
  format: 'csv' | 'json' | 'unknown';
  validOfficers: OfficerDossier[];
  skippedRows: SkippedImportRow[];
  parseError?: string;
}

export const SAMPLE_CSV_TEMPLATE = `full_name,badge_number,department,city,state,zip,employment_status,incident_date,incident_category,incident_title,incident_summary,docket_number,case_status,verification_tier,source_origin,source_title,source_url
"Ofc. Samuel R. Pelletier","APD-209","Augusta Police Department","Augusta","ME","04330","Terminated","2024-06-15","violent_excessive_force","Sustained Use-of-Force Policy Violation","FOAA release documented improper restraint technique during downtown arrest; officer terminated following internal review.","AUG-IA-2024-017","Closed / Adjudicated","substantiated_settled","official_public_records","City of Augusta FOAA Disciplinary Letter","https://www.muckrock.com/"
"Deputy Hannah K. Merrill","OXSO-084","Oxford County Sheriff's Office","South Paris","ME","04281","Decertified","2023-11-20","oui_dui_arrests","Off-Duty OUI Conviction & MCJA Revocation","Convicted in Oxford County Unified Criminal Docket of Class D OUI; MCJA Board of Trustees revoked certification in Vassalboro.","OXFCD-CR-2023-00891","Decertified / Revoked","convicted_decertified","official_public_records","MCJA Revocation Docket (Vassalboro)","https://www.maine.gov/dps/mcja/"
"Ofc. David M. Castellano","BPD-MA-7741","Boston Police Department","Boston","MA","02108","Suspended / Pending","2025-01-12","court_cases_legal","Indicted on Evidence Tampering Charges","Suffolk County Grand Jury returned indictment alleging falsified property log entries; suspended pending Superior Court trial.","SUCV-2025-00104","Pending Trial","pending_indicted","social_news_video","Boston Globe Court Docket Report","https://www.bostonglobe.com/"`;

export const SAMPLE_JSON_TEMPLATE = JSON.stringify(
  [
    {
      full_name: 'Ofc. Claire E. Beaulieu',
      badge_number: 'SPD-ME-311',
      department: 'South Portland Police Department',
      city: 'South Portland',
      state: 'ME',
      zip: '04106',
      employment_status: 'Resigned Under Investigation',
      incident_date: '2024-07-08',
      incident_category: 'other_policy_violations',
      incident_title: 'MCJA Administrative Inquiry — Unauthorized Database Queries',
      incident_summary:
        'Resigned during internal audit of unauthorized METRO/NCIC records queries; disclosed via Maine FOAA request.',
      docket_number: 'SPPD-IA-2024-022',
      case_status: 'Closed / Adjudicated',
      verification_tier: 'substantiated_settled',
      source_origin: 'official_public_records',
      source_title: 'Maine FOAA Internal Audit Summary',
      source_url: 'https://www.muckrock.com/',
    },
    {
      full_name: 'Sgt. Robert T. Lindquist',
      badge_number: 'NPD-NH-188',
      department: 'Nashua Police Department',
      city: 'Nashua',
      state: 'NH',
      zip: '03060',
      employment_status: 'Terminated',
      incident_date: '2024-03-04',
      incident_category: 'court_cases_legal',
      incident_title: 'NH Laurie List Disclosure — Sustained Dishonesty',
      incident_summary:
        'Added to New Hampshire Exculpatory Evidence Schedule after sustained untruthfulness finding in suppression hearing.',
      docket_number: 'NH-EES-2024-019',
      case_status: 'Closed / Adjudicated',
      verification_tier: 'substantiated_settled',
      source_origin: 'accountability_databases',
      source_title: 'Brady / Giglio List Entry',
      source_url: 'https://giglio-bradylist.com/',
    },
  ],
  null,
  2
);

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }

  return rows;
}

const VALID_TIERS: VerificationTier[] = [
  'convicted_decertified',
  'substantiated_settled',
  'pending_indicted',
  'verified_news_public',
];

const VALID_CATEGORIES: IncidentCategory[] = [
  'violent_excessive_force',
  'court_cases_legal',
  'oui_dui_arrests',
  'domestic_violence',
  'other_policy_violations',
];

const VALID_ORIGINS: SourceOrigin[] = [
  'official_public_records',
  'accountability_databases',
  'social_news_video',
];

const VALID_EMPLOYMENT: EmploymentStatus[] = [
  'Decertified',
  'Terminated',
  'Resigned Under Investigation',
  'Suspended / Pending',
  'Active Duty',
  'Retired',
];

const VALID_CASE_STATUS: CaseStatus[] = [
  'Decertified / Revoked',
  'Closed / Adjudicated',
  'Civil Settlement',
  'Pending Trial',
  'Under Investigation',
];

function normalizeRecord(
  raw: Record<string, unknown>,
  rowNumber: number,
  destination: RecordDestination
): { officer?: OfficerDossier; skipped?: SkippedImportRow } {
  const get = (keys: string[]): string => {
    for (const k of keys) {
      const val = raw[k];
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        return String(val).trim();
      }
    }
    return '';
  };

  const fullName = get(['full_name', 'fullName', 'officer_name', 'name']);
  const department = get(['department', 'agency']);
  const stateCode = get(['state', 'state_code']).toUpperCase();
  const sourceUrl = get(['source_url', 'sourceUrl', 'url', 'citation_url']);

  const identifier = fullName || department || `Row ${rowNumber}`;

  if (!fullName) {
    return {
      skipped: { rowNumber, identifier, reason: 'Missing required full_name column.' },
    };
  }
  if (!department) {
    return {
      skipped: { rowNumber, identifier, reason: 'Missing required department column.' },
    };
  }
  if (!stateCode || !STATES_BY_CODE[stateCode]) {
    return {
      skipped: {
        rowNumber,
        identifier,
        reason: `Invalid or missing 2-letter U.S. state code ("${stateCode || 'empty'}").`,
      },
    };
  }
  if (!sourceUrl || !isValidHttpsUrl(sourceUrl)) {
    return {
      skipped: {
        rowNumber,
        identifier,
        reason:
          'Strict citation policy: every row requires a valid https:// source_url citation.',
      },
    };
  }

  const stMeta = STATES_BY_CODE[stateCode];
  const rawZip = get(['zip', 'zip_code']).replace(/\D/g, '').slice(0, 5);
  const zip = /^\d{5}$/.test(rawZip) ? rawZip : stMeta.zipSample;
  const resolved = resolveZipPlace(zip);
  const city = get(['city']) || resolved?.city || stMeta.majorCity;

  const rawTier = get(['verification_tier', 'verificationTier', 'tier']) as VerificationTier;
  const verificationTier: VerificationTier = VALID_TIERS.includes(rawTier)
    ? rawTier
    : 'verified_news_public';

  const rawCat = get(['incident_category', 'category']) as IncidentCategory;
  const category: IncidentCategory = VALID_CATEGORIES.includes(rawCat)
    ? rawCat
    : 'other_policy_violations';

  const rawOrigin = get(['source_origin', 'origin']) as SourceOrigin;
  const origin: SourceOrigin = VALID_ORIGINS.includes(rawOrigin)
    ? rawOrigin
    : 'official_public_records';

  const rawEmp = get(['employment_status', 'employmentStatus']) as EmploymentStatus;
  const employmentStatus: EmploymentStatus = VALID_EMPLOYMENT.includes(rawEmp)
    ? rawEmp
    : 'Active Duty';

  const rawCase = get(['case_status', 'caseStatus']) as CaseStatus;
  const caseStatus: CaseStatus = VALID_CASE_STATUS.includes(rawCase)
    ? rawCase
    : verificationTier === 'pending_indicted'
    ? 'Pending Trial'
    : verificationTier === 'convicted_decertified'
    ? 'Decertified / Revoked'
    : 'Under Investigation';

  const rawDate = get(['incident_date', 'date']);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate
    : new Date().toISOString().slice(0, 10);
  const year = parseInt(date.slice(0, 4), 10) || new Date().getFullYear();

  const uid = `imp-${Date.now()}-${rowNumber}-${Math.random().toString(36).slice(2, 6)}`;

  const officer: OfficerDossier = {
    id: uid,
    fullName,
    badgeNumber: get(['badge_number', 'badgeNumber', 'badge']) || 'UNLISTED',
    department,
    city,
    state: stateCode,
    zip,
    lat: resolved?.lat ?? stMeta.lat,
    lng: resolved?.lng ?? stMeta.lng,
    employmentStatus,
    postAgency: stMeta.postAgencyName,
    isUserSubmitted: true,
    destination,
    submittedAt: new Date().toISOString(),
    incidents: [
      {
        id: `${uid}-inc-1`,
        date,
        year,
        category,
        title: get(['incident_title', 'title']) || 'Imported Public Record Entry',
        summary:
          get(['incident_summary', 'summary', 'description']) ||
          'Imported from civic public-record dataset. Inspect attached HTTPS citation for primary documentation.',
        docketNumber: get(['docket_number', 'docketNumber', 'docket']) || undefined,
        caseStatus,
        verificationTier,
        isUserSubmitted: true,
        sources: [
          {
            id: `${uid}-src-1`,
            title: get(['source_title', 'sourceTitle']) || 'Cited Public Record Source',
            url: sourceUrl,
            origin,
            datePublished: date,
            isUserSubmitted: true,
          },
        ],
      },
    ],
  };

  return { officer };
}

export function parseBulkImportInput(
  rawText: string,
  destination: RecordDestination
): BulkImportPreview {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { format: 'unknown', validOfficers: [], skippedRows: [] };
  }

  // Try JSON if starts with [ or {
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const arr = Array.isArray(parsed) ? parsed : [parsed];
      const validOfficers: OfficerDossier[] = [];
      const skippedRows: SkippedImportRow[] = [];

      arr.forEach((item, idx) => {
        if (typeof item !== 'object' || item === null) {
          skippedRows.push({
            rowNumber: idx + 1,
            identifier: `Object #${idx + 1}`,
            reason: 'Entry is not a valid JSON object.',
          });
          return;
        }
        const res = normalizeRecord(item as Record<string, unknown>, idx + 1, destination);
        if (res.officer) validOfficers.push(res.officer);
        if (res.skipped) skippedRows.push(res.skipped);
      });

      return { format: 'json', validOfficers, skippedRows };
    } catch (err) {
      return {
        format: 'json',
        validOfficers: [],
        skippedRows: [],
        parseError: `Invalid JSON syntax: ${(err as Error).message}`,
      };
    }
  }

  // Parse CSV
  const rows = parseCsvRows(trimmed);
  if (rows.length < 2) {
    return {
      format: 'csv',
      validOfficers: [],
      skippedRows: [],
      parseError: 'CSV must contain a header row and at least one data row.',
    };
  }

  const headers = rows[0].map((h) => h.toLowerCase().trim());
  if (!headers.includes('source_url') && !headers.includes('sourceurl') && !headers.includes('url')) {
    return {
      format: 'csv',
      validOfficers: [],
      skippedRows: [],
      parseError: 'CSV header is missing the required "source_url" citation column.',
    };
  }

  const validOfficers: OfficerDossier[] = [];
  const skippedRows: SkippedImportRow[] = [];

  for (let i = 1; i < rows.length; i++) {
    const rowVals = rows[i];
    const obj: Record<string, string> = {};
    headers.forEach((h, colIdx) => {
      obj[h] = rowVals[colIdx] ?? '';
    });
    const res = normalizeRecord(obj, i + 1, destination);
    if (res.officer) validOfficers.push(res.officer);
    if (res.skipped) skippedRows.push(res.skipped);
  }

  return { format: 'csv', validOfficers, skippedRows };
}
