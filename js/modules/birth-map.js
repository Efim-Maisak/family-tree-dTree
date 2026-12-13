import { ensureMapLibre, parseCoords, focusOhmMap, MODERN_STYLE } from "./ohm-map.js";

const MINI_ZOOM = 6;
const FOCUS_ZOOM = 12;

let getMapOptions = () => ({});
let miniMap = null;
let pin = null;
let current = null; // [lng, lat] текущего человека

const blockEl = () => document.getElementById("birth-map");

function createMiniMap(lngLat) {
    const canvas = blockEl().querySelector(".birth-map__canvas");

    miniMap = new maplibregl.Map({
        container: canvas,
        style: structuredClone(MODERN_STYLE),
        center: lngLat,
        zoom: MINI_ZOOM,
        interactive: false,
        attributionControl: false
    });
    miniMap.addControl(new maplibregl.AttributionControl({ compact: true }));

    const el = document.createElement("div");
    el.className = "birth-pin";
    pin = new maplibregl.Marker({ element: el }).setLngLat(lngLat).addTo(miniMap);

    // карточка может быть скрыта при создании — подгоняем размер, когда она появится
    new ResizeObserver(() => miniMap.resize()).observe(canvas);
};

/** Вызывать при заполнении карточки человека */
export async function updateBirthMap(person) {
    const block = blockEl();
    if (!block) return;

    const lngLat = parseCoords(person?.place_of_birth_coordinates);
    current = lngLat;
    block.hidden = !lngLat;
    if (!lngLat) return;

    try {
        await ensureMapLibre();
    } catch (e) {
        console.error("[birth-map] MapLibre не загрузился:", e);
        block.hidden = true;
        return;
    }
    if (current !== lngLat) return; // за это время открыли другого человека

    if (!miniMap) {
        createMiniMap(lngLat);
    } else {
        pin.setLngLat(lngLat);
        miniMap.jumpTo({ center: lngLat, zoom: MINI_ZOOM });
        miniMap.resize();
    }
}

async function openFullMap() {
    if (!current) return;

    // закрываем карточку человека штатной кнопкой
    document.querySelector("#modal .popup_close")?.click();

    try {
        await focusOhmMap(
            document.getElementById("ohm-map-container"),
            getMapOptions(),
            { lngLat: current, zoom: FOCUS_ZOOM }
        );
    } catch (e) {
        console.error("[birth-map] не удалось открыть карту:", e);
    }
};

/** Вызвать один раз при старте приложения */
export function initBirthMap({ getMapOptions: fn } = {}) {
    if (fn) getMapOptions = fn;
    const block = blockEl();
    if (!block) return;

    block.addEventListener("click", openFullMap);
    block.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openFullMap();
        }
    });
};