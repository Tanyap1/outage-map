// Outage Assistant – a free chat helper (no AI service needed)
// Answers "any outages near me / in <city>?", "is <company> down?"
// and lets people report outages step by step.
// Uses data already loaded by app.js (state, CATEGORIES, ...).

(() => {
  // words the assistant understands
  const TYPE_WORDS = {
    power: /\b(power|electric\w*|hydro|blackout|lights?)\b/i,
    internet: /\b(internet|wi-?fi|online|broadband|connection|modem)\b/i,
    telecom: /\b(phone|cell\w*|mobile|landline|signal|calls?|texts?|sms|911|rogers|bell|telus|fido|koodo|virgin|freedom|vid[eé]otron|verizon|at&t|t-?mobile|xfinity|spectrum)\b/i,
    banking: /\b(bank\w*|debit|credit card|interac|atm|e-?transfer|payment\w*|rbc|td|bmo|cibc|scotia\w*|desjardins|tangerine|chase)\b/i,
    weather: /\b(weather|storm|snow|ice|freezing|wind|flood|warning|tornado|hurricane)\b/i,
  };
  const REPORT_WORDS = /\b(report|i have no|i've lost|we have no|we lost|i lost|is out at my|out at my|down for me|not working for me|my (power|internet|phone|wifi|cell|bank)|no (power|internet|signal|service|wifi))\b/i;
  const NEAR_ME = /\b(near me|my (area|location|place|house|home|street)|around me|here)\b/i;
  const YES = /^(y|yes|yep|yeah|ok|okay|sure|submit|send|correct|confirm)\b/i;
  const NO = /^(n|no|nope|cancel|stop|never ?mind)[.! ]*$/i;

  const label = (k) => `${CATEGORIES[k].icon} ${CATEGORIES[k].label}`;
  const short = (name) => String(name || '').split(',').slice(0, 2).join(',').trim();
  const typeIn = (text) => Object.keys(TYPE_WORDS).find((k) => TYPE_WORDS[k].test(text)) || null;
  let flow = null; // report in progress: { step, category, place, detail }

  // chat window
  const box = document.createElement('div');
  box.innerHTML = `
    <button id="chat-fab" title="Ask about outages">💬 Ask about outages</button>
    <section id="chat" hidden>
      <header><b>Outage Assistant</b><button id="chat-close" title="Close">×</button></header>
      <div id="chat-log"></div>
      <div id="chat-chips"></div>
      <form id="chat-form" autocomplete="off">
        <input id="chat-input" placeholder="e.g. Any outages in Hamilton?" />
        <button>Send</button>
      </form>
    </section>`;
  document.body.appendChild(box);
  const log = document.getElementById('chat-log');
  const chipsEl = document.getElementById('chat-chips');
  const input = document.getElementById('chat-input');

  function say(html, who = 'bot') {
    const div = document.createElement('div');
    div.className = `msg ${who}`;
    div.innerHTML = html;
    log.appendChild(div);
    log.scrollTop = log.scrollHeight;
    return div;
  }
  function chips(list) {
    chipsEl.innerHTML = list.map((c) => `<button type="button">${esc(c)}</button>`).join('');
    chipsEl.querySelectorAll('button').forEach((b) => (b.onclick = () => handle(b.textContent)));
  }
  const defaultChips = () => chips(['📍 Outages near me', 'Is Rogers down?', 'Any outages in Toronto?', '📣 Report an outage']);

  document.getElementById('chat-fab').onclick = () => {
    document.getElementById('chat').hidden = false;
    document.getElementById('chat-fab').hidden = true;
    if (!log.children.length) {
      say("Hi! I can tell you about outages near you or in any city in Canada or the US, check if a company is down, or help you report an outage. What would you like to know?");
      defaultChips();
    }
    input.focus();
  };
  document.getElementById('chat-close').onclick = () => {
    document.getElementById('chat').hidden = true;
    document.getElementById('chat-fab').hidden = false;
  };
  document.getElementById('chat-form').onsubmit = (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (text) handle(text);
    input.value = '';
  };

  // location helpers
  function myLocation() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error('Your browser cannot share location.'));
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = pos.coords.latitude, lon = pos.coords.longitude;
          let place = { name: 'Your location', lat, lon, state: '', country: '' };
          try {
            const r = await fetch(`/api/reverse?lat=${lat}&lon=${lon}`).then((x) => x.json());
            if (r && r.name) place = { ...r, lat, lon };
          } catch { /* keep coordinates only */ }
          resolve(place);
        },
        () => reject(new Error("I couldn't get your location. Allow location access in the browser, or just type your city.")),
        { timeout: 10000 }
      );
    });
  }

  // Pull a place name out of a sentence: "...in Hamilton, ON right now?" -> "Hamilton, ON"
  function placeIn(text) {
    const m = text.match(/\b(?:in|at|near|around|for|from)\s+([A-Za-zÀ-ÿ0-9 .'’-]+(?:,\s*[A-Za-zÀ-ÿ .]+)?)/i);
    if (!m) return null;
    return m[1].replace(/\b(right now|now|today|tonight|currently|please|area|region)\b.*$/i, '').replace(/[?.!]+$/, '').trim() || null;
  }

  async function findPlace(text) {
    if (NEAR_ME.test(text)) return myLocation();
    const q = placeIn(text);
    if (!q) return null;
    const [p] = await geocode(q);
    if (!p) throw new Error(`I couldn't find "${esc(q)}". Try "City, Province" or "City, State".`);
    return p;
  }

  // answers
  function companyMatch(text) {
    const t = ' ' + text.toLowerCase() + ' ';
    return (state.data?.services || []).find((s) => {
      const name = s.name.toLowerCase().replace(/\(.*?\)/g, '').trim();
      const first = name.split(/\s+/)[0];
      return t.includes(' ' + name) || (first.length >= 2 && new RegExp(`[^a-z]${first.replace(/[.*+?^${}()|[\]\\&]/g, '\\$&')}[^a-z]`).test(t));
    });
  }

  function answerCompany(svc) {
    const issues = (state.data?.outages || []).filter((o) => o.title.toLowerCase().startsWith(svc.name.toLowerCase()));
    const reports = (state.data?.outages || []).filter((o) => o.community && o.title.toLowerCase().includes(svc.name.split(' ')[0].toLowerCase()));
    let html;
    if (svc.state === 'issue') html = `⚠️ <b>${esc(svc.name)}</b> may be having problems: ${esc(svc.note)}.`;
    else if (svc.state === 'ok') html = `✅ <b>${esc(svc.name)}</b> looks OK right now (${esc(svc.note)}).`;
    else html = `❔ I can't check <b>${esc(svc.name)}</b> right now (${esc(svc.note)}).`;
    issues.forEach((o) => (html += `<br>• ${esc(o.detail)}`));
    if (reports.length) html += `<br>📣 ${reports.length} user report${reports.length > 1 ? 's' : ''}: ${reports.map((r) => esc(r.region)).join(', ')}`;
    html += `<br><span class="muted">This checks their website and status page, which can't confirm local network or ATM problems. If it's down for you, you can report it.</span>`;
    say(html);
    chips([`📣 Report ${svc.name} outage`, '📍 Outages near me']);
  }

  function answerPlace(place, onlyType) {
    selectCity(place); // shows it on the map + the side panel
    const all = state.data?.outages || [];
    const near = all.filter((o) => !/Nationwide/.test(o.region) && distanceKm(place, o) <= CITY_RADIUS_KM);
    const regional = all.filter((o) => !near.includes(o) && place.state && o.region && o.region.toLowerCase() === place.state.toLowerCase());
    const national = all.filter((o) => /Nationwide/.test(o.region));
    const local = [...near, ...regional].filter((o) => !onlyType || o.category === onlyType);

    const lines = Object.keys(CATEGORIES).filter((k) => k !== 'community' && (!onlyType || k === onlyType)).map((k) => {
      const list = local.filter((o) => o.category === k);
      if (!list.length) return `${label(k)}: none reported`;
      const biggest = list.filter((o) => o.customers).sort((a, b) => b.customers - a.customers)[0];
      const extra = biggest ? ` (largest: ${biggest.customers.toLocaleString()} customers)` : ` – ${esc(list[0].title)}`;
      return `<b>${label(k)}: ${list.length}</b>${extra}`;
    });

    const where = esc(short(place.name));
    let html = local.length
      ? `📍 <b>${where}</b>: ${local.length} active ${onlyType ? CATEGORIES[onlyType].label.toLowerCase() + ' ' : ''}issue${local.length > 1 ? 's' : ''} within ${CITY_RADIUS_KM} km or ${esc(place.state || 'region')}-wide:<br>${lines.join('<br>')}`
      : `📍 <b>${where}</b>: ✅ no ${onlyType ? CATEGORIES[onlyType].label.toLowerCase() + ' ' : ''}outages reported within ${CITY_RADIUS_KM} km.${onlyType ? '' : '<br>' + lines.join('<br>')}`;
    const nat = national.filter((o) => !onlyType || o.category === onlyType);
    if (nat.length) html += `<br><br>Company-wide issues: ${nat.map((o) => esc(o.title)).join('; ')}`;
    html += `<br><span class="muted">I've marked it on the map. Something down that isn't listed? You can report it.</span>`;
    say(html);
    chips(['📣 Report an outage here', 'Is Rogers down?', 'Any outages in Toronto?']);
    lastPlace = place;
  }
  let lastPlace = null;

  // report flow
  async function startReport(text) {
    flow = { step: 'category', category: typeIn(text), place: null, detail: '' };
    const svc = companyMatch(text);
    if (svc) flow.detail = `${svc.name} not working`;
    if (flow.category === 'weather') flow.category = null; // weather isn't reportable
    if (/\bhere$/i.test(text) && lastPlace) flow.place = lastPlace; // "report an outage here" after a lookup
    else {
      try { flow.place = await findPlace(text); } catch (e) { say(e.message); }
    }
    nextReportStep();
  }

  function nextReportStep() {
    if (!flow.category) {
      flow.step = 'category';
      say('What kind of outage is it?');
      return chips(['⚡ Power', '🌐 Internet', '📞 Phone / mobile', '🏦 Banking', 'Cancel']);
    }
    if (!flow.place) {
      flow.step = 'place';
      say('Where is it? Type a city (e.g. <i>Hamilton, ON</i>) or share your location.');
      return chips(['📍 Use my location', 'Cancel']);
    }
    if (!flow.detail) {
      flow.step = 'detail';
      say('Briefly, what\'s happening? (e.g. "No power on my street since 2 pm", "Rogers no signal")');
      return chips(['Skip', 'Cancel']);
    }
    flow.step = 'confirm';
    say(`Please confirm your report:<br>• Type: <b>${label(flow.category)}</b><br>• Place: <b>${esc(short(flow.place.name))}</b><br>• Details: ${esc(flow.detail || '—')}<br>Submit it to the map?`);
    chips(['Yes, submit', 'Cancel']);
  }

  async function continueReport(text) {
    if (NO.test(text) || /^cancel$/i.test(text)) {
      flow = null;
      say('OK, report cancelled.');
      return defaultChips();
    }
    if (flow.step === 'category') {
      flow.category = /phone|mobile/i.test(text) ? 'telecom' : typeIn(text);
      if (!flow.category || flow.category === 'weather') return say('Please pick Power, Internet, Phone or Banking.');
    } else if (flow.step === 'place') {
      try {
        if (/my location|near me|here/i.test(text)) flow.place = await myLocation();
        else {
          const [p] = await geocode(text);
          if (!p) return say(`I couldn't find "${esc(text)}". Try "City, Province".`);
          flow.place = p;
        }
      } catch (e) { return say(e.message); }
    } else if (flow.step === 'detail') {
      flow.detail = /^skip$/i.test(text) ? 'Reported in chat' : text.slice(0, 300);
    } else if (flow.step === 'confirm') {
      if (!YES.test(text)) return say('Type <b>yes</b> to submit or <b>cancel</b> to stop.');
      return submitReport();
    }
    nextReportStep();
  }

  async function submitReport() {
    const f = flow;
    flow = null;
    try {
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: f.category,
          title: f.detail && f.detail !== 'Reported in chat' ? f.detail.slice(0, 80) : `${CATEGORIES[f.category].label} outage`,
          detail: f.detail,
          place: short(f.place.name),
          lat: f.place.lat, lon: f.place.lon,
        }),
      });
      if (!res.ok) throw new Error();
      await load();
      map.flyTo([f.place.lat, f.place.lon], 10);
      say(`✅ Thanks! Your report is on the map for the next 6 hours. Others nearby will see it.<br><span class="muted">If it's an emergency or a downed power line, call 911.</span>`);
    } catch {
      say('Sorry, the report could not be saved. Is the server still running?');
    }
    defaultChips();
  }

  // main brain
  async function handle(raw) {
    const text = raw.replace(/^[📍📣⚡🌐📞🏦]\s*/u, '').trim();
    say(esc(raw), 'me');
    chipsEl.innerHTML = '';
    const thinking = say('<span class="muted">…</span>');
    try {
      if (!state.data) await load();
      if (flow) return await continueReport(text);

      if (/^(hi|hello|hey|bonjour|help|\?)\b/i.test(text)) {
        say('Try: "Any outages near me?", "Is the power out in Ottawa?", "Is TD down?" or "Report an outage".');
        return defaultChips();
      }
      if (/report/i.test(text) || REPORT_WORDS.test(text)) return await startReport(text);

      const svc = companyMatch(text);
      const place = await findPlace(text);
      if (place) return answerPlace(place, typeIn(text));
      if (svc) return answerCompany(svc);

      // Maybe the whole message is just a city name
      if (text.split(/\s+/).length <= 4 && !typeIn(text)) {
        const [p] = await geocode(text);
        if (p) return answerPlace(p, null);
      }
      if (typeIn(text) && lastPlace) return answerPlace(lastPlace, typeIn(text));
      say("I didn't quite get that. Ask about a place (\"outages in Calgary?\"), a company (\"is Bell down?\"), or say \"report an outage\".");
      defaultChips();
    } catch (e) {
      say(esc(e.message || 'Something went wrong.'));
      defaultChips();
    } finally {
      thinking.remove();
    }
  }
})();