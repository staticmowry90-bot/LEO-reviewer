import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Scale,
  Upload,
  X,
} from 'lucide-react';
import { STATES_BY_CODE, STATES_METADATA } from '../data/statesMetadata';
import {
  parseBulkImportInput,
  SAMPLE_CSV_TEMPLATE,
  SAMPLE_JSON_TEMPLATE,
} from '../lib/bulkImport';
import { resolveZipPlace } from '../lib/geo';
import { getDomainFromUrl, isValidHttpsUrl } from '../lib/storage';
import {
  CaseStatus,
  EmploymentStatus,
  INCIDENT_CATEGORIES,
  IncidentCategory,
  IncidentRecord,
  OfficerDossier,
  RecordDestination,
  SOURCE_ORIGINS,
  SourceLink,
  SourceOrigin,
  VERIFICATION_TIERS,
  VerificationTier,
} from '../types';

export type SubmitModalInitialMode =
  | { tab: 'single'; singleMode: 'new_officer' }
  | { tab: 'single'; singleMode: 'add_incident'; officerId: string }
  | { tab: 'single'; singleMode: 'attach_link'; officerId: string; incidentId?: string }
  | { tab: 'bulk' };

interface SubmitRecordModalProps {
  isOpen: boolean;
  initialMode: SubmitModalInitialMode;
  officers: OfficerDossier[];
  cooldownRemainingSec: number;
  onClose: () => void;
  onCreateOfficer: (officer: OfficerDossier) => void;
  onAppendIncident: (officerId: string, incident: IncidentRecord) => void;
  onAppendLink: (officerId: string, incidentId: string, link: SourceLink) => void;
  onBulkImport: (officers: OfficerDossier[], destination: RecordDestination) => void;
}

const generateChallenge = (): [number, number] => [
  Math.floor(Math.random() * 8) + 2,
  Math.floor(Math.random() * 8) + 2,
];

export const SubmitRecordModal: React.FC<SubmitRecordModalProps> = ({
  isOpen,
  initialMode,
  officers,
  cooldownRemainingSec,
  onClose,
  onCreateOfficer,
  onAppendIncident,
  onAppendLink,
  onBulkImport,
}) => {
  const [tab, setTab] = useState<'single' | 'bulk'>(initialMode.tab);
  const [singleMode, setSingleMode] = useState<'new_officer' | 'add_incident' | 'attach_link'>(
    initialMode.tab === 'single' ? initialMode.singleMode : 'new_officer'
  );

  // Target officer / incident selection
  const [targetOfficerId, setTargetOfficerId] = useState<string>(
    initialMode.tab === 'single' && 'officerId' in initialMode
      ? initialMode.officerId
      : officers[0]?.id || ''
  );
  const [targetIncidentId, setTargetIncidentId] = useState<string>(
    initialMode.tab === 'single' && 'incidentId' in initialMode && initialMode.incidentId
      ? initialMode.incidentId
      : ''
  );

  // New Officer Fields
  const [fullName, setFullName] = useState('');
  const [badgeNumber, setBadgeNumber] = useState('');
  const [department, setDepartment] = useState('');
  const [city, setCity] = useState('');
  const [stateCode, setStateCode] = useState('ME');
  const [zip, setZip] = useState('');
  const [employmentStatus, setEmploymentStatus] = useState<EmploymentStatus>('Active Duty');

  // Incident Fields
  const [incidentDate, setIncidentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [incidentCategory, setIncidentCategory] =
    useState<IncidentCategory>('violent_excessive_force');
  const [incidentTitle, setIncidentTitle] = useState('');
  const [incidentSummary, setIncidentSummary] = useState('');
  const [docketNumber, setDocketNumber] = useState('');
  const [caseStatus, setCaseStatus] = useState<CaseStatus>('Under Investigation');
  const [verificationTier, setVerificationTier] =
    useState<VerificationTier>('substantiated_settled');
  const [dvChargeDetail, setDvChargeDetail] = useState('');
  const [lautenbergFlag, setLautenbergFlag] = useState(false);

  // Source Link Fields
  const [sourceOrigin, setSourceOrigin] = useState<SourceOrigin>('official_public_records');
  const [sourceTitle, setSourceTitle] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');

  // Destination
  const [destination, setDestination] = useState<RecordDestination>('local_ledger');

  // Bulk Import State
  const [bulkRaw, setBulkRaw] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Anti-spam Math Challenge
  const [mathNums, setMathNums] = useState<[number, number]>(generateChallenge);
  const [mathAnswer, setMathAnswer] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setTab(initialMode.tab);
    if (initialMode.tab === 'single') {
      setSingleMode(initialMode.singleMode);
      if ('officerId' in initialMode) {
        setTargetOfficerId(initialMode.officerId);
        const found = officers.find((o) => o.id === initialMode.officerId);
        if ('incidentId' in initialMode && initialMode.incidentId) {
          setTargetIncidentId(initialMode.incidentId);
        } else if (found?.incidents[0]) {
          setTargetIncidentId(found.incidents[0].id);
        }
      }
    }
    setErrorMsg('');
    setSuccessMsg('');
    setMathNums(generateChallenge());
    setMathAnswer('');
  }, [isOpen, initialMode, officers]);

  const selectedOfficer = useMemo(
    () => officers.find((o) => o.id === targetOfficerId),
    [officers, targetOfficerId]
  );

  useEffect(() => {
    if (selectedOfficer && selectedOfficer.incidents.length > 0) {
      const exists = selectedOfficer.incidents.some((i) => i.id === targetIncidentId);
      if (!exists) {
        setTargetIncidentId(selectedOfficer.incidents[0].id);
      }
    }
  }, [selectedOfficer, targetIncidentId]);

  const bulkPreview = useMemo(
    () => parseBulkImportInput(bulkRaw, destination),
    [bulkRaw, destination]
  );

  if (!isOpen) return null;

  const verifyAntiSpam = (): boolean => {
    if (cooldownRemainingSec > 0) {
      setErrorMsg(`Rate-limit cooldown active. Please wait ${cooldownRemainingSec}s before submitting again.`);
      return false;
    }
    if (parseInt(mathAnswer.trim(), 10) !== mathNums[0] + mathNums[1]) {
      setErrorMsg('Anti-spam math verification answer is incorrect.');
      return false;
    }
    return true;
  };

  const handleSingleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!verifyAntiSpam()) return;

    if (!isValidHttpsUrl(sourceUrl)) {
      setErrorMsg('A valid https:// source citation URL is strictly required.');
      return;
    }

    const linkObj: SourceLink = {
      id: `src-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: sourceTitle.trim() || 'Submitted Public Record Link',
      url: sourceUrl.trim(),
      origin: sourceOrigin,
      datePublished: incidentDate || new Date().toISOString().slice(0, 10),
      isUserSubmitted: true,
    };

    if (singleMode === 'attach_link') {
      if (!targetOfficerId || !targetIncidentId) {
        setErrorMsg('Select both an officer and an incident to attach a source link.');
        return;
      }
      onAppendLink(targetOfficerId, targetIncidentId, linkObj);
      setSuccessMsg('Source citation link attached and saved offline.');
      setSourceTitle('');
      setSourceUrl('');
      setMathAnswer('');
      setMathNums(generateChallenge());
      return;
    }

    if (!incidentTitle.trim() || incidentSummary.trim().length < 15) {
      setErrorMsg('Provide an incident headline and factual summary (at least 15 characters).');
      return;
    }

    const parsedYear = parseInt(incidentDate.slice(0, 4), 10) || new Date().getFullYear();
    const incidentObj: IncidentRecord = {
      id: `inc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: incidentDate,
      year: parsedYear,
      category: incidentCategory,
      title: incidentTitle.trim(),
      summary: incidentSummary.trim(),
      docketNumber: docketNumber.trim() || undefined,
      caseStatus,
      verificationTier,
      dvChargeDetail:
        incidentCategory === 'domestic_violence' && dvChargeDetail.trim()
          ? dvChargeDetail.trim()
          : undefined,
      lautenbergFlag: incidentCategory === 'domestic_violence' ? lautenbergFlag : undefined,
      sources: [linkObj],
      isUserSubmitted: true,
    };

    if (singleMode === 'add_incident') {
      if (!targetOfficerId) {
        setErrorMsg('Select an officer dossier to log this incident.');
        return;
      }
      onAppendIncident(targetOfficerId, incidentObj);
      setSuccessMsg('Incident added to officer dossier and persisted locally.');
      setIncidentTitle('');
      setIncidentSummary('');
      setDocketNumber('');
      setDvChargeDetail('');
      setLautenbergFlag(false);
      setSourceTitle('');
      setSourceUrl('');
      setMathAnswer('');
      setMathNums(generateChallenge());
      return;
    }

    // New Officer Dossier
    if (!fullName.trim() || !department.trim() || !city.trim()) {
      setErrorMsg('Officer full name, department, and city are required.');
      return;
    }
    const cleanZip = zip.trim();
    if (cleanZip && !/^\d{5}$/.test(cleanZip)) {
      setErrorMsg('ZIP code must be 5 digits.');
      return;
    }

    const stMeta = STATES_BY_CODE[stateCode];
    const finalZip = cleanZip || stMeta?.zipSample || '04101';
    const resolved = resolveZipPlace(finalZip, officers);

    const newOfficer: OfficerDossier = {
      id: `usr-${stateCode.toLowerCase()}-${Date.now()}`,
      fullName: fullName.trim(),
      badgeNumber: badgeNumber.trim() || 'UNLISTED',
      department: department.trim(),
      city: city.trim(),
      state: stateCode,
      zip: finalZip,
      lat: resolved?.lat ?? stMeta?.lat ?? 43.6591,
      lng: resolved?.lng ?? stMeta?.lng ?? -70.2568,
      employmentStatus,
      postAgency: stMeta?.postAgencyName,
      incidents: [incidentObj],
      isUserSubmitted: true,
      destination,
      submittedAt: new Date().toISOString(),
    };

    onCreateOfficer(newOfficer);
    setSuccessMsg(
      destination === 'local_ledger'
        ? 'Officer dossier published to your Local Ledger.'
        : 'Officer dossier queued in the Community Review Queue.'
    );
    setFullName('');
    setBadgeNumber('');
    setDepartment('');
    setCity('');
    setZip('');
    setIncidentTitle('');
    setIncidentSummary('');
    setDocketNumber('');
    setDvChargeDetail('');
    setLautenbergFlag(false);
    setSourceTitle('');
    setSourceUrl('');
    setMathAnswer('');
    setMathNums(generateChallenge());
  };

  const handleBulkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!verifyAntiSpam()) return;

    if (bulkPreview.parseError) {
      setErrorMsg(bulkPreview.parseError);
      return;
    }
    if (bulkPreview.validOfficers.length === 0) {
      setErrorMsg('No valid rows ready to import. Ensure every row has a valid https:// source_url.');
      return;
    }

    onBulkImport(bulkPreview.validOfficers, destination);
    setSuccessMsg(
      `Imported ${bulkPreview.validOfficers.length} valid ${
        bulkPreview.validOfficers.length === 1 ? 'record' : 'records'
      } to ${
        destination === 'local_ledger' ? 'Local Ledger' : 'Community Review Queue'
      }${
        bulkPreview.skippedRows.length > 0
          ? ` (${bulkPreview.skippedRows.length} skipped).`
          : '.'
      }`
    );
    setBulkRaw('');
    setMathAnswer('');
    setMathNums(generateChallenge());
  };

  const handleFileRead = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setBulkRaw(reader.result);
        setErrorMsg('');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 sm:p-6 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="submit-modal-title"
    >
      <div className="w-full max-w-3xl max-h-[92vh] flex flex-col rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#11192B] shadow-2xl overflow-hidden my-auto">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4 bg-slate-50 dark:bg-[#0E1525]">
          <div>
            <h2 id="submit-modal-title" className="text-lg font-bold text-slate-950 dark:text-white">
              Submit a Record / Public Citation Link
            </h2>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              Zero login required. All entries require an HTTPS citation and persist offline in
              IndexedDB.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            aria-label="Close submission modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Primary Tabs: Single Record vs Bulk CSV/JSON Import */}
        <div className="px-5 pt-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 bg-white dark:bg-[#11192B]">
          <button
            type="button"
            onClick={() => {
              setTab('single');
              setErrorMsg('');
              setSuccessMsg('');
            }}
            className={`min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'single'
                ? 'border-slate-900 text-slate-950 dark:border-sky-400 dark:text-white'
                : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>Single Record</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('bulk');
              setErrorMsg('');
              setSuccessMsg('');
            }}
            className={`min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'bulk'
                ? 'border-slate-900 text-slate-950 dark:border-sky-400 dark:text-white'
                : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Import Public Records (CSV / JSON)</span>
          </button>
        </div>

        {/* Scrollable Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {successMsg && (
            <div className="rounded-md border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 p-3.5 text-xs font-medium text-emerald-950 dark:text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <span>{successMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-md border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/50 p-3.5 text-xs font-medium text-red-900 dark:text-red-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-red-700 dark:text-red-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          {tab === 'single' ? (
            <form onSubmit={handleSingleSubmit} className="space-y-5">
              {/* Sub-Mode Selector */}
              <div className="inline-flex flex-wrap items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 p-1">
                {(
                  [
                    ['new_officer', 'New Officer Dossier'],
                    ['add_incident', 'Log New Incident'],
                    ['attach_link', 'Attach Source Link'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSingleMode(key)}
                    className={`min-h-[34px] rounded-sm px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      singleMode === key
                        ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-950 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Officer Selector for existing modes */}
              {singleMode !== 'new_officer' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Target Officer Dossier *
                    </label>
                    <select
                      value={targetOfficerId}
                      onChange={(e) => setTargetOfficerId(e.target.value)}
                      className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm text-slate-900 dark:text-slate-100"
                    >
                      {officers.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.fullName} ({o.badgeNumber}) — {o.state}
                        </option>
                      ))}
                    </select>
                  </div>

                  {singleMode === 'attach_link' && selectedOfficer && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Target Incident *
                      </label>
                      <select
                        value={targetIncidentId}
                        onChange={(e) => setTargetIncidentId(e.target.value)}
                        className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm text-slate-900 dark:text-slate-100"
                      >
                        {selectedOfficer.incidents.map((inc) => (
                          <option key={inc.id} value={inc.id}>
                            {inc.date} — {inc.title.slice(0, 60)}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              {/* New Officer Details */}
              {singleMode === 'new_officer' && (
                <div className="space-y-3.5 border-b border-slate-200 dark:border-slate-800 pb-5">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    Officer & Agency Details
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Officer Full Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Ofc. Alex R. Mercer"
                        className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Badge / ID Number
                      </label>
                      <input
                        type="text"
                        value={badgeNumber}
                        onChange={(e) => setBadgeNumber(e.target.value)}
                        placeholder="e.g. PPD-412"
                        className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Law Enforcement Department / Agency *
                      </label>
                      <input
                        type="text"
                        required
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                        placeholder="e.g. Portland Police Department"
                        className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        City / Municipality *
                      </label>
                      <input
                        type="text"
                        required
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="e.g. Portland"
                        className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          State *
                        </label>
                        <select
                          value={stateCode}
                          onChange={(e) => setStateCode(e.target.value)}
                          className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-2.5 text-sm text-slate-900 dark:text-slate-100"
                        >
                          {STATES_METADATA.slice()
                            .sort((a, b) => a.name.localeCompare(b.name))
                            .map((s) => (
                              <option key={s.code} value={s.code}>
                                {s.code} — {s.name}
                              </option>
                            ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          5-Digit ZIP
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={5}
                          value={zip}
                          onChange={(e) => setZip(e.target.value.replace(/\D/g, ''))}
                          placeholder="04101"
                          className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Employment Status
                      </label>
                      <select
                        value={employmentStatus}
                        onChange={(e) => setEmploymentStatus(e.target.value as EmploymentStatus)}
                        className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm text-slate-900 dark:text-slate-100"
                      >
                        <option value="Active Duty">Active Duty</option>
                        <option value="Suspended / Pending">Suspended / Pending</option>
                        <option value="Resigned Under Investigation">
                          Resigned Under Investigation
                        </option>
                        <option value="Terminated">Terminated</option>
                        <option value="Decertified">Decertified</option>
                        <option value="Retired">Retired</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Storage Destination
                      </label>
                      <select
                        value={destination}
                        onChange={(e) => setDestination(e.target.value as RecordDestination)}
                        className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm text-slate-900 dark:text-slate-100"
                      >
                        <option value="local_ledger">Local Ledger (Immediate Directory)</option>
                        <option value="community_queue">Community Review Queue</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* Incident Details (New Officer or Add Incident) */}
              {singleMode !== 'attach_link' && (
                <div className="space-y-3.5 border-b border-slate-200 dark:border-slate-800 pb-5">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    Incident Details & 4-Tier Evidentiary Verification
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Incident Category *
                      </label>
                      <select
                        value={incidentCategory}
                        onChange={(e) => setIncidentCategory(e.target.value as IncidentCategory)}
                        className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-2.5 text-sm text-slate-900 dark:text-slate-100"
                      >
                        {Object.entries(INCIDENT_CATEGORIES).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Incident Date *
                      </label>
                      <input
                        type="date"
                        required
                        value={incidentDate}
                        onChange={(e) => setIncidentDate(e.target.value)}
                        className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm font-mono text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Case / Docket Number
                      </label>
                      <input
                        type="text"
                        value={docketNumber}
                        onChange={(e) => setDocketNumber(e.target.value)}
                        placeholder="e.g. CUMCD-CR-2025-0011"
                        className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Evidentiary Verification Tier *
                      </label>
                      <select
                        value={verificationTier}
                        onChange={(e) => setVerificationTier(e.target.value as VerificationTier)}
                        className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-2.5 text-sm text-slate-900 dark:text-slate-100"
                      >
                        {Object.values(VERIFICATION_TIERS).map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Case Status *
                      </label>
                      <select
                        value={caseStatus}
                        onChange={(e) => setCaseStatus(e.target.value as CaseStatus)}
                        className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-2.5 text-sm text-slate-900 dark:text-slate-100"
                      >
                        <option value="Decertified / Revoked">Decertified / Revoked</option>
                        <option value="Closed / Adjudicated">Closed / Adjudicated</option>
                        <option value="Civil Settlement">Civil Settlement</option>
                        <option value="Pending Trial">Pending Trial</option>
                        <option value="Under Investigation">Under Investigation</option>
                      </select>
                    </div>
                  </div>

                  {verificationTier === 'pending_indicted' && (
                    <div className="rounded-md border border-amber-400 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 p-3 text-xs text-amber-950 dark:text-amber-200 flex items-start gap-2">
                      <Scale className="w-4 h-4 shrink-0 mt-0.5 text-amber-800 dark:text-amber-300" />
                      <span>
                        <strong className="font-mono">
                          LEGAL NOTICE: PRESUMED INNOCENT PENDING TRIAL
                        </strong>{' '}
                        will automatically display on this dossier and incident card.
                      </span>
                    </div>
                  )}

                  {incidentCategory === 'domestic_violence' && (
                    <div className="rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/40 p-3.5 space-y-3">
                      <div className="text-xs font-semibold text-rose-950 dark:text-rose-200">
                        Domestic Violence Charge / Protective Order Details
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-rose-900 dark:text-rose-300 mb-1">
                          Specific Charge, Statute, or Protective Order (PFA / Restraining Order)
                        </label>
                        <input
                          type="text"
                          value={dvChargeDetail}
                          onChange={(e) => setDvChargeDetail(e.target.value)}
                          placeholder="e.g. Class D Domestic Violence Assault / Protection From Abuse Order Violation"
                          className="w-full min-h-[38px] rounded-md border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-950/70 px-3 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                        />
                      </div>
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-rose-950 dark:text-rose-200 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={lautenbergFlag}
                          onChange={(e) => setLautenbergFlag(e.target.checked)}
                          className="rounded-xs border-rose-400 dark:border-rose-700 text-rose-900"
                        />
                        <span>
                          Conviction triggers federal firearm prohibition (Lautenberg Amendment, 18
                          U.S.C. § 922(g)(9))
                        </span>
                      </label>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Incident Headline *
                    </label>
                    <input
                      type="text"
                      required
                      value={incidentTitle}
                      onChange={(e) => setIncidentTitle(e.target.value)}
                      placeholder="Concise, objective summary headline"
                      className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Objective Factual Summary *
                    </label>
                    <textarea
                      rows={3}
                      required
                      value={incidentSummary}
                      onChange={(e) => setIncidentSummary(e.target.value)}
                      placeholder="Cite official findings, court docket disposition, or primary reporting facts…"
                      className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 p-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                    />
                  </div>
                </div>
              )}

              {/* Required Source Citation */}
              <div className="space-y-3.5">
                <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Required Public Record Citation (HTTPS Only)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Source Origin Classification *
                    </label>
                    <select
                      value={sourceOrigin}
                      onChange={(e) => setSourceOrigin(e.target.value as SourceOrigin)}
                      className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-2.5 text-sm text-slate-900 dark:text-slate-100"
                    >
                      {Object.entries(SOURCE_ORIGINS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Citation Title *
                    </label>
                    <input
                      type="text"
                      required
                      value={sourceTitle}
                      onChange={(e) => setSourceTitle(e.target.value)}
                      placeholder="e.g. MCJA Consent Revocation Order / BDN Report"
                      className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Reference URL (must begin with https://) *
                    </label>
                    <input
                      type="url"
                      required
                      value={sourceUrl}
                      onChange={(e) => setSourceUrl(e.target.value)}
                      placeholder="https://www.courts.maine.gov/..."
                      className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                    />
                  </div>
                </div>
              </div>

              {/* Anti-Spam + Submit */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div className="w-full sm:w-52">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Anti-Spam Check: {mathNums[0]} + {mathNums[1]} = ?
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={mathAnswer}
                    onChange={(e) => setMathAnswer(e.target.value)}
                    placeholder="Enter sum"
                    className="w-full min-h-[42px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={cooldownRemainingSec > 0}
                  className="min-h-[42px] rounded-md bg-slate-900 dark:bg-slate-100 px-5 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  {cooldownRemainingSec > 0
                    ? `Rate-Limit Cooldown (${cooldownRemainingSec}s)`
                    : singleMode === 'new_officer'
                    ? 'Submit Officer Dossier'
                    : singleMode === 'add_incident'
                    ? 'Save Incident to Dossier'
                    : 'Attach Source Link'}
                </button>
              </div>
            </form>
          ) : (
            /* Tab 2: Bulk CSV / JSON Import */
            <form onSubmit={handleBulkSubmit} className="space-y-5">
              {/* Drag & Drop Zone + Sample Template Loaders */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Upload or Paste CSV / JSON Public Records (requires https:// source_url per row)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setBulkRaw(SAMPLE_CSV_TEMPLATE);
                        setErrorMsg('');
                      }}
                      className="min-h-[34px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                    >
                      Load Sample CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBulkRaw(SAMPLE_JSON_TEMPLATE);
                        setErrorMsg('');
                      }}
                      className="min-h-[34px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                    >
                      Load Sample JSON
                    </button>
                  </div>
                </div>

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) handleFileRead(file);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`rounded-lg border-2 border-dashed p-5 text-center transition-colors cursor-pointer ${
                    isDragging
                      ? 'border-slate-900 bg-slate-100 dark:border-sky-400 dark:bg-slate-800/70'
                      : 'border-slate-300 bg-slate-50 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-950/60 dark:hover:border-slate-500'
                  }`}
                >
                  <Upload className="w-5 h-5 mx-auto text-slate-600 dark:text-slate-400" />
                  <p className="mt-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Drop a .csv or .json file here, or click to browse
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Processed 100% locally in your browser — nothing is sent to external servers.
                  </p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,.json,text/csv,application/json"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleFileRead(file);
                    }}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Or Paste Raw CSV / JSON Text
                  </label>
                  <textarea
                    rows={6}
                    value={bulkRaw}
                    onChange={(e) => setBulkRaw(e.target.value)}
                    placeholder="full_name,badge_number,department,city,state,zip,source_url&#10;..."
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/70 p-3 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-950"
                  />
                </div>
              </div>

              {/* Destination Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5">
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Import Destination
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">
                    Choose whether imported rows appear immediately in your Local Ledger or enter
                    the Community Review Queue.
                  </div>
                </div>
                <div className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-1">
                  <button
                    type="button"
                    onClick={() => setDestination('local_ledger')}
                    className={`min-h-[34px] rounded-sm px-3 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      destination === 'local_ledger'
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    Local Ledger
                  </button>
                  <button
                    type="button"
                    onClick={() => setDestination('community_queue')}
                    className={`min-h-[34px] rounded-sm px-3 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      destination === 'community_queue'
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    Community Review Queue
                  </button>
                </div>
              </div>

              {/* Live Row Validation Preview */}
              {bulkRaw.trim().length > 0 && (
                <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/50 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      Live Validation Preview ({bulkPreview.format.toUpperCase()})
                    </span>
                    <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                      <span className="font-semibold text-emerald-800 dark:text-emerald-400">
                        {bulkPreview.validOfficers.length} Valid
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                        ·
                      </span>
                      <span
                        className={
                          bulkPreview.skippedRows.length > 0
                            ? 'font-semibold text-red-700 dark:text-red-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }
                      >
                        {bulkPreview.skippedRows.length} Skipped
                      </span>
                    </div>
                  </div>

                  {bulkPreview.parseError && (
                    <p className="text-xs font-medium text-red-700 dark:text-red-400">
                      {bulkPreview.parseError}
                    </p>
                  )}

                  {bulkPreview.validOfficers.length > 0 && (
                    <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-sm">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                          <tr>
                            <th className="py-2 px-3 font-semibold">Officer</th>
                            <th className="py-2 px-3 font-semibold">Agency</th>
                            <th className="py-2 px-3 font-semibold">State</th>
                            <th className="py-2 px-3 font-semibold">Citation Host</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {bulkPreview.validOfficers.slice(0, 8).map((o) => (
                            <tr key={o.id}>
                              <td className="py-2 px-3 font-medium text-slate-900 dark:text-slate-100">
                                {o.fullName}
                              </td>
                              <td className="py-2 px-3 text-slate-700 dark:text-slate-300">
                                {o.department}
                              </td>
                              <td className="py-2 px-3 font-mono text-slate-700 dark:text-slate-300">
                                {o.state}
                              </td>
                              <td className="py-2 px-3 font-mono text-emerald-800 dark:text-emerald-400">
                                {getDomainFromUrl(o.incidents[0]?.sources[0]?.url || '')}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {bulkPreview.validOfficers.length > 8 && (
                        <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-900 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                          + {bulkPreview.validOfficers.length - 8} more validated rows
                        </div>
                      )}
                    </div>
                  )}

                  {bulkPreview.skippedRows.length > 0 && (
                    <div className="rounded-sm border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 p-3 space-y-1.5">
                      <div className="text-xs font-semibold text-amber-950 dark:text-amber-200">
                        Skipped Rows (Strict HTTPS Citation & Schema Policy):
                      </div>
                      <ul className="space-y-1 text-xs text-amber-900 dark:text-amber-300">
                        {bulkPreview.skippedRows.map((s) => (
                          <li key={`${s.rowNumber}-${s.identifier}`} className="font-mono text-[11px]">
                            Row {s.rowNumber} ({s.identifier}): {s.reason}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {/* Anti-Spam + Import Execute */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div className="w-full sm:w-52">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Anti-Spam Check: {mathNums[0]} + {mathNums[1]} = ?
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={mathAnswer}
                    onChange={(e) => setMathAnswer(e.target.value)}
                    placeholder="Enter sum"
                    className="w-full min-h-[42px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={
                    cooldownRemainingSec > 0 || bulkPreview.validOfficers.length === 0
                  }
                  className="min-h-[42px] rounded-md bg-slate-900 dark:bg-slate-100 px-5 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  {cooldownRemainingSec > 0
                    ? `Rate-Limit Cooldown (${cooldownRemainingSec}s)`
                    : `Import ${bulkPreview.validOfficers.length} Validated ${
                        bulkPreview.validOfficers.length === 1 ? 'Record' : 'Records'
                      }`}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
