// Small touches for the Home page and sidebar: country flags, the weather where the hub is, and a
// world map of hubs. Weather and map positions come from Open-Meteo (open-meteo.com), a free
// weather service that needs no account; only the hub's city and country are sent to it.
import { countryCode } from './countries.js';

/* ---------- Flags (SVGs from the flag-icons package, MIT licence) ---------- */
const FLAGS = import.meta.glob('/node_modules/flag-icons/flags/4x3/*.svg', { query: '?no-inline', import: 'default', eager: true });
export function flag(country) {
  const c = countryCode(country), url = c && FLAGS[`/node_modules/flag-icons/flags/4x3/${c}.svg`];
  return url ? `<img class="flag" src="${url}" alt="" title="${country.replace(/[<>&"]/g, '')}" width="18" height="13">` : '';
}

/* ---------- Where the hub is ---------- */
// Latitude and longitude for a city, preferring a match in the given country
export async function locate(city, country) {
  if (!city) return null;
  const cc = countryCode(country).toUpperCase();
  const u = new URL('https://geocoding-api.open-meteo.com/v1/search');
  u.search = new URLSearchParams({ name: city, count: '10', language: 'en', format: 'json', ...(cc ? { countryCode: cc } : {}) });
  const r = await fetch(u).then(x => x.json());
  const hit = (r.results || [])[0];
  return hit ? { lat: +hit.latitude.toFixed(4), lon: +hit.longitude.toFixed(4) } : null;
}

/* ---------- Weather ---------- */
const FAHRENHEIT = ['us', 'lr', 'bs', 'bz', 'ky', 'pw', 'fm', 'mh', 'pr', 'gu', 'vi', 'as', 'mp'];
const SKY = [[0, 'clear'], [1, 'mostly clear'], [2, 'partly cloudy'], [3, 'cloudy'], [48, 'fog'], [55, 'drizzle'], [57, 'freezing drizzle'],
  [61, 'light rain'], [63, 'rain'], [65, 'heavy rain'], [67, 'freezing rain'], [71, 'light snow'], [73, 'snow'], [75, 'heavy snow'], [77, 'snow'],
  [80, 'light showers'], [81, 'showers'], [82, 'heavy showers'], [86, 'snow showers'], [95, 'thunderstorms'], [99, 'thunderstorms with hail']];
const sky = code => (SKY.find(([c]) => code <= c) || [0, ''])[1];
const cache = {};
// { temp: '45°F', sky: 'light rain', next: ['sunset', '2026-12-23T16:21'] } for a place, refreshed every 20 minutes
export async function weather(lat, lon, country) {
  const f = FAHRENHEIT.includes(countryCode(country)), key = [lat, lon, f].join();
  if (cache[key] && Date.now() - cache[key].at < 20 * 60000) return cache[key].data;
  const u = new URL('https://api.open-meteo.com/v1/forecast');
  u.search = new URLSearchParams({ latitude: lat, longitude: lon, current: 'temperature_2m,weather_code', daily: 'sunrise,sunset', timezone: 'auto', forecast_days: '2', ...(f ? { temperature_unit: 'fahrenheit' } : {}) });
  const r = await fetch(u).then(x => x.json());
  if (!r.current) throw new Error('No weather');
  const now = r.current.time, d = r.daily;
  // The next sunrise or sunset at the hub, in its local time
  const next = [['sunrise', d.sunrise[0]], ['sunset', d.sunset[0]], ['sunrise', d.sunrise[1]], ['sunset', d.sunset[1]]].find(([, t]) => t > now);
  const data = { temp: `${Math.round(r.current.temperature_2m)}°${f ? 'F' : 'C'}`, sky: sky(r.current.weather_code), next };
  cache[key] = { at: Date.now(), data };
  return data;
}

/* ---------- World map ---------- */
// The outline of the land, loaded only when the map is first shown
const W = 720, TOP = 84, BOTTOM = -58, H = (TOP - BOTTOM) * 2;
export const project = (lat, lon) => [((lon + 180) / 360) * W, ((TOP - lat) / (TOP - BOTTOM)) * H];
let land = null, loading = null;
export const worldReady = () => land;
export function loadWorld() {
  loading ??= Promise.all([import('world-atlas/land-110m.json'), import('topojson-client')]).then(([topo, { feature }]) => {
    const t = topo.default || topo, geo = feature(t, t.objects.land);
    const polys = geo.features.flatMap(f => f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates);
    land = polys.map(rings => rings.map(ring => {
      let d = '', prev = null;
      for (const [lon, lat] of ring) {
        const [x, y] = project(lat, lon);
        // Lines that would wrap around the whole map start afresh on the other side
        d += (!prev || Math.abs(x - prev) > W / 2 ? 'M' : 'L') + x.toFixed(1) + ',' + y.toFixed(1);
        prev = x;
      }
      return d + 'Z';
    }).join('')).join('');
    return land;
  });
  return loading;
}
// dots: [{ lat, lon, label, me }]
// A map pin whose point sits on the hub's location; its round head (and, for your hub, a pulse) is above it
const PIN_R = 4.4, PIN_H = 11.5;
const PIN = `M0 0C${-PIN_R * .55} ${-PIN_H * .45} ${-PIN_R} ${-PIN_H + PIN_R * .75} ${-PIN_R} ${-PIN_H}A${PIN_R} ${PIN_R} 0 1 1 ${PIN_R} ${-PIN_H}C${PIN_R} ${-PIN_H + PIN_R * .75} ${PIN_R * .55} ${-PIN_H * .45} 0 0Z`;
export function worldMap(dots) {
  return `<svg class="worldmap" viewBox="0 0 ${W} ${H}" role="img" aria-label="Map of hubs on Hubkeeper">
    <path class="land" d="${land}"/>
    ${[...dots].sort((a, b) => (a.me ? 1 : 0) - (b.me ? 1 : 0) || b.lat - a.lat).map(d => { const [x, y] = project(d.lat, d.lon); return `<g class="pin${d.me ? ' me' : ''}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})${d.me ? '' : ' scale(.82)'}"><title>${d.label}</title>${d.me ? `<circle class="halo" cy="${-PIN_H}" r="${PIN_R}"/>` : ''}<path d="${PIN}"/><circle class="eye" cy="${-PIN_H}" r="${PIN_R * .4}"/></g>`; }).join('')}
  </svg>`;
}
