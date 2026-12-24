import { STATES_BY_CODE, STATES_METADATA } from '../data/statesMetadata';
import { OfficerDossier, ProximityMatch } from '../types';

export interface ZipPlace {
  zip: string;
  city: string;
  state: string;
  lat: number;
  lng: number;
}

// Offline reference gazetteer covering Maine towns/cities plus major US metros and capitals
export const KNOWN_ZIP_PLACES: ZipPlace[] = [
  // Maine detailed coverage
  { zip: '04101', city: 'Portland', state: 'ME', lat: 43.6591, lng: -70.2568 },
  { zip: '04102', city: 'Portland', state: 'ME', lat: 43.6572, lng: -70.2855 },
  { zip: '04103', city: 'Portland', state: 'ME', lat: 43.6942, lng: -70.2782 },
  { zip: '04106', city: 'South Portland', state: 'ME', lat: 43.6315, lng: -70.2721 },
  { zip: '04002', city: 'Alfred', state: 'ME', lat: 43.4765, lng: -70.7189 },
  { zip: '04005', city: 'Biddeford', state: 'ME', lat: 43.4926, lng: -70.4534 },
  { zip: '04011', city: 'Brunswick', state: 'ME', lat: 43.914, lng: -69.9653 },
  { zip: '04073', city: 'Sanford', state: 'ME', lat: 43.439, lng: -70.7742 },
  { zip: '04092', city: 'Westbrook', state: 'ME', lat: 43.677, lng: -70.3712 },
  { zip: '04210', city: 'Auburn', state: 'ME', lat: 44.0979, lng: -70.2311 },
  { zip: '04240', city: 'Lewiston', state: 'ME', lat: 44.1004, lng: -70.2148 },
  { zip: '04330', city: 'Augusta', state: 'ME', lat: 44.3106, lng: -69.7795 },
  { zip: '04345', city: 'Gardiner', state: 'ME', lat: 44.2298, lng: -69.7753 },
  { zip: '04401', city: 'Bangor', state: 'ME', lat: 44.8016, lng: -68.7712 },
  { zip: '04412', city: 'Brewer', state: 'ME', lat: 44.7967, lng: -68.7628 },
  { zip: '04468', city: 'Old Town', state: 'ME', lat: 44.9342, lng: -68.6456 },
  { zip: '04609', city: 'Bar Harbor', state: 'ME', lat: 44.3876, lng: -68.2039 },
  { zip: '04730', city: 'Houlton', state: 'ME', lat: 46.1262, lng: -67.8403 },
  { zip: '04769', city: 'Presque Isle', state: 'ME', lat: 46.6812, lng: -68.0159 },
  { zip: '04841', city: 'Rockland', state: 'ME', lat: 44.1037, lng: -69.1089 },
  { zip: '04901', city: 'Waterville', state: 'ME', lat: 44.552, lng: -69.6317 },
  { zip: '04915', city: 'Belfast', state: 'ME', lat: 44.4259, lng: -69.0064 },
  { zip: '04989', city: 'Vassalboro', state: 'ME', lat: 44.4551, lng: -69.6806 },
  // Major U.S. hubs & capitals
  ...STATES_METADATA.map((s) => ({
    zip: s.zipSample,
    city: s.majorCity,
    state: s.code,
    lat: s.lat,
    lng: s.lng,
  })),
  { zip: '90210', city: 'Beverly Hills', state: 'CA', lat: 34.0901, lng: -118.4065 },
  { zip: '94102', city: 'San Francisco', state: 'CA', lat: 37.7793, lng: -122.4193 },
  { zip: '92101', city: 'San Diego', state: 'CA', lat: 32.7157, lng: -117.1611 },
  { zip: '10001', city: 'New York', state: 'NY', lat: 40.7506, lng: -73.9972 },
  { zip: '14202', city: 'Buffalo', state: 'NY', lat: 42.8864, lng: -78.8784 },
  { zip: '78701', city: 'Austin', state: 'TX', lat: 30.2672, lng: -97.7431 },
  { zip: '75201', city: 'Dallas', state: 'TX', lat: 32.7876, lng: -96.7994 },
  { zip: '78205', city: 'San Antonio', state: 'TX', lat: 29.4241, lng: -98.4936 },
  { zip: '32801', city: 'Orlando', state: 'FL', lat: 28.5383, lng: -81.3792 },
  { zip: '33602', city: 'Tampa', state: 'FL', lat: 27.9506, lng: -82.4572 },
  { zip: '15219', city: 'Pittsburgh', state: 'PA', lat: 40.4406, lng: -79.9959 },
  { zip: '44113', city: 'Cleveland', state: 'OH', lat: 41.4993, lng: -81.6944 },
  { zip: '45202', city: 'Cincinnati', state: 'OH', lat: 39.1031, lng: -84.512 },
  { zip: '03801', city: 'Portsmouth', state: 'NH', lat: 43.0718, lng: -70.7626 },
  { zip: '03301', city: 'Concord', state: 'NH', lat: 43.2081, lng: -71.5376 },
  { zip: '02139', city: 'Cambridge', state: 'MA', lat: 42.3656, lng: -71.104 },
  { zip: '20004', city: 'Washington', state: 'DC', lat: 38.8951, lng: -77.0364 },
  { zip: '99701', city: 'Fairbanks', state: 'AK', lat: 64.8378, lng: -147.7164 },
];

// Official USPS 3-digit ZIP prefix ranges -> State code
const ZIP_RANGES: Array<[number, number, string]> = [
  [10, 27, 'MA'],
  [28, 29, 'RI'],
  [30, 38, 'NH'],
  [39, 49, 'ME'],
  [50, 59, 'VT'],
  [60, 69, 'CT'],
  [70, 89, 'NJ'],
  [100, 149, 'NY'],
  [150, 196, 'PA'],
  [197, 199, 'DE'],
  [200, 205, 'DC'],
  [206, 219, 'MD'],
  [220, 246, 'VA'],
  [247, 268, 'WV'],
  [270, 289, 'NC'],
  [290, 299, 'SC'],
  [300, 319, 'GA'],
  [320, 349, 'FL'],
  [350, 369, 'AL'],
  [370, 385, 'TN'],
  [386, 397, 'MS'],
  [398, 399, 'GA'],
  [400, 427, 'KY'],
  [430, 459, 'OH'],
  [460, 479, 'IN'],
  [480, 499, 'MI'],
  [500, 528, 'IA'],
  [530, 549, 'WI'],
  [550, 567, 'MN'],
  [570, 577, 'SD'],
  [580, 588, 'ND'],
  [590, 599, 'MT'],
  [600, 629, 'IL'],
  [630, 658, 'MO'],
  [660, 679, 'KS'],
  [680, 693, 'NE'],
  [700, 714, 'LA'],
  [716, 729, 'AR'],
  [730, 749, 'OK'],
  [750, 799, 'TX'],
  [800, 816, 'CO'],
  [820, 831, 'WY'],
  [832, 838, 'ID'],
  [840, 847, 'UT'],
  [850, 865, 'AZ'],
  [870, 884, 'NM'],
  [885, 885, 'TX'],
  [889, 898, 'NV'],
  [900, 961, 'CA'],
  [967, 968, 'HI'],
  [970, 979, 'OR'],
  [980, 994, 'WA'],
  [995, 999, 'AK'],
];

export function haversineMiles(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 3958.8;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function resolveStateFromZip(zip: string): string | null {
  if (!/^\d{5}$/.test(zip)) return null;
  const prefix = parseInt(zip.slice(0, 3), 10);
  for (const [min, max, code] of ZIP_RANGES) {
    if (prefix >= min && prefix <= max) {
      return code;
    }
  }
  return null;
}

export function resolveZipPlace(zip: string, officers: OfficerDossier[] = []): ZipPlace | null {
  const clean = zip.trim();
  if (!/^\d{5}$/.test(clean)) return null;

  const exactKnown = KNOWN_ZIP_PLACES.find((p) => p.zip === clean);
  if (exactKnown) return exactKnown;

  const exactOfficer = officers.find((o) => o.zip === clean);
  if (exactOfficer) {
    return {
      zip: clean,
      city: exactOfficer.city,
      state: exactOfficer.state,
      lat: exactOfficer.lat,
      lng: exactOfficer.lng,
    };
  }

  // Try matching same 3-digit prefix from known places for accurate regional lat/lng
  const prefix = clean.slice(0, 3);
  const prefixPlace = KNOWN_ZIP_PLACES.find((p) => p.zip.startsWith(prefix));
  if (prefixPlace) {
    // Small deterministic offset based on last 2 digits so proximity math is realistic
    const delta = ((parseInt(clean.slice(3), 10) % 20) - 10) * 0.018;
    return {
      zip: clean,
      city: `${prefixPlace.city} Area`,
      state: prefixPlace.state,
      lat: prefixPlace.lat + delta,
      lng: prefixPlace.lng + delta * 0.8,
    };
  }

  const stateCode = resolveStateFromZip(clean);
  if (stateCode && STATES_BY_CODE[stateCode]) {
    const st = STATES_BY_CODE[stateCode];
    const delta = ((parseInt(clean.slice(2), 10) % 30) - 15) * 0.025;
    return {
      zip: clean,
      city: st.majorCity,
      state: st.code,
      lat: st.lat + delta,
      lng: st.lng + delta * 0.9,
    };
  }

  return null;
}

export function reverseGeocodeOffline(lat: number, lng: number): ZipPlace {
  let best = KNOWN_ZIP_PLACES[0];
  let bestDist = Infinity;
  for (const place of KNOWN_ZIP_PLACES) {
    const d = haversineMiles(lat, lng, place.lat, place.lng);
    if (d < bestDist) {
      bestDist = d;
      best = place;
    }
  }
  return best;
}

export function findClosestOfficersForZip(
  zip: string,
  officers: OfficerDossier[],
  limit = 12
): {
  exactMatches: OfficerDossier[];
  nearbyMatches: ProximityMatch[];
  resolvedPlace: ZipPlace | null;
} {
  const cleanZip = zip.trim();
  const exactMatches = officers.filter((o) => o.zip === cleanZip);
  const resolvedPlace = resolveZipPlace(cleanZip, officers);

  if (exactMatches.length > 0 || !resolvedPlace) {
    return { exactMatches, nearbyMatches: [], resolvedPlace };
  }

  const targetPrefix = cleanZip.slice(0, 3);
  const targetState = resolvedPlace.state;
  const neighborStates = new Set(STATES_BY_CODE[targetState]?.neighbors ?? []);

  const scored: ProximityMatch[] = officers.map((officer) => {
    const dist = Math.max(
      1,
      haversineMiles(resolvedPlace.lat, resolvedPlace.lng, officer.lat, officer.lng)
    );
    const samePrefix = officer.zip.slice(0, 3) === targetPrefix;
    const sameState = officer.state === targetState;
    const borderState = neighborStates.has(officer.state);

    let matchTier: ProximityMatch['matchTier'];
    let proximityLabel: string;

    if (samePrefix) {
      matchTier = 'zip_prefix';
      proximityLabel = `~${dist} mi · Same ${targetPrefix}xx ZIP prefix`;
    } else if (sameState) {
      matchTier = 'same_state';
      proximityLabel = `~${dist} mi · Same state (${officer.state})`;
    } else if (borderState) {
      matchTier = 'border_state';
      proximityLabel = `~${dist} mi · Bordering state (${officer.state})`;
    } else {
      matchTier = 'nearest_national';
      proximityLabel = `~${dist} mi · ${officer.state}`;
    }

    return {
      officer,
      distanceMiles: dist,
      matchTier,
      proximityLabel,
    };
  });

  const tierPriority: Record<ProximityMatch['matchTier'], number> = {
    exact_zip: 0,
    zip_prefix: 1,
    same_state: 2,
    border_state: 3,
    nearest_national: 4,
  };

  scored.sort((a, b) => {
    const pDiff = tierPriority[a.matchTier] - tierPriority[b.matchTier];
    if (pDiff !== 0) return pDiff;
    return a.distanceMiles - b.distanceMiles;
  });

  // Prefer prefix + same state + bordering states; fall back to nearest national if island state has < 3
  const regional = scored.filter((m) => m.matchTier !== 'nearest_national');
  const nearbyMatches = (regional.length > 0 ? regional : scored).slice(0, limit);

  return {
    exactMatches: [],
    nearbyMatches,
    resolvedPlace,
  };
}

// Albers-like projection onto a 960x580 SVG canvas with dedicated AK & HI inset boxes
export function projectUsCoordinates(lat: number, lng: number, state: string): { x: number; y: number } {
  // Alaska inset box: x in [30..195], y in [430..555]
  if (state === 'AK' || lat > 52) {
    const clampedLng = Math.max(-170, Math.min(-130, lng));
    const clampedLat = Math.max(54, Math.min(71, lat));
    const x = 42 + ((clampedLng - -170) / 40) * 145;
    const y = 542 - ((clampedLat - 54) / 17) * 102;
    return { x, y };
  }

  // Hawaii inset box: x in [215..335], y in [455..555]
  if (state === 'HI' || (lat < 24 && lng < -150)) {
    const clampedLng = Math.max(-161, Math.min(-154, lng));
    const clampedLat = Math.max(18.5, Math.min(22.5, lat));
    const x = 228 + ((clampedLng - -161) / 7) * 95;
    const y = 540 - ((clampedLat - 18.5) / 4) * 72;
    return { x, y };
  }

  // Continental US: lng [-125 .. -66.5], lat [24.5 .. 49.5]
  const clampedLng = Math.max(-125, Math.min(-66.5, lng));
  const clampedLat = Math.max(24.5, Math.min(49.5, lat));
  const x = 60 + ((clampedLng - -125) / 58.5) * 845;
  const y = 445 - ((clampedLat - 24.5) / 25) * 395;
  return { x, y };
}
