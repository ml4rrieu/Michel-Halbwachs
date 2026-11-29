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

function makeLocationTag(text) {
  const li = makeTag("", "location");
  li.insertAdjacentHTML("afterbegin", PIN_ICON); // static markup, no user data
  li.appendChild(document.createTextNode(text));
  return li;
}

function makeCard(item) {
  const a = document.createElement("a");
  a.className = "card";
  a.href = DATA_DIR + "/" + encodeURIComponent(item.filename);
  a.target = "_blank";
  a.rel = "noopener";

  const h3 = document.createElement("h3");
  h3.textContent = titleOf(item) || item.filename;
  a.appendChild(h3);

  const tags = document.createElement("ul");
  tags.className = "tags";
  const year = yearOf(item);
  if (year) tags.appendChild(makeTag(year, "year"));
  const docLang = languageLabel(item);
  if (docLang) tags.appendChild(makeTag(docLang, "language"));
  if (item.type) tags.appendChild(makeTag(item.type));
  if (item.location) tags.appendChild(makeLocationTag(item.location));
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
  const docLang = docLangSelect.value;   // "", "en" or "fr": language of the document
  const shown = items
    .filter((it) => !place || it.location === place)
    .filter((it) => !docLang || it.language === docLang)
    .sort((a, b) => compare(a, b, sortSelect.value));
  grid.replaceChildren(...shown.map(makeCard));
}

function fillLocations() {
  const places = [...new Set(items.map((it) => it.location).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "fr"));
  for (const p of places) {
    const opt = document.createElement("option");
    opt.value = p;
    opt.textContent = p;
    locationSelect.appendChild(opt);
  }
}

sortSelect.addEventListener("change", update);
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
    fillLocations();
    update();
  })
  .catch((e) => {
    loadError = e.message;
    renderError();
  });