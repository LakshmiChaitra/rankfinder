import {
  isCountryCode, OTHER_COUNTRIES, PREFERRED_COUNTRIES, regionsForCountry, type CountryCode,
} from '@/lib/locations';
import usCities from '@/lib/data/us-cities.json';

export type LocationSelection = {country: CountryCode; region: string; city: string};

const quickPicks: {label: string; country: CountryCode; region: string}[] = [
  {label: 'Florida, USA', country: 'us', region: 'Florida'},
  {label: 'India', country: 'in', region: ''},
  {label: 'Dubai, UAE', country: 'ae', region: 'Dubai'},
];

const priorityLabels: Record<(typeof PREFERRED_COUNTRIES)[number], {name: string; group: string}> = {
  us: {name: 'USA', group: 'USA — states and DC'},
  in: {name: 'India', group: 'India — states and union territories'},
  ae: {name: 'UAE', group: 'UAE — emirates'},
};
const priorityGroups = PREFERRED_COUNTRIES.map((code) => ({
  code, ...priorityLabels[code], regions: regionsForCountry(code),
}));

function locationValue(country: CountryCode, region: string) {
  return region ? `${country}:${region}` : country;
}

const fieldClass = 'w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none focus:border-sky-400 focus:bg-white focus:ring-2 focus:ring-sky-100';

export default function LocationPicker({value, onChange}: {
  value: LocationSelection;
  onChange: (value: LocationSelection) => void;
}) {
  const {country, region, city} = value;
  const cities = country === 'us' ? (usCities as Record<string, string[]>)[region] ?? [] : [];

  return (
    <fieldset>
      <legend className="mb-3 text-sm font-semibold text-slate-700">Search location</legend>
      <div className="mb-4 flex flex-wrap gap-2">
        {quickPicks.map((pick) => {
          const selected = country === pick.country && region === pick.region && !city;
          return (
            <button
              key={pick.label}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange({country: pick.country, region: pick.region, city: ''})}
              className={`rounded-full border px-3 py-2 text-sm font-medium focus-visible:outline-sky-500 ${selected
                ? 'border-sky-700 bg-sky-700 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:border-sky-300 hover:bg-sky-50'}`}
            >
              {pick.label}
            </button>
          );
        })}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-2 text-sm font-medium" htmlFor="search-region">
          Country or region
          <select id="search-region" value={locationValue(country, region)} className={fieldClass}
            onChange={(event) => {
              const [country, region = ''] = event.target.value.split(':');
              if (isCountryCode(country)) onChange({country, region, city: ''});
            }}>
            {priorityGroups.map(({code, name, group, regions}) => (
              <optgroup key={code} label={group}>
                <option value={code}>Entire {name}</option>
                {regions.map((region) => (
                  <option key={region} value={locationValue(code, region)}>{region}, {name}</option>
                ))}
              </optgroup>
            ))}
            <optgroup label="Other countries and territories">
              {OTHER_COUNTRIES.map(({code, label}) => <option key={code} value={code}>{label}</option>)}
            </optgroup>
          </select>
        </label>
        <label className="grid gap-2 text-sm font-medium" htmlFor="location">
          City or area (optional)
          <input id="location" type="text" value={city} maxLength={100} placeholder="Enter a city or area"
            className={fieldClass} list={cities.length ? 'rankfinder-cities' : undefined}
            onChange={(event) => onChange({country, region, city: event.target.value})} />
        </label>
        {!!cities.length && (
          <datalist id="rankfinder-cities">
            {cities.map((name) => <option key={name} value={name} />)}
          </datalist>
        )}
      </div>
    </fieldset>
  );
}
