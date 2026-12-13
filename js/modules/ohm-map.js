const MAPLIBRE_MJS = "/lib/maplibre-gl/maplibre-gl.mjs";
const MAPLIBRE_CSS = "/lib/maplibre-gl/maplibre-gl.css";
const MAPLIBRE_WORKER = "/lib/maplibre-gl/maplibre-gl-worker.mjs";

const OHM_STYLE_URL = "https://www.openhistoricalmap.org/map-styles/historical/historical.json";
const OHM_STYLE_LOCAL = "/lib/maplibre-gl/historical.json";
const OHM_STYLE_CACHE_KEY = "ohm-historical-style";

export const MODERN_STYLE = {
    version: 8,
    sources: {
        osm: {
            type: "raster",
            tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
            tileSize: 256,
            maxzoom: 19,
            attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        }
    },
    layers: [{ id: "osm", type: "raster", source: "osm" }]
};

const CARD_HEIGHT = 56;
let initPromise = null;
let escapeBound = false;
let controller = null;   // доступ к карте и переключению режима: { map, setMode, ready }
let pendingFocus = null; // куда подвинуть карту, когда она загрузится

// Загрузка библиотеки

function loadCss(href) {
    const l = document.createElement("link");
    l.rel = "stylesheet";
    l.href = href;
    document.head.appendChild(l);
}

export async function ensureMapLibre() {
    if (window.maplibregl) return;
    loadCss(MAPLIBRE_CSS);
    const mod = await import(MAPLIBRE_MJS);
    window.maplibregl = mod.default ?? mod;
    window.maplibregl.setWorkerUrl(MAPLIBRE_WORKER);
}

// Стиль OpenHistoricalMap

function isValidStyle(s) {
    return s && typeof s === "object" && s.sources && Array.isArray(s.layers);
}

async function fetchStyleWithRetry(url, tries = 3) {
    let lastErr;
    for (let i = 0; i < tries; i++) {
        try {
            const res = await fetch(url, { cache: "no-store" });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const json = await res.json(); // оборванный JSON бросит исключение
            if (!isValidStyle(json)) throw new Error("Некорректный стиль");
            return json;
        } catch (e) {
            lastErr = e;
            if (i < tries - 1) await new Promise(r => setTimeout(r, 500 * (i + 1)));
        }
    }
    throw lastErr;
}

// Порядок: сохранённая свежая копия -> файл из проекта -> сеть
async function loadOhmStyle() {
    try {
        const cached = localStorage.getItem(OHM_STYLE_CACHE_KEY);
        if (cached) {
            const parsed = JSON.parse(cached);
            if (isValidStyle(parsed)) return parsed;
        }
    } catch { /* повреждённый кэш — идём дальше */ }

    try {
        const res = await fetch(OHM_STYLE_LOCAL);
        if (res.ok) {
            const json = await res.json();
            if (isValidStyle(json)) return json;
        }
    } catch { /* локального файла нет или он битый */ }

    return fetchStyleWithRetry(OHM_STYLE_URL, 4);
}

// В фоне пробуем скачать свежий стиль; он применится при следующем открытии
async function refreshOhmStyle() {
    try {
        const fresh = await fetchStyleWithRetry(OHM_STYLE_URL, 2);
        localStorage.setItem(OHM_STYLE_CACHE_KEY, JSON.stringify(fresh));
    } catch (e) {
        console.warn("Стиль OHM не обновлён, используется сохранённый:", e);
    }
}

// Данные людей

export function parseCoords(str) {
    const parts = String(str || "").split(",").map(parseFloat);
    if (parts.length !== 2 || parts.some(Number.isNaN)) return null;
    const [lat, lng] = parts;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return [lng, lat]; // MapLibre: [долгота, широта]
}

function yearOf(str) {
    const m = String(str || "").match(/\d{4}/);
    return m ? m[0] : null;
}

function lifeYears(p) {
    const birth = yearOf(p.date_of_birth) || "?";
    if (p.isLivingPerson) return `${birth} — н.в.`;
    return `${birth} — ${yearOf(p.date_of_death) || "?"}`;
}

function byBirthYear(a, b) {
    const ya = Number(yearOf(a.date_of_birth)) || 9999;
    const yb = Number(yearOf(b.date_of_birth)) || 9999;
    return ya - yb;
}

// Создание карточек и колод карточек

function createCard(person, photoUrl, defaultAvatar) {
    const el = document.createElement("div");
    el.className = "ohm-marker";
    el.style.height = `${CARD_HEIGHT}px`;

    const img = document.createElement("img");
    img.className = "ohm-marker__photo";
    img.alt = "";
    img.src = photoUrl || defaultAvatar;
    img.onerror = () => { img.onerror = null; img.src = defaultAvatar; };

    const info = document.createElement("div");
    info.className = "ohm-marker__info";

    const name = document.createElement("div");
    name.className = "ohm-marker__name";
    name.textContent = person.name || "";

    const years = document.createElement("div");
    years.className = "ohm-marker__years";
    years.textContent = lifeYears(person);

    info.append(name, years);
    el.append(img, info);
    return el;
}

// Одна колода = все люди с одинаковыми координатами
function createStackElement(group, getPhotoUrl, defaultAvatar) {
    const wrap = document.createElement("div");
    wrap.className = "ohm-stack";
    wrap.style.height = `${CARD_HEIGHT}px`;

    // Клики по колоде не должны доходить до карты (двойной клик = зум)
    ["dblclick", "touchstart", "touchend"].forEach(type =>
        wrap.addEventListener(type, e => e.stopPropagation(), { passive: true })
    );

    // «подложки» под верхней карточкой
    const layers = Math.min(group.length - 1, 2);
    for (let i = 1; i <= layers; i++) {
        const layer = document.createElement("div");
        layer.className = "ohm-stack__layer";
        layer.style.top = `${-5 * i}px`;
        layer.style.left = `${4 * i}px`;
        layer.style.right = `${4 * i}px`;
        layer.style.zIndex = String(-i);
        wrap.appendChild(layer);
    }

    const cardBox = document.createElement("div");
    wrap.appendChild(cardBox);

    let index = 0;
    let counter = null;

    const render = () => {
        const person = group[index];
        const photoUrl = getPhotoUrl ? getPhotoUrl(person) : null;
        cardBox.replaceChildren(createCard(person, photoUrl, defaultAvatar));
        if (counter) counter.textContent = `${index + 1} / ${group.length}`;
    };

    const step = delta => {
        index = (index + delta + group.length) % group.length;
        render();
    };

    if (group.length > 1) {
        const nav = document.createElement("div");
        nav.className = "ohm-stack__nav";

        const prev = document.createElement("button");
        prev.type = "button";
        prev.textContent = "‹";
        prev.addEventListener("click", e => { e.stopPropagation(); step(-1); });

        counter = document.createElement("span");

        const next = document.createElement("button");
        next.type = "button";
        next.textContent = "›";
        next.addEventListener("click", e => { e.stopPropagation(); step(1); });

        nav.append(prev, counter, next);
        wrap.appendChild(nav);

        wrap.addEventListener("click", () => step(1)); // клик по карточке — следующий человек
        wrap.classList.add("is-multi");
    }

    render();
    return wrap;
}

function addMarkers(map, people, getPhotoUrl, defaultAvatar) {
    const groups = new Map();

    people.forEach(person => {
        const lngLat = parseCoords(person.place_of_birth_coordinates);
        if (!lngLat) return;
        const key = lngLat.map(n => n.toFixed(4)).join(","); // ~10 м
        if (!groups.has(key)) groups.set(key, { lngLat, people: [] });
        groups.get(key).people.push(person);
    });

    const bounds = new maplibregl.LngLatBounds();

    groups.forEach(g => {
        g.people.sort(byBirthYear);
        new maplibregl.Marker({
            element: createStackElement(g.people, getPhotoUrl, defaultAvatar),
            anchor: "bottom",
            offset: [0, -14],
            subpixelPositioning: false
        })
            .setLngLat(g.lngLat)
            .addTo(map);
        bounds.extend(g.lngLat);
    });

    if (groups.size === 1) {
        map.jumpTo({ center: bounds.getCenter(), zoom: 9 });
    } else if (groups.size > 1) {
        map.fitBounds(bounds, { padding: { top: 120, bottom: 120, left: 140, right: 140 }, maxZoom: 10, animate: false });
    }
}

// Фильтр по году для OHM

const keyExpr = k => (k === "$type" ? ["geometry-type"] : k === "$id" ? ["id"] : ["get", k]);

// Приводит фильтр (старый, смешанный или уже выражение) к синтаксису выражений
function toExpression(f) {
    if (!Array.isArray(f)) return f;
    const op = f[0];

    switch (op) {
        case "all":
        case "any":
            return [op, ...f.slice(1).map(toExpression)];
        case "none":
            return ["!", ["any", ...f.slice(1).map(toExpression)]];
        case "!has":
            return ["!", ["has", f[1]]];
        case "!in":
            return ["!", toExpression(["in", ...f.slice(1)])];
        case "in":
            if (typeof f[1] === "string" && !Array.isArray(f[2])) {
                return ["in", keyExpr(f[1]), ["literal", f.slice(2)]]; // старый синтаксис
            }
            return f;
        case "==":
        case "!=":
        case ">":
        case ">=":
        case "<":
        case "<=":
            if (f.length === 3 && !Array.isArray(f[1]) && !Array.isArray(f[2])) {
                return [op, keyExpr(f[1]), f[2]]; // старый синтаксис
            }
            return f;
        default:
            return f;
    }
}

function buildDateFilter(year) {
    return ["all",
        ["any", ["!", ["has", "start_decdate"]], ["<=", ["to-number", ["get", "start_decdate"], -1e9], year]],
        ["any", ["!", ["has", "end_decdate"]], [">=", ["to-number", ["get", "end_decdate"], 1e9], year]]
    ];
}

function applyDateFilter(map, originalFilters, year) {
    const style = map.getStyle();
    if (!style || !style.layers) return; // стиль не загружен

    const dateFilter = buildDateFilter(year + 0.5);

    style.layers.forEach(layer => {
        if (!layer["source-layer"]) return;

        if (!originalFilters.has(layer.id)) originalFilters.set(layer.id, layer.filter || null);
        const orig = originalFilters.get(layer.id);

        try {
            map.setFilter(layer.id, orig ? ["all", toExpression(orig), dateFilter] : dateFilter);
        } catch (e) {
            console.warn("Фильтр не применён к слою", layer.id, e);
        }
    });
}

// Строим UI

function buildUI(container) {
    container.innerHTML = `
        <div class="ohm-map"></div>
        <div class="ohm-controls">
            <div class="ohm-pill ohm-year" hidden>
                <span>Год: <b class="ohm-year__value">2000</b></span>
                <input type="range" class="ohm-year__range" min="1700" max="2026" step="1" value="2000">
            </div>
            <div class="ohm-pill ohm-status" hidden></div>
            <div class="ohm-pill">
                <button type="button" class="ohm-seg" data-mode="modern">Современная</button>
                <button type="button" class="ohm-seg" data-mode="historical">Историческая</button>
                <button type="button" class="ohm-round ohm-close" title="Закрыть карту" aria-label="Закрыть карту">&times;</button>
            </div>
        </div>
    `;
    return {
        mapEl: container.querySelector(".ohm-map"),
        modeBtns: container.querySelectorAll("[data-mode]"),
        yearWrap: container.querySelector(".ohm-year"),
        yearRange: container.querySelector(".ohm-year__range"),
        yearValue: container.querySelector(".ohm-year__value"),
        statusEl: container.querySelector(".ohm-status")
    };
}

// Создание карты

async function createMap(container, { people, getPhotoUrl, defaultAvatar }) {
    await ensureMapLibre();
    const ui = buildUI(container);
    const originalFilters = new Map();
    let mode = "modern";
    let year = Number(ui.yearRange.value);
    let ohmStyle = null;        // стиль в памяти на время сессии
    let refreshStarted = false; // фоновое обновление запускаем один раз
    let modeToken = 0;          // защита от быстрых переключений
    let statusTimer = null;

    const showStatus = (text, ms = 6000) => {
        ui.statusEl.textContent = text;
        ui.statusEl.hidden = false;
        clearTimeout(statusTimer);
        statusTimer = setTimeout(() => { ui.statusEl.hidden = true; }, ms);
    };

    const hideStatus = () => {
        clearTimeout(statusTimer);
        ui.statusEl.hidden = true;
    };

    const map = new maplibregl.Map({
        container: ui.mapEl,
        style: structuredClone(MODERN_STYLE),
        center: [35.5, 47.1],
        zoom: 5
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
    map.addControl(new maplibregl.ScaleControl(), "bottom-right");

    const refreshModeUI = () => {
        ui.modeBtns.forEach(b => b.classList.toggle("is-active", b.dataset.mode === mode));
        ui.yearWrap.hidden = mode !== "historical";
    };

    const setMode = async newMode => {
        if (newMode === mode) return;

        mode = newMode;
        const token = ++modeToken;
        refreshModeUI();
        originalFilters.clear();

        if (mode === "modern") {
            hideStatus();
            try {
                map.setStyle(structuredClone(MODERN_STYLE), { diff: false });
            } catch (e) {
                console.error("[ohm-map] не удалось вернуть современную карту:", e);
            }
            return;
        }

        try {
            showStatus("Загрузка исторического слоя…", 30000);
            ohmStyle = ohmStyle || await loadOhmStyle();
            if (token !== modeToken) return; // пользователь уже переключился

            if (!refreshStarted) {
                refreshStarted = true;
                refreshOhmStyle();
            }

            map.once("style.load", () => {
                if (token !== modeToken) return;
                hideStatus();
                applyDateFilter(map, originalFilters, year);
            });
            map.setStyle(structuredClone(ohmStyle), { diff: false });
        } catch (e) {
            if (token !== modeToken) return;
            console.error("[ohm-map] стиль OHM не загрузился:", e);
            mode = "modern";
            refreshModeUI();
            map.setStyle(structuredClone(MODERN_STYLE), { diff: false });
            showStatus("Не удалось загрузить исторический слой. Проверьте сеть и попробуйте ещё раз.", 9000);
        }
    };

    controller = { map, setMode, ready: false };

    // Один обработчик на контейнере: кнопки режимов и закрытие
    container.addEventListener("click", e => {
        const modeBtn = e.target.closest("[data-mode]");
        if (modeBtn) {
            setMode(modeBtn.dataset.mode);
            return;
        }
        if (e.target.closest(".ohm-close")) {
            hideOhmMap(container);
        }
    });

    let rafId = null;
    ui.yearRange.addEventListener("input", () => {
        year = Number(ui.yearRange.value);
        ui.yearValue.textContent = year;
        if (mode !== "historical" || rafId) return;
        rafId = requestAnimationFrame(() => {
            rafId = null;
            applyDateFilter(map, originalFilters, year);
        });
    });

    map.on("error", e => {
        const err = e.error || e;
        console.error("MapLibre:", err);
        const text = String(err.url || err.message || "");
        if (mode === "historical" && text.includes("openhistoricalmap.org")) {
            showStatus("Часть данных OpenHistoricalMap не загрузилась (проверьте сеть).", 6000);
        }
    });

    if (!escapeBound) {
        escapeBound = true;
        document.addEventListener("keydown", e => {
            if (e.key === "Escape" && !container.hidden) hideOhmMap(container);
        });
    }

    refreshModeUI();

    map.on("load", () => {
        addMarkers(map, people, getPhotoUrl, defaultAvatar);
        controller.ready = true;
        // если карту открыли из карточки человека — переходим к его месту рождения
        if (pendingFocus) {
            applyFocus(pendingFocus);
            pendingFocus = null;
        }
    });

    return map;
}

// Фокус на точке (из карточки человека)

function applyFocus({ lngLat, zoom }) {
    if (!controller) return;
    controller.setMode("modern"); // из карточки всегда открываем современную карту
    controller.map.resize();
    controller.map.jumpTo({ center: lngLat, zoom });
}

// Публичное API

export function initOhmMap(container, { people = [], getPhotoUrl, defaultAvatar = "" } = {}) {
    if (!initPromise) {
        initPromise = createMap(container, { people, getPhotoUrl, defaultAvatar })
            .catch(e => { initPromise = null; controller = null; throw e; });
    }
    return initPromise.then(map => { map.resize(); return map; });
}

export async function showOhmMap(container, opts) {
    container.hidden = false;
    document.body.classList.add("map-open");
    try {
        return await initOhmMap(container, opts);
    } catch (e) {
        hideOhmMap(container);
        throw e;
    }
}

export function hideOhmMap(container) {
    container.hidden = true;
    document.body.classList.remove("map-open");
}

export function toggleOhmMap(container, opts) {
    return container.hidden ? showOhmMap(container, opts) : hideOhmMap(container);
}

// Открыть карту на конкретной точке: { lngLat: [lng, lat], zoom }
export async function focusOhmMap(container, opts, { lngLat, zoom = 12 }) {
    pendingFocus = { lngLat, zoom };
    await showOhmMap(container, opts);
    if (controller?.ready) {
        applyFocus(pendingFocus);
        pendingFocus = null;
    }
}