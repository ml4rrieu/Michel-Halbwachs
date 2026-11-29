"use strict";

// Folder that holds the PDFs, and location of metadata.json (both relative to index.html)
const DATA_DIR = "document_to_share";
const METADATA_URL = "metadata.json";   // at the root, next to index.html

const STRINGS = {
  en: {
    all: "All",
    desc: "Descending",
    asc: "Ascending",
    langEn: "English",
    showing: (n, total) =>
      "Showing " + n + " document" + (n === 1 ? "" : "s") + " out of " + total,
    langFr: "French",
    meta: "Reports, projects and presentations by Michel Halbwachs on the degassing and exploitation of gas-rich lakes in Central Africa.",
    errorLoad: (msg) =>
      "Unable to load " + METADATA_URL + " (" + msg + "). " +
      "If you opened the file directly from disk, run a local server instead: python -m http.server",
  },
  fr: {
    all: "Tous",
    desc: "Descendant",
    asc: "Ascendant",
    langEn: "Anglais",
    showing: (n, total) =>
      "Affichage de " + n + " document" + (n > 1 ? "s" : "") + " sur " + total,
    langFr: "Français",
    meta: "Rapports, projets et présentations de Michel Halbwachs sur le dégazage et l'exploitation des lacs gazeux d'Afrique centrale.",
    errorLoad: (msg) =>
      "Impossible de charger " + METADATA_URL + " (" + msg + "). " +
      "Si vous ouvrez le fichier directement depuis le disque, lancez plutôt un serveur local : python -m http.server",
  },
};

const grid = document.getElementById("grid");
const errorBox = document.getElementById("error");
const sortSelect = document.getElementById("sort");
const locationSelect = document.getElementById("location");
const docLangSelect = document.getElementById("doclang");
const typeSelect = document.getElementById("doctype");
const countEl = document.getElementById("count");
const langSwitch = document.querySelector(".lang-switch");

let items = [];
let lang = "en";      // English by default
let loadError = null;

/* ---------- Language ---------- */

function t(key, ...args) {
  const v = STRINGS[lang][key];
  return typeof v === "function" ? v(...args) : v;
}

function renderError() {
  if (!loadError) { errorBox.hidden = true; return; }
  errorBox.textContent = t("errorLoad", loadError);
  errorBox.hidden = false;
}

function setLang(next) {
  lang = next === "fr" ? "fr" : "en";
  document.documentElement.lang = lang;
  langSwitch.dataset.active = lang;
  langSwitch.querySelectorAll("button").forEach((b) =>
    b.setAttribute("aria-pressed", String(b.dataset.langChoice === lang))
  );
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  const meta = document.querySelector('meta[name="description"]');
  if (meta) meta.content = t("meta");
  renderError();
  if (items.length) update(); // re-render cards: titles and language tags follow the site language
  try { localStorage.setItem("lang", lang); } catch (e) { /* storage unavailable */ }
}

langSwitch.querySelectorAll("button").forEach((b) =>
  b.addEventListener("click", () => setLang(b.dataset.langChoice))
);

let saved = null;
try { saved = localStorage.getItem("lang"); } catch (e) { /* storage unavailable */ }
setLang(saved === "fr" ? "fr" : "en");

/* ---------- Cards ---------- */

function yearOf(item) {
  const fromName = /^(\d{4})-/.exec(item.filename || "");
  if (fromName && fromName[1] !== "XXXX") return fromName[1];
  const fromDate = /(?:19|20)\d{2}/.exec(item.date || "");
  return fromDate ? fromDate[0] : "";
}

// Title shown on the card: follows the site language (title_en / title_fr),
// falling back to the original title, then to the file name.
function titleOf(item) {
  const localized = lang === "fr" ? item.title_fr : item.title_en;
  return localized || item.original_title || item.title || "";
}

// Language of the document itself ("en" or "fr" in metadata.json), written in the site language.
function languageLabel(item) {
  if (item.language === "en") return t("langEn");
  if (item.language === "fr") return t("langFr");
  return "";
}

// "location" is a list in metadata.json (a document can concern several places);
// a plain string is still accepted.
function locationsOf(item) {
  const raw = Array.isArray(item.location) ? item.location : [item.location];
  return raw.filter(Boolean).map(String);
}

// Readable label for a document type: "published-paper" -> "published paper"
function typeLabel(type) {
  return String(type || "").replace(/[-_]+/g, " ").trim();
}

function makeTag(text, extraClass) {
  const li = document.createElement("li");
  li.className = "tag" + (extraClass ? " " + extraClass : "");
  li.textContent = text;
  return li;
}

const PIN_ICON =
  '<svg class="icon" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">' +
  '<path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/>' +
  '</svg>';

// Invisible tag that takes the place of a missing one, so that the tags of all cards
// stay on the same lines.
function makePlaceholderTag() {
  const li = makeTag("\u00a0", "location");
  li.style.visibility = "hidden";
  li.setAttribute("aria-hidden", "true");
  return li;
}

function makeLocationTag(text) {
  const li = makeTag("", "location");
  li.insertAdjacentHTML("afterbegin", PIN_ICON); // static markup, no user data
  li.appendChild(document.createTextNode(text));
  return li;
}

function makeCard(item) {
  // Local PDF if there is one, otherwise the web link (published papers have filename = null)
  const href = item.filename
    ? DATA_DIR + "/" + encodeURIComponent(item.filename)
    : (item.weblink || "");
  const a = document.createElement(href ? "a" : "div");
  a.className = "card";
  if (href) {
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener";
  }

  const h3 = document.createElement("h3");
  h3.textContent = titleOf(item) || item.filename;
  a.appendChild(h3);

  const tags = document.createElement("ul");
  tags.className = "tags";
  // Order: year, document type, language, then location(s).
  // A missing location is replaced by an invisible blank line at the end,
  // so that the tags of neighbouring cards stay on the same lines.
  const year = yearOf(item);
  tags.appendChild(year ? makeTag(year, "year") : makePlaceholderTag());
  if (item.type) tags.appendChild(makeTag(typeLabel(item.type)));
  const docLang = languageLabel(item);
  if (docLang) tags.appendChild(makeTag(docLang, "language"));
  const places = locationsOf(item);
  if (places.length) {
    for (const place of places) tags.appendChild(makeLocationTag(place));
  } else {
    tags.appendChild(makePlaceholderTag());
  }
  a.appendChild(tags);
  return a;
}

/* ---------- Sort and filter ---------- */

function compare(a, b, order) {
  const ya = yearOf(a), yb = yearOf(b);
  if (ya !== yb) {
    if (!ya) return 1;   // undated cards always last
    if (!yb) return -1;
    return order === "asc" ? ya.localeCompare(yb) : yb.localeCompare(ya);
  }
  return titleOf(a).localeCompare(titleOf(b), lang);
}

function update() {
  const place = locationSelect.value;
  const kind = typeSelect.value;          // document type, "" = all
  const docLang = docLangSelect.value;   // "", "en" or "fr": language of the document
  const shown = items
    .filter((it) => !place || locationsOf(it).includes(place))
    .filter((it) => !docLang || it.language === docLang)
    .filter((it) => !kind || it.type === kind)
    .sort((a, b) => compare(a, b, sortSelect.value));
  grid.replaceChildren(...shown.map(makeCard));
  if (countEl) countEl.textContent = t("showing", shown.length, items.length);
}

function fillLocations() {
  const places = [...new Set(items.flatMap(locationsOf))]
    .sort((a, b) => a.localeCompare(b, "fr"));
  for (const p of places) {
    const opt = document.createElement("option");
    opt.value = p;
    opt.textContent = p;
    locationSelect.appendChild(opt);
  }
}

function fillTypes() {
  const kinds = [...new Set(items.map((it) => it.type).filter(Boolean))]
    .sort((a, b) => typeLabel(a).localeCompare(typeLabel(b), "fr"));
  for (const k of kinds) {
    const opt = document.createElement("option");
    opt.value = k;
    opt.textContent = typeLabel(k);
    typeSelect.appendChild(opt);
  }
}

sortSelect.addEventListener("change", update);
typeSelect.addEventListener("change", update);
locationSelect.addEventListener("change", update);
docLangSelect.addEventListener("change", update);

/* ---------- Load data ---------- */

fetch(METADATA_URL)
  .then((r) => {
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  })
  .then((data) => {
    items = data;
    fillTypes();
    fillLocations();
    update();
  })
  .catch((e) => {
    loadError = e.message;
    renderError();
  });