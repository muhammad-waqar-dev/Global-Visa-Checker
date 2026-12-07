const $ = (id) => document.getElementById(id);
const send = (msg) => chrome.runtime.sendMessage(msg);
const OPTIONS = ['autoDetect', 'showPossible', 'showInfo', 'showCommunity', 'dimOthers'];
const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

let state = null;
const openRegions = new Set();

function fmtDate(iso) {
  return iso ? new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '';
}

function countryItem(c) {
  const on = state.settings.countries.includes(c.id);
  const li = document.createElement('li');
  li.dataset.search = fold(`${c.name} ${c.countryNames.join(' ')} ${c.id}`);
  li.innerHTML = '<label><input type="checkbox"><span class="flag"></span><span><span class="cname"></span><span class="meta"></span></span></label>';
  const box = li.querySelector('input');
  box.checked = on;
  box.value = c.id;
  box.addEventListener('change', () => save());
  li.querySelector('.flag').textContent = c.flag;
  li.querySelector('.cname').textContent = c.name;

  let meta;
  if (c.type === 'register') {
    const d = state.datasets[c.id];
    meta = !on ? c.badge
      : d?.error ? `Couldn't load data: ${d.error}`
      : d ? `${c.badge} · ${d.count.toLocaleString()} names · ${fmtDate(d.generatedAt)}`
      : c.badge;
  } else if (on && !state.settings.showInfo) {
    meta = 'No sponsor list: no green badges';
    li.querySelector('.meta').classList.add('nolist');
  } else {
    meta = c.visa;
  }
  li.querySelector('.meta').textContent = meta;
  return li;
}

// Explain when the selection can't produce green badges (e.g. only Russia selected).
function renderNotice() {
  const sel = state.countries.filter((c) => state.settings.countries.includes(c.id));
  const noList = sel.filter((c) => c.type === 'info');
  const withList = state.countries.filter((c) => c.type === 'register').map((c) => c.name).join(', ');
  const n = $('notice');
  let text = '';
  if (!sel.length) {
    text = 'Select at least one country.';
  } else if (noList.length === sel.length) {
    const names = noList.length <= 3 ? noList.map((c) => c.name).join(', ') : `${noList.length} selected countries`;
    text = `${names} ${noList.length === 1 ? "doesn't" : "don't"} publish a list of sponsoring companies, so no green badges can appear. ` +
      `Green badges are available for: ${withList}.` +
      (state.settings.showInfo ? '' : ' Turn on "Also show country info" to see the work-visa route instead.') +
      (state.settings.showCommunity ? '' : ' "Also show community reports" can add user-reported sponsors.');
  } else if (noList.length && !state.settings.showInfo) {
    const one = noList.length === 1;
    const who = noList.length <= 3 ? noList.map((c) => c.name).join(', ') : `${noList.length} of your selected countries`;
    text = `${who} ${one ? 'has' : 'have'} no sponsor list, so ${one ? 'it' : 'they'} won't show green badges.`;
  }
  n.textContent = text;
  n.hidden = !text;
}

function render() {
  const regs = state.countries.filter((c) => c.type === 'register');
  $('registers').querySelector('ul').replaceChildren(...regs.map(countryItem));

  const wrap = $('regions');
  wrap.replaceChildren();
  for (const [code, label] of Object.entries(state.regions)) {
    const list = state.countries.filter((c) => c.type === 'info' && c.region === code);
    if (!list.length) continue;
    const sel = list.filter((c) => state.settings.countries.includes(c.id)).length;
    const det = document.createElement('details');
    det.dataset.region = code;
    det.open = openRegions.has(code);
    det.addEventListener('toggle', () => (det.open ? openRegions.add(code) : openRegions.delete(code)));
    det.innerHTML = '<summary><span class="rname"></span><span class="n"></span>' +
      '<button type="button" data-act="all">All</button><button type="button" data-act="none">None</button></summary><ul></ul>';
    det.querySelector('.rname').textContent = label;
    det.querySelector('.n').textContent = `${sel}/${list.length}`;
    for (const btn of det.querySelectorAll('button')) {
      btn.addEventListener('click', (e) => {
        e.preventDefault(); // don't toggle the <details>
        det.querySelectorAll('ul input').forEach((i) => { i.checked = btn.dataset.act === 'all'; });
        save();
      });
    }
    det.querySelector('ul').append(...list.map(countryItem));
    wrap.appendChild(det);
  }
  $('selCount').textContent = `${state.settings.countries.length} selected`;
  renderNotice();
  applySearch();
}

function applySearch() {
  const q = fold($('search').value.trim());
  let shown = 0;
  for (const li of document.querySelectorAll('#list li')) {
    const hit = !q || li.dataset.search.includes(q);
    li.hidden = !hit;
    if (hit) shown++;
  }
  for (const det of document.querySelectorAll('#regions details')) {
    const any = [...det.querySelectorAll('li')].some((li) => !li.hidden);
    det.hidden = !any;
    if (q) det.open = any; else det.open = openRegions.has(det.dataset.region);
  }
  $('noResults').hidden = shown > 0;
}

async function save() {
  const countries = [...document.querySelectorAll('#list input:checked')].map((i) => i.value);
  await chrome.storage.sync.set({ countries });
  load();
}

async function load() {
  const s = await send({ type: 'status' });
  if (!s || s.error) { $('msg').textContent = s?.error || 'Background not ready'; return; }
  state = s;
  render();
  for (const k of OPTIONS) $(k).checked = !!s.settings[k];
  $('refresh').title = s.remote ? 'Download the latest lists' : 'Reload the lists bundled with the extension';
}

for (const k of OPTIONS) {
  // Re-render so the notice and country labels follow the options.
  $(k).addEventListener('change', async (e) => { await chrome.storage.sync.set({ [k]: e.target.checked }); load(); });
}
$('search').addEventListener('input', applySearch);

$('refresh').addEventListener('click', async () => {
  const btn = $('refresh');
  btn.disabled = true;
  $('msg').textContent = 'Refreshing…';
  const s = await send({ type: 'refresh' });
  btn.disabled = false;
  $('msg').textContent = s?.error ? s.error : 'Up to date';
  if (!s?.error) { state = s; render(); }
});

load();
