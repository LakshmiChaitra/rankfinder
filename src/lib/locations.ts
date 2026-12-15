// Google search country codes from https://serpapi.com/google-countries.
// Keep the existing UK identifier for saved scans and convert it for providers.
const COUNTRY_CODES = [
  'ad', 'ae', 'af', 'ag', 'ai', 'al', 'am', 'an', 'ao', 'aq', 'ar', 'as',
  'at', 'au', 'aw', 'az', 'ba', 'bb', 'bd', 'be', 'bf', 'bg', 'bh', 'bi',
  'bj', 'bm', 'bn', 'bo', 'br', 'bs', 'bt', 'bv', 'bw', 'by', 'bz', 'ca',
  'cc', 'cd', 'cf', 'cg', 'ch', 'ci', 'ck', 'cl', 'cm', 'cn', 'co', 'cr',
  'cu', 'cv', 'cx', 'cy', 'cz', 'de', 'dj', 'dk', 'dm', 'do', 'dz', 'ec',
  'ee', 'eg', 'eh', 'er', 'es', 'et', 'fi', 'fj', 'fk', 'fm', 'fo', 'fr',
  'ga', 'gd', 'ge', 'gf', 'gg', 'gh', 'gi', 'gl', 'gm', 'gn', 'gp', 'gq',
  'gr', 'gs', 'gt', 'gu', 'gw', 'gy', 'hk', 'hm', 'hn', 'hr', 'ht', 'hu',
  'id', 'ie', 'il', 'im', 'in', 'io', 'iq', 'ir', 'is', 'it', 'je', 'jm',
  'jo', 'jp', 'ke', 'kg', 'kh', 'ki', 'km', 'kn', 'kp', 'kr', 'kw', 'ky',
  'kz', 'la', 'lb', 'lc', 'li', 'lk', 'lr', 'ls', 'lt', 'lu', 'lv', 'ly',
  'ma', 'mc', 'md', 'me', 'mg', 'mh', 'mk', 'ml', 'mm', 'mn', 'mo', 'mp',
  'mq', 'mr', 'ms', 'mt', 'mu', 'mv', 'mw', 'mx', 'my', 'mz', 'na', 'nc',
  'ne', 'nf', 'ng', 'ni', 'nl', 'no', 'np', 'nr', 'nu', 'nz', 'om', 'pa',
  'pe', 'pf', 'pg', 'ph', 'pk', 'pl', 'pm', 'pn', 'pr', 'ps', 'pt', 'pw',
  'py', 'qa', 're', 'ro', 'rs', 'ru', 'rw', 'sa', 'sb', 'sc', 'sd', 'se',
  'sg', 'sh', 'si', 'sj', 'sk', 'sl', 'sm', 'sn', 'so', 'sr', 'st', 'sv',
  'sy', 'sz', 'tc', 'td', 'tf', 'tg', 'th', 'tj', 'tk', 'tl', 'tm', 'tn',
  'to', 'tr', 'tt', 'tv', 'tw', 'tz', 'ua', 'ug', 'uk', 'um', 'us', 'uy',
  'uz', 'va', 'vc', 've', 'vg', 'vi', 'vn', 'vu', 'wf', 'ws', 'ye', 'yt',
  'za', 'zm', 'zw',
] as const;

export type CountryCode = (typeof COUNTRY_CODES)[number];

const usStates = [
  'Alabama', 'Alaska', 'Arizona', 'Arkansas', 'California',
  'Colorado', 'Connecticut', 'Delaware', 'District of Columbia', 'Florida',
  'Georgia', 'Hawaii', 'Idaho', 'Illinois', 'Indiana',
  'Iowa', 'Kansas', 'Kentucky', 'Louisiana', 'Maine',
  'Maryland', 'Massachusetts', 'Michigan', 'Minnesota', 'Mississippi',
  'Missouri', 'Montana', 'Nebraska', 'Nevada', 'New Hampshire',
  'New Jersey', 'New Mexico', 'New York', 'North Carolina', 'North Dakota',
  'Ohio', 'Oklahoma', 'Oregon', 'Pennsylvania', 'Rhode Island',
  'South Carolina', 'South Dakota', 'Tennessee', 'Texas', 'Utah',
  'Vermont', 'Virginia', 'Washington', 'West Virginia', 'Wisconsin',
  'Wyoming',
];

const indiaStates = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat',
  'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh',
  'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab',
  'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh',
  'Uttarakhand', 'West Bengal',
];

const indiaTerritories = [
  'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry',
];

const emirates = ['Dubai', 'Abu Dhabi', 'Ajman', 'Fujairah', 'Ras Al Khaimah', 'Sharjah', 'Umm Al Quwain'];

export const PREFERRED_COUNTRIES: readonly CountryCode[] = ['us', 'in', 'ae'];

const names = new Intl.DisplayNames(['en'], {type: 'region'});
const codes = new Set<unknown>(COUNTRY_CODES);
export const isCountryCode = (value: unknown): value is CountryCode => codes.has(value);

export function providerCountryCode(code: CountryCode) {
  return code === 'uk' ? 'gb' : code;
}

export function countryName(code: CountryCode) {
  return names.of(providerCountryCode(code).toUpperCase()) ?? code.toUpperCase();
}

export function countryOptions(countries: readonly CountryCode[]) {
  return countries.map((code) => ({
    code, label: code === 'us' ? 'USA (United States)' :
      code === 'ae' ? 'UAE (United Arab Emirates)' : countryName(code),
  }));
}

export const OTHER_COUNTRIES = countryOptions(COUNTRY_CODES.filter((code) => !PREFERRED_COUNTRIES.includes(code)))
  .sort((a, b) => a.label.localeCompare(b.label, 'en'));

export function regionGroups(country: CountryCode) {
  switch (country) {
    case 'us': return [
      {label: 'Priority state', regions: ['Florida']},
      {label: 'All other states and districts', regions: usStates.filter((region) => region !== 'Florida')},
    ];
    case 'in': return [
      {label: 'States', regions: indiaStates},
      {label: 'Union territories', regions: indiaTerritories},
    ];
    case 'ae': return [{label: 'Emirates', regions: emirates}];
    default: return [];
  }
}

const aliases: Partial<Record<CountryCode, string[]>> = {
  us: ['us', 'usa', 'united states of america'],
  ae: ['ae', 'uae'],
  uk: ['uk', 'gb', 'great britain'],
  in: ['in', 'bharat'],
};

export function resolveLocation(country: CountryCode, region: unknown, city: unknown) {
  if (typeof region !== 'string' || (region && !regionGroups(country).some((group) => group.regions.includes(region)))) {
    throw new Error('Choose a state or emirate from the selected country.');
  }
  if (typeof city !== 'string' || city.length > 100 || /[\u0000-\u001f\u007f]/.test(city)) {
    throw new Error('Enter a city or local area up to 100 characters.');
  }
  const countryLabel = countryName(country);
  const countryNames = [countryLabel.toLowerCase(), ...(aliases[country] ?? [])];
  const parts = city.split(',').map((part) => part.trim().replace(/\s+/g, ' ')).filter(Boolean);
  // People sometimes paste a fully qualified location into the city field.
  const includesCountry = parts.length > 1 && countryNames.includes(parts.at(-1)?.toLowerCase() ?? '');
  if (includesCountry) parts.pop();
  if (region && (parts.length > 1 || includesCountry) && parts.at(-1)?.toLowerCase() === region.toLowerCase()) {
    parts.pop();
  }

  return parts.length || region ? [...parts, region, countryLabel].filter(Boolean).join(', ') : '';
}
