import {
  countryOptions, OTHER_COUNTRIES, PREFERRED_COUNTRIES, regionGroups, type CountryCode,
} from '@/lib/locations';
import usCities from '@/lib/data/us-cities.json';

export type LocationSelection = {country: CountryCode; region: string; city: string};

const priorityOptions = countryOptions(PREFERRED_COUNTRIES);
const quickPicks: {label: string; country: CountryCode; region: string}[] = [
  {label: 'Florida, USA', country: 'us', region: 'Florida'},
  {label: 'India', country: 'in', region: ''},
  {label: 'Dubai, UAE', country: 'ae', region: 'Dubai'},
];

const regionLabels = {
  us: {label: 'State', nationwide: 'Entire USA'},
  in: {label: 'State or union territory', nationwide: 'Entire India'},
  ae: {label: 'Emirate', nationwide: 'Entire UAE'},
};
const fieldClass = 'w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none focus:border-sky-400 focus:bg-white focus:ring-2 focus:ring-sky-100';

export default function LocationPicker({value, onChange}: {
  value: LocationSelection;
  onChange: (value: LocationSelection) => void;
}) {
  const {country, region, city} = value;
  const groups = regionGroups(country);
  const division = country === 'us' || country === 'in' || country === 'ae' ? regionLabels[country] : undefined;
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
        <label className="grid gap-2 text-sm font-medium" htmlFor="country">
          Country
          <select id="country" value={country} className={fieldClass}
            onChange={(event) => onChange({country: event.target.value as CountryCode, region: '', city: ''})}>
            <optgroup label="Priority countries">
              {priorityOptions.map(({code, label}) => <option key={code} value={code}>{label}</option>)}
            </optgroup>
            <optgroup label="Other countries and territories">
              {OTHER_COUNTRIES.map(({code, label}) => <option key={code} value={code}>{label}</option>)}
            </optgroup>
          </select>
        </label>
        {division && (
          <label className="grid gap-2 text-sm font-medium" htmlFor="region">
            {division.label}
            <select id="region" value={region} className={fieldClass}
              onChange={(event) => onChange({country, region: event.target.value, city: ''})}>
              <option value="">{division.nationwide}</option>
              {groups.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.regions.map((name) => <option key={name} value={name}>{name}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
        )}
        <label className="grid gap-2 text-sm font-medium sm:col-span-2" htmlFor="location">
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
