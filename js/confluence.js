// Fetches a Confluence page's content in storage format via the real Confluence REST API, when a
// base URL and credentials are configured. Falls back to a small set of local sample documents
// (realistic Confluence storage-format HTML) when no live Confluence is reachable, which is the
// expected case for a hackathon demo/grading environment with no Confluence instance behind it.
//
// Swapping this for a Forge `api.asApp().requestConfluence(...)` call (inside an actual Forge app) is
// a drop-in replacement for `fetchConfluencePage`: same input (page id or URL), same output shape
// ({ title, url, html }).

const SAMPLES = {
  gearbox: {
    title: 'Gearbox assembly', url: '#confluence/gearbox-assembly',
    html: `
      <h2>2. Assembly procedure</h2>
      <ol>
        <li>Place the housing on the bench with the flanged side facing left.</li>
        <li>Lay the key into the keyway slot on the shaft before inserting the shaft.</li>
        <li>Insert the shaft through the housing bore with the shoulder collar on the left, after the key is fitted. Do not fit the gear onto the shaft before this step: the gear is wider than the housing bore and will not pass through it.</li>
        <li>Line up the gear keyway with the key, then slide the gear onto the shaft until it seats against the shoulder.</li>
        <li>Snap the retaining ring into its groove in the bore before the bearing is pressed in.</li>
        <li>Press the 35mm bearing into the housing bore from the open end, up against the retaining ring. Do not fit the cover onto the shaft before this step: once the cover is on, the open end is sealed and the bearing can no longer be pressed in.</li>
        <li>Fit the end cover over the shaft.</li>
        <li>Tighten the 6 bolts in a star pattern (opposite corners first).</li>
      </ol>`,
  },
  pump: {
    title: 'Pump maintenance', url: '#confluence/pump-maintenance',
    html: `
      <h2>3. Reassembly</h2>
      <ol>
        <li>Set the pump casing on the bench with the inlet port facing left.</li>
        <li>Insert the impeller shaft through the casing bore with the drive collar on the left.</li>
        <li>Slide the 60mm impeller onto the shaft until it seats against the shoulder, after the shaft is inserted.</li>
        <li>Fit the mechanical seal into the casing bore before the bushing is installed.</li>
        <li>Press the bushing into the casing bore, up against the seal.</li>
        <li>Fit the end plate over the shaft.</li>
        <li>Tighten the 4 screws evenly in a star pattern.</li>
      </ol>
      <h2>4. Notes</h2>
      <p>If the impeller is reversed, it will not clear the casing wall.</p>`,
  },
  conveyor: {
    title: 'Conveyor roller replacement', url: '#confluence/conveyor-roller',
    html: `
      <h2>1. Remove and replace the roller</h2>
      <ol>
        <li>Place the frame bracket on the bench with the bearing seat facing left.</li>
        <li>Fit the drive pin into the roller shaft slot before the shaft is inserted.</li>
        <li>Insert the roller shaft into the bracket bore with the collar on the left, after the pin is fitted.</li>
        <li>Slide the 40mm sprocket onto the shaft until it seats against the shoulder.</li>
        <li>Press the bushing into the bracket bore from the open end.</li>
        <li>Fit the end cap over the shaft.</li>
        <li>Tighten the 4 bolts in a star pattern.</li>
      </ol>`,
  },
};

export const SAMPLE_IDS = Object.keys(SAMPLES);
export const sampleMeta = id => ({ title: SAMPLES[id]?.title, url: SAMPLES[id]?.url });

// Real Confluence REST call. `cfg` = { baseUrl, pageId, email, apiToken }. Requires CORS access from
// the browser to the Confluence host, which a real deployment would normally proxy through a Forge
// backend resolver instead of calling directly from the client.
async function fetchLiveConfluencePage({ baseUrl, pageId, email, apiToken }) {
  const url = `${baseUrl.replace(/\/$/, '')}/wiki/rest/api/content/${pageId}?expand=body.storage,title`;
  const headers = { Accept: 'application/json' };
  if (email && apiToken) headers.Authorization = 'Basic ' + btoa(`${email}:${apiToken}`);
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`Confluence API returned ${res.status}`);
  const json = await res.json();
  return { title: json.title, url: `${baseUrl}/wiki${json._links?.webui || ''}`, html: json.body.storage.value };
}

// `source` is either { live: { baseUrl, pageId, email, apiToken } } to hit a real Confluence instance,
// or { sample: 'gearbox' | 'pump' | 'conveyor' } to use a local document, or { pasted: html } for a
// user-supplied Confluence export. Always returns { title, url, html }.
export async function fetchConfluencePage(source) {
  if (source.live) return fetchLiveConfluencePage(source.live);
  if (source.pasted) return { title: source.title || 'Pasted document', url: '#pasted', html: source.pasted };
  const sample = SAMPLES[source.sample];
  if (!sample) throw new Error(`Unknown sample document: ${source.sample}`);
  return sample;
}
