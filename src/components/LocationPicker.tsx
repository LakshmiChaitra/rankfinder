import {useState} from 'react';
import {
  countryName, OTHER_COUNTRIES, PREFERRED_COUNTRIES, regionsForCountry, type CountryCode,
} from '@/lib/locations';
import usCities from '@/lib/data/us-cities.json';

export type LocationSelection = {country: CountryCode; region: string; city: string};
type Place = Pick<LocationSelection, 'country' | 'region'> & {label: string};

const quickPicks: Place[] = [
  {label: 'Florida, USA', country: 'us', region: 'Florida'},
  {label: 'India', country: 'in', region: ''},
  {label: 'Dubai, UAE', country: 'ae', region: 'Dubai'},
];

const priorityLabels: Record<(typeof PREFERRED_COUNTRIES)[number], {name: string; group: string}> = {
  us: {name: 'USA', group: 'USA — states and DC'},
  in: {name: 'India', group: 'India — states and union territories'},
  ae: {name: 'UAE', group: 'UAE — emirates'},
};
const locationGroups: {label: string; places: Place[]}[] = PREFERRED_COUNTRIES.map((country) => {
  const {name, group} = priorityLabels[country];
  return {
    label: group,
    places: [
      {country, region: '', label: `Entire ${name}`},
      ...regionsForCountry(country).map((region) => ({country, region, label: `${region}, ${name}`})),
    ],
  };
});
locationGroups.push({
  label: 'Other countries and territories',
  places: OTHER_COUNTRIES.map(({code, label}) => ({country: code, region: '', label})),
});

function searchText(value: string) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

const fieldClass = 'w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-100';

export default function LocationPicker({value, onChange}: {
  value: LocationSelection;
  onChange: (value: LocationSelection) => void;
}) {
  const {country, region, city} = value;
  const [search, setSearch] = useState('');
  const terms = searchText(search).trim().split(/[\s,]+/).filter(Boolean);
  const groups = locationGroups.map(({label, places}) => ({
    label,
    places: places.filter((place) => {
      const text = searchText(`${place.label} ${countryName(place.country)}`);
      return terms.every((term) => text.includes(term));
    }),
  })).filter(({places}) => places.length > 0);

  const priorityCountry = PREFERRED_COUNTRIES.find((code) => code === country);
  const countryLabel = priorityCountry ? priorityLabels[priorityCountry].name : countryName(country);
  const selection = [city.trim(), region, countryLabel].filter(Boolean).join(', ');
  const cities = country === 'us' ? (usCities as Record<string, string[]>)[region] ?? [] : [];

  function choose(place: Place) {
    onChange({country: place.country, region: place.region, city: ''});
  }

  return (
    <details className="rounded-2xl border border-slate-200 bg-slate-50">
      <summary className="cursor-pointer rounded-2xl px-4 py-3 text-sm font-semibold text-slate-800 focus-visible:outline-sky-500">
        Locations <span className="ml-2 break-words font-normal text-slate-600">{selection}</span>
      </summary>
      <div className="space-y-3 px-4 pb-4">
        <input type="search" aria-label="Search locations" placeholder="Search countries, states, or emirates"
          value={search} onChange={(event) => setSearch(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }}
          className={fieldClass} />
        <div className="flex flex-wrap gap-2">
          {quickPicks.map((pick) => {
            const selected = country === pick.country && region === pick.region && !city;
            return (
              <button key={pick.label} type="button" aria-pressed={selected}
                onClick={() => { choose(pick); setSearch(''); }}
                className={`rounded-full border px-3 py-1.5 text-sm font-medium focus-visible:outline-sky-500 ${selected
                  ? 'border-sky-700 bg-sky-700 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-sky-300 hover:bg-sky-50'}`}>
                {pick.label}
              </button>
            );
          })}
        </div>
        <div role="radiogroup" aria-label="Country or region"
          className="max-h-60 space-y-3 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2">
          {groups.map(({label, places}) => (
            <div key={label} role="group" aria-label={label}>
              <p className="px-2 py-1 text-xs font-semibold text-slate-600">{label}</p>
              {places.map((place) => (
                <label key={`${place.country}:${place.region}`}
                  className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-slate-800 hover:bg-sky-50">
                  <input type="radio" name="rankfinder-location"
                    checked={place.country === country && place.region === region}
                    onChange={() => choose(place)} className="accent-sky-700" />
                  {place.label}
                </label>
              ))}
            </div>
          ))}
          {!groups.length && <p role="status" className="p-2 text-sm text-slate-600">No matching countries or regions.</p>}
        </div>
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
    </details>
  );
}
