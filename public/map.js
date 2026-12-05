const LEAFLET_CSS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
const LEAFLET_JS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
const DEFAULT_CENTER = [18.4975, 73.9350];
const DEFAULT_DEMO_HOME = { lat: 18.4975, lng: 73.9350 };
const TILE_ATTR = "&copy; OpenStreetMap contributors";

let leafletPromise = null;
let rulesData = {
  distance: {
    primary_radius_km: 1,
    secondary_radius_km: 3,
    home_pin_max_tries: 5,
    max_schools_selectable: 10,
  },
};

const state = {
  root: null,
  map: null,
  tileLayer: null,
  homeMarker: null,
  circle1km: null,
  circle3km: null,
  schoolLayer: null,
  markerByKey: new Map(),
  lastHome: null,
  showAll: false,
  loading: false,
  errorHome: null,
  themeObserver: null,
  initialized: false,
};

function tr(key, fallback, vars) {
  const raw = window.App?.t?.(key);
  let text = raw && raw !== key ? raw : fallback;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replaceAll(`{${k}}`, String(v));
    }
  }
  return text;
}

function getTheme() {
  const attr = document.documentElement.getAttribute("data-theme");
  if (attr === "dark" || attr === "light") return attr;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function getCssVar(name, fallback) {
  const val = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return val || fallback;
}

// CARTO basemaps now need an API key; OSM tiles are keyless. Dark mode = CSS filter (.map-dark).
function getTileUrl() {
  return "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
}

function injectStyles() {
  if (document.getElementById("map-module-styles")) return;
  const style = document.createElement("style");
  style.id = "map-module-styles";
  style.textContent = `
    .map-screen {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .map-header-title {
      font-size: 28px;
      font-weight: 600;
      line-height: 1.25;
      margin: 0 0 4px 0;
      color: var(--text);
    }
    .map-header-sub {
      font-size: 15px;
      color: var(--text-muted);
      margin: 0;
    }
    .map-warn-card {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 8px;
    }
    .map-warn-text {
      font-size: 14px;
      color: var(--text);
      margin: 0;
    }
    .map-canvas {
      width: 100%;
      height: 360px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--bg-subtle);
      overflow: hidden;
      z-index: 0;
    }
    @media (min-width: 640px) {
      .map-canvas {
        height: 440px;
      }
    }
    .map-controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .map-controls .btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .map-hint {
      font-size: 13px;
      color: var(--text-muted);
      margin-left: auto;
    }
    @media (max-width: 520px) {
      .map-hint {
        margin-left: 0;
        width: 100%;
      }
    }
    .map-stats {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
    }
    .map-stat-card {
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .map-stat-label {
      font-size: 13px;
      color: var(--text-muted);
      line-height: 1.3;
    }
    .map-stat-value {
      font-family: "Geist Mono", monospace;
      font-size: 22px;
      font-weight: 600;
      line-height: 1.2;
      color: var(--text);
    }
    .map-list-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .map-section-title {
      font-size: 18px;
      font-weight: 600;
      margin: 0;
      color: var(--text);
    }
    .map-school-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .map-school-row {
      width: 100%;
      text-align: left;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 12px 16px;
      min-height: 44px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      cursor: pointer;
      color: inherit;
      font: inherit;
      transition: border-color 150ms ease-out;
    }
    .map-school-row:hover {
      border-color: var(--border-strong);
    }
    .map-school-row:focus-visible {
      outline: 2px solid var(--focus);
      outline-offset: 2px;
    }
    .map-school-info {
      min-width: 0;
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .map-school-name {
      font-size: 15px;
      font-weight: 500;
      color: var(--text);
      line-height: 1.35;
    }
    .map-school-addr {
      font-size: 13px;
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .map-school-meta {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 4px;
      flex-shrink: 0;
    }
    .map-school-dist {
      font-family: "Geist Mono", monospace;
      font-size: 14px;
      font-weight: 500;
      color: var(--text);
      white-space: nowrap;
    }
    .map-badge-inline {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      white-space: nowrap;
    }
    .map-badge-neutral {
      background: var(--bg-subtle);
      color: var(--text-muted);
      border: 1px solid var(--border);
    }
    .map-rules-note {
      font-size: 13px;
      color: var(--text-muted);
      line-height: 1.5;
      margin: 0;
    }
    .map-rules-note ul {
      margin: 6px 0 0 0;
      padding-left: 18px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .map-home-pin {
      width: 28px;
      height: 28px;
      border-radius: 999px;
      background: var(--text);
      color: var(--bg);
      border: 2px solid var(--bg);
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .map-error-box {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .leaflet-popup-content-wrapper,
    .leaflet-popup-tip {
      background: var(--surface);
      color: var(--text);
      border: 1px solid var(--border);
      box-shadow: none;
    }
    .leaflet-popup-content {
      margin: 12px 14px;
      font-family: "Geist", "Noto Sans Devanagari", system-ui, sans-serif;
      font-size: 13px;
      line-height: 1.45;
    }
    @media (prefers-reduced-motion: reduce) {
      .map-school-row {
        transition: none;
      }
    }
  `;
  document.head.appendChild(style);
}

function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (leafletPromise) return leafletPromise;

  leafletPromise = new Promise((resolve, reject) => {
    if (!document.querySelector(`link[href="${LEAFLET_CSS}"]`)) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = LEAFLET_CSS;
      document.head.appendChild(link);
    }

    const existingScript = document.querySelector(`script[src="${LEAFLET_JS}"]`);
    if (existingScript) {
      existingScript.addEventListener("load", () => resolve(window.L), { once: true });
      existingScript.addEventListener("error", reject, { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = LEAFLET_JS;
    script.async = true;
    script.onload = () => resolve(window.L);
    script.onerror = () => reject(new Error("Failed to load map library"));
    document.head.appendChild(script);
  });

  return leafletPromise;
}

function svgIcon(type) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("width", "16");
  svg.setAttribute("height", "16");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.5");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");

  const paths = {
    locate: [
      "M12 2v3",
      "M12 19v3",
      "M2 12h3",
      "M19 12h3",
      "M12 12m-5 0a5 5 0 1 0 10 0a5 5 0 1 0 -10 0",
    ],
    home: [
      "M3 10.5L12 3l9 7.5",
      "M5 9.5V20h14V9.5",
      "M9 20v-6h6v6",
    ],
    alert: [
      "M12 9v4",
      "M12 17h.01",
      "M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z",
    ],
    check: ["M20 6L9 17l-5-5"],
    circle: ["M12 12m-8 0a8 8 0 1 0 16 0a8 8 0 1 0 -16 0"],
    info: [
      "M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0",
      "M12 16v-4",
      "M12 8h.01",
    ],
  };

  for (const d of paths[type] || paths.info) {
    const p = document.createElementNS(ns, "path");
    p.setAttribute("d", d);
    svg.appendChild(p);
  }
  return svg;
}

function zoneMeta(zone) {
  if (zone === "1km") {
    return {
      cls: "badge ok map-badge-inline",
      icon: "check",
      label: tr("map_zone_1km", "Priority (1 km)"),
      color: () => getCssVar("--ok", "#0f7b3e"),
    };
  }
  if (zone === "3km") {
    return {
      cls: "badge warn map-badge-inline",
      icon: "alert",
      label: tr("map_zone_3km", "1-3 km"),
      color: () => getCssVar("--warn", "#a35200"),
    };
  }
  return {
    cls: "badge map-badge-neutral map-badge-inline",
    icon: "info",
    label: tr("map_zone_far", "Beyond 3 km: transport at your cost"),
    color: () => getCssVar("--text-faint", "#8f8f8f"),
  };
}

function buildZoneBadge(zone) {
  const meta = zoneMeta(zone);
  const span = document.createElement("span");
  span.className = meta.cls;
  span.appendChild(svgIcon(meta.icon));
  const txt = document.createElement("span");
  txt.textContent = meta.label;
  span.appendChild(txt);
  return span;
}

function buildPopupElement(school) {
  const wrap = document.createElement("div");
  wrap.style.display = "flex";
  wrap.style.flexDirection = "column";
  wrap.style.gap = "6px";

  const title = document.createElement("div");
  title.style.fontWeight = "600";
  title.style.fontSize = "14px";
  title.textContent = school.name;

  const addr = document.createElement("div");
  addr.style.color = "var(--text-muted)";
  addr.style.fontSize = "12px";
  addr.textContent = school.address;

  const footer = document.createElement("div");
  footer.style.display = "flex";
  footer.style.alignItems = "center";
  footer.style.justifyContent = "space-between";
  footer.style.gap = "8px";
  footer.style.marginTop = "2px";

  const dist = document.createElement("span");
  dist.className = "kbd-mono";
  dist.style.fontFamily = '"Geist Mono", monospace';
  dist.style.fontWeight = "500";
  dist.textContent = `${Number(school.distanceKm).toFixed(2)} km`;

  footer.appendChild(dist);
  footer.appendChild(buildZoneBadge(school.zone));

  wrap.appendChild(title);
  wrap.appendChild(addr);
  wrap.appendChild(footer);
  return wrap;
}

function applyThemeToMap() {
  const L = window.L;
  if (!state.map || !L) return;

  state.map.getContainer().classList.toggle("map-dark", getTheme() === "dark");

  const okColor = getCssVar("--ok", "#0f7b3e");
  const warnColor = getCssVar("--warn", "#a35200");

  if (state.circle1km) {
    state.circle1km.setStyle({ color: okColor, fillColor: okColor });
  }
  if (state.circle3km) {
    state.circle3km.setStyle({ color: warnColor, fillColor: warnColor });
  }

  if (window.App?.schools?.schools) {
    for (const s of window.App.schools.schools) {
      const marker = state.markerByKey.get(`${s.name}|${s.lat}|${s.lng}`);
      if (marker) {
        const c = zoneMeta(s.zone).color();
        marker.setStyle({ color: c, fillColor: c });
      }
    }
  }
}

function drawHomeAndCircles(lat, lng) {
  const L = window.L;
  if (!state.map || !L) return;

  const primaryKm = rulesData.distance?.primary_radius_km ?? 1;
  const secondaryKm = rulesData.distance?.secondary_radius_km ?? 3;
  const okColor = getCssVar("--ok", "#0f7b3e");
  const warnColor = getCssVar("--warn", "#a35200");

  if (state.homeMarker) state.homeMarker.remove();
  if (state.circle1km) state.circle1km.remove();
  if (state.circle3km) state.circle3km.remove();

  const iconEl = document.createElement("div");
  iconEl.className = "map-home-pin";
  iconEl.appendChild(svgIcon("home"));

  const homeIcon = L.divIcon({
    html: iconEl.outerHTML,
    className: "",
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });

  state.circle3km = L.circle([lat, lng], {
    radius: secondaryKm * 1000,
    color: warnColor,
    weight: 1.5,
    dashArray: "6 6",
    fillColor: warnColor,
    fillOpacity: 0.04,
  }).addTo(state.map);

  state.circle1km = L.circle([lat, lng], {
    radius: primaryKm * 1000,
    color: okColor,
    weight: 1.5,
    fillColor: okColor,
    fillOpacity: 0.08,
  }).addTo(state.map);

  state.homeMarker = L.marker([lat, lng], {
    icon: homeIcon,
    zIndexOffset: 500,
  }).addTo(state.map);

  state.map.invalidateSize();
  state.map.fitBounds(state.circle3km.getBounds(), { padding: [16, 16] });
}

function plotSchoolMarkers(schools) {
  const L = window.L;
  if (!state.map || !L) return;

  if (state.schoolLayer) {
    state.schoolLayer.clearLayers();
  } else {
    state.schoolLayer = L.layerGroup().addTo(state.map);
  }
  state.markerByKey.clear();

  for (const school of schools) {
    const c = zoneMeta(school.zone).color();
    const marker = L.circleMarker([school.lat, school.lng], {
      radius: 6,
      color: c,
      weight: 1.5,
      fillColor: c,
      fillOpacity: 0.85,
    });
    marker.bindPopup(() => buildPopupElement(school));
    marker.addTo(state.schoolLayer);
    state.markerByKey.set(`${school.name}|${school.lat}|${school.lng}`, marker);
  }
}

function renderSummaryAndList() {
  if (!state.root) return;
  const summaryEl = state.root.querySelector("#map-summary");
  const listWrapEl = state.root.querySelector("#map-list-wrap");
  if (!summaryEl || !listWrapEl) return;

  summaryEl.replaceChildren();
  listWrapEl.replaceChildren();

  if (state.loading) {
    for (let i = 0; i < 3; i++) {
      const card = document.createElement("div");
      card.className = "card map-stat-card";
      const s1 = document.createElement("div");
      s1.className = "skeleton";
      s1.style.height = "14px";
      s1.style.width = "70%";
      const s2 = document.createElement("div");
      s2.className = "skeleton";
      s2.style.height = "26px";
      s2.style.width = "40%";
      card.append(s1, s2);
      summaryEl.appendChild(card);
    }

    const list = document.createElement("div");
    list.className = "map-school-list";
    for (let i = 0; i < 4; i++) {
      const row = document.createElement("div");
      row.className = "card";
      row.style.display = "flex";
      row.style.flexDirection = "column";
      row.style.gap = "8px";
      const a = document.createElement("div");
      a.className = "skeleton";
      a.style.height = "16px";
      a.style.width = "65%";
      const b = document.createElement("div");
      b.className = "skeleton";
      b.style.height = "12px";
      b.style.width = "85%";
      row.append(a, b);
      list.appendChild(row);
    }
    listWrapEl.appendChild(list);
    return;
  }

  if (state.errorHome) {
    const errCard = document.createElement("div");
    errCard.className = "card map-error-box";
    const msg = document.createElement("span");
    msg.textContent = tr("error_network", "Network is slow, please try again");
    const retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "btn btn-secondary";
    retryBtn.textContent = tr("try_again", "Try again");
    retryBtn.addEventListener("click", () => {
      const { lat, lng } = state.errorHome;
      setHome(lat, lng);
    });
    errCard.append(msg, retryBtn);
    listWrapEl.appendChild(errCard);
    return;
  }

  const data = window.App?.schools;
  if (!data) {
    const empty = document.createElement("div");
    empty.className = "card";
    empty.style.color = "var(--text-muted)";
    empty.textContent = tr(
      "map_empty",
      "Set your home pin on the map or use your location to see nearby schools."
    );
    listWrapEl.appendChild(empty);
    return;
  }

  const counts = data.counts || { "1km": 0, "3km": 0, far: 0 };
  const statItems = [
    { label: tr("map_stat_1km", "Within 1 km"), val: counts["1km"] ?? 0 },
    { label: tr("map_stat_3km", "1-3 km"), val: counts["3km"] ?? 0 },
    { label: tr("map_stat_far", "Beyond 3 km"), val: counts.far ?? 0 },
  ];

  for (const item of statItems) {
    const card = document.createElement("div");
    card.className = "card map-stat-card";
    const lbl = document.createElement("div");
    lbl.className = "map-stat-label";
    lbl.textContent = item.label;
    const val = document.createElement("div");
    val.className = "map-stat-value kbd-mono";
    val.textContent = String(item.val);
    card.append(lbl, val);
    summaryEl.appendChild(card);
  }

  const schools = data.schools || [];
  const maxSelectable = rulesData.distance?.max_schools_selectable ?? 10;
  const visibleSchools = state.showAll
    ? schools
    : schools.slice(0, maxSelectable);

  const headerRow = document.createElement("div");
  headerRow.className = "map-list-header";
  const listTitle = document.createElement("h2");
  listTitle.className = "map-section-title";
  listTitle.textContent = state.showAll
    ? tr("map_all_schools", "All schools ({n})", { n: schools.length })
    : tr("map_suggested_picks", "Suggested picks ({n})", {
        n: Math.min(maxSelectable, schools.length),
      });
  headerRow.appendChild(listTitle);

  if (schools.length > maxSelectable) {
    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "btn btn-ghost";
    toggleBtn.textContent = state.showAll
      ? tr("map_show_top", "Show top {n}", { n: maxSelectable })
      : tr("map_show_all", "Show all ({n})", { n: schools.length });
    toggleBtn.addEventListener("click", () => {
      state.showAll = !state.showAll;
      renderSummaryAndList();
    });
    headerRow.appendChild(toggleBtn);
  }

  listWrapEl.appendChild(headerRow);

  const listEl = document.createElement("div");
  listEl.className = "map-school-list";

  for (const school of visibleSchools) {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "map-school-row";
    row.setAttribute(
      "aria-label",
      `${school.name}, ${Number(school.distanceKm).toFixed(2)} km`
    );

    const info = document.createElement("div");
    info.className = "map-school-info";

    const nameEl = document.createElement("div");
    nameEl.className = "map-school-name";
    nameEl.textContent = school.name;

    const addrEl = document.createElement("div");
    addrEl.className = "map-school-addr";
    addrEl.textContent = school.address;

    info.append(nameEl, addrEl);

    const meta = document.createElement("div");
    meta.className = "map-school-meta";

    const distEl = document.createElement("span");
    distEl.className = "map-school-dist kbd-mono";
    distEl.textContent = `${Number(school.distanceKm).toFixed(2)} km`;

    meta.append(distEl, buildZoneBadge(school.zone));
    row.append(info, meta);

    row.addEventListener("click", () => {
      if (!state.map) return;
      const marker = state.markerByKey.get(
        `${school.name}|${school.lat}|${school.lng}`
      );
      state.map.setView([school.lat, school.lng], Math.max(state.map.getZoom(), 15), {
        animate: true,
      });
      if (marker) marker.openPopup();
      state.root
        ?.querySelector("#map-canvas")
        ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });

    listEl.appendChild(row);
  }

  listWrapEl.appendChild(listEl);

  const note = document.createElement("div");
  note.className = "map-rules-note";
  const noteTitle = document.createElement("div");
  noteTitle.textContent = tr("map_rules_heading", "How distance works on the portal:");
  const ul = document.createElement("ul");
  const bullets = [
    tr("map_rule_1", "Schools within 1 km get first priority."),
    tr(
      "map_rule_2",
      "Schools at 1-3 km or beyond are considered only if seats remain."
    ),
    tr(
      "map_rule_3",
      "Beyond 3 km, parents pay for school transport themselves."
    ),
    tr(
      "map_rule_4",
      "Road distance can be longer than this straight-line distance."
    ),
  ];
  for (const b of bullets) {
    const li = document.createElement("li");
    li.textContent = b;
    ul.appendChild(li);
  }
  note.append(noteTitle, ul);
  listWrapEl.appendChild(note);
}

async function setHome(lat, lng) {
  const latNum = Number(lat);
  const lngNum = Number(lng);
  if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) return;

  if (window.App?.family) {
    window.App.family.home = { lat: latNum, lng: lngNum };
  }
  state.lastHome = { lat: latNum, lng: lngNum };
  state.errorHome = null;
  state.loading = true;

  drawHomeAndCircles(latNum, lngNum);
  renderSummaryAndList();

  const res = await window.App?.api?.(
    `/api/schools?lat=${encodeURIComponent(latNum)}&lng=${encodeURIComponent(lngNum)}`
  );

  state.loading = false;

  if (!res || res.error) {
    state.errorHome = { lat: latNum, lng: lngNum };
    renderSummaryAndList();
    return;
  }

  if (window.App) {
    window.App.schools = res;
  }
  plotSchoolMarkers(res.schools || []);
  renderSummaryAndList();
}

function updateStaticLabels() {
  if (!state.root) return;
  const maxTries = rulesData.distance?.home_pin_max_tries ?? 5;

  const setText = (sel, val) => {
    const el = state.root.querySelector(sel);
    if (el) el.textContent = val;
  };

  setText("#map-title", tr("map_title", "Schools near you"));
  setText(
    "#map-subtitle",
    tr(
      "map_subtitle",
      "Distance is measured in a straight line from your home pin, exactly like the government portal."
    )
  );
  setText("#map-warn-badge-text", tr("map_warn_badge", "Portal limit"));
  setText(
    "#map-warn-body",
    tr(
      "map_warn_body",
      "On the portal you can place your home pin only {n} times, and it is locked after you confirm. Place it exactly on your house.",
      { n: maxTries }
    )
  );
  setText("#map-btn-locate-text", tr("map_use_location", "Use my location"));
  setText("#map-btn-demo-text", tr("map_use_demo", "Use demo home"));
  setText("#map-tap-hint", tr("map_tap_hint", "or tap the map to set your home"));
}

async function fetchRules() {
  if (!window.App?.api) return;
  const data = await window.App.api("/api/rules");
  if (data && data.distance) {
    rulesData = data;
    updateStaticLabels();
    if (state.lastHome) {
      drawHomeAndCircles(state.lastHome.lat, state.lastHome.lng);
      renderSummaryAndList();
    }
  }
}

function buildLayout(root) {
  root.replaceChildren();
  const wrap = document.createElement("div");
  wrap.className = "map-screen";

  const header = document.createElement("div");
  const title = document.createElement("h1");
  title.id = "map-title";
  title.className = "map-header-title";
  const sub = document.createElement("p");
  sub.id = "map-subtitle";
  sub.className = "map-header-sub";
  header.append(title, sub);

  const warnCard = document.createElement("div");
  warnCard.className = "card map-warn-card";
  const warnBadge = document.createElement("span");
  warnBadge.className = "badge warn map-badge-inline";
  warnBadge.appendChild(svgIcon("alert"));
  const warnBadgeText = document.createElement("span");
  warnBadgeText.id = "map-warn-badge-text";
  warnBadge.appendChild(warnBadgeText);
  const warnBody = document.createElement("p");
  warnBody.id = "map-warn-body";
  warnBody.className = "map-warn-text";
  warnCard.append(warnBadge, warnBody);

  const mapBox = document.createElement("div");
  mapBox.id = "map-canvas";
  mapBox.className = "map-canvas";
  mapBox.setAttribute("role", "region");
  mapBox.setAttribute("aria-label", tr("map_title", "Schools near you"));

  const controls = document.createElement("div");
  controls.className = "map-controls";

  const locateBtn = document.createElement("button");
  locateBtn.type = "button";
  locateBtn.id = "map-btn-locate";
  locateBtn.className = "btn";
  locateBtn.appendChild(svgIcon("locate"));
  const locateText = document.createElement("span");
  locateText.id = "map-btn-locate-text";
  locateBtn.appendChild(locateText);

  const demoBtn = document.createElement("button");
  demoBtn.type = "button";
  demoBtn.id = "map-btn-demo";
  demoBtn.className = "btn btn-secondary";
  demoBtn.appendChild(svgIcon("home"));
  const demoText = document.createElement("span");
  demoText.id = "map-btn-demo-text";
  demoBtn.appendChild(demoText);

  const hint = document.createElement("span");
  hint.id = "map-tap-hint";
  hint.className = "map-hint";

  controls.append(locateBtn, demoBtn, hint);

  const summary = document.createElement("div");
  summary.id = "map-summary";
  summary.className = "map-stats";

  const listWrap = document.createElement("div");
  listWrap.id = "map-list-wrap";
  listWrap.style.display = "flex";
  listWrap.style.flexDirection = "column";
  listWrap.style.gap = "12px";

  wrap.append(header, warnCard, mapBox, controls, summary, listWrap);
  root.appendChild(wrap);

  locateBtn.addEventListener("click", () => {
    if (!navigator.geolocation) {
      window.App?.toast?.(
        tr("map_geo_unsupported", "Location is not supported on this browser."),
        "error"
      );
      return;
    }
    locateBtn.disabled = true;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        locateBtn.disabled = false;
        setHome(pos.coords.latitude, pos.coords.longitude);
      },
      () => {
        locateBtn.disabled = false;
        window.App?.toast?.(
          tr(
            "map_geo_denied",
            "Could not get your location. Allow location access or tap the map."
          ),
          "error"
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });

  demoBtn.addEventListener("click", () => {
    const home = window.App?.family?.home || DEFAULT_DEMO_HOME;
    setHome(home.lat, home.lng);
  });

  updateStaticLabels();
}

export async function init(root) {
  if (!root) return;
  injectStyles();
  state.root = root;
  buildLayout(root);
  renderSummaryAndList();

  try {
    const L = await loadLeaflet();
    const canvas = root.querySelector("#map-canvas");
    if (!canvas) return;

    if (state.map) {
      state.map.remove();
      state.map = null;
    }

    const initialHome = window.App?.family?.home;
    const center = initialHome
      ? [initialHome.lat, initialHome.lng]
      : DEFAULT_CENTER;

    state.map = L.map(canvas, { zoomControl: true }).setView(center, 13);
    state.tileLayer = L.tileLayer(getTileUrl(getTheme()), {
      attribution: TILE_ATTR,
      maxZoom: 19,
    }).addTo(state.map);
    applyThemeToMap();

    state.map.on("click", (e) => {
      setHome(e.latlng.lat, e.latlng.lng);
    });

    if (state.themeObserver) state.themeObserver.disconnect();
    state.themeObserver = new MutationObserver(() => applyThemeToMap());
    state.themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    window
      .matchMedia?.("(prefers-color-scheme: dark)")
      .addEventListener("change", () => applyThemeToMap());

    if (!state.initialized) {
      state.initialized = true;
      window.addEventListener("app:screen", (e) => {
        if (e.detail !== "map") return;
        updateStaticLabels();
        if (state.map) {
          // Map may have been sized while hidden (0px): resize, then re-fit the 3 km circle.
          setTimeout(() => {
            state.map.invalidateSize();
            if (state.circle3km) state.map.fitBounds(state.circle3km.getBounds(), { padding: [16, 16] });
          }, 50);
        }
        const famHome = window.App?.family?.home;
        if (
          famHome &&
          (!state.lastHome ||
            state.lastHome.lat !== famHome.lat ||
            state.lastHome.lng !== famHome.lng)
        ) {
          setHome(famHome.lat, famHome.lng);
        } else if (window.App?.schools) {
          renderSummaryAndList();
        }
      });
    }

    await fetchRules();

    if (initialHome) {
      await setHome(initialHome.lat, initialHome.lng);
    }
  } catch {
    window.App?.toast?.(
      tr("error_network", "Network is slow, please try again"),
      "error"
    );
  }
}

export function showHome(lat, lng) {
  const latNum = Number(lat);
  const lngNum = Number(lng);
  if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) return;

  if (window.App?.family) {
    window.App.family.home = { lat: latNum, lng: lngNum };
  }
  window.App?.go?.("map");

  if (state.map) {
    setTimeout(() => {
      state.map.invalidateSize();
      setHome(latNum, lngNum);
    }, 60);
  }
}
