"use strict";

// The texts and the document cards are written directly in index.html by
// content/produce_html_json.py. This script only handles the language switch, the tabs,
// and the sorting, filtering and opening of the cards.

const STRINGS = {
  en: {
    all: "All",
    desc: "Descending",
    asc: "Ascending",
    langEn: "English",
    langFr: "French",
    showing: (n, total) =>
      "Showing " + n + " document" + (n === 1 ? "" : "s") + " out of " + total,
    meta: "Reports, projects and presentations by Michel Halbwachs on the degassing and exploitation of gas-rich lakes in Central Africa.",
    close: "Close",
  },
  fr: {
    all: "Tous",
    desc: "Descendant",
    asc: "Ascendant",
    langEn: "Anglais",
    langFr: "Français",
    showing: (n, total) =>
      "Affichage de " + n + " document" + (n > 1 ? "s" : "") + " sur " + total,
    meta: "Rapports, projets et présentations de Michel Halbwachs sur le dégazage et l'exploitation des lacs gazeux d'Afrique centrale.",
    close: "Fermer",
  },
};

const grid = document.getElementById("grid");
const sortSelect = document.getElementById("sort");
const locationSelect = document.getElementById("location");
const docLangSelect = document.getElementById("doclang");
const typeSelect = document.getElementById("doctype");
const countEl = document.getElementById("count");
const langSwitch = document.querySelector(".lang-switch");

// The cards of index.html, with the data used to sort and filter them
// (data-* attributes written by produce_html_json.py)
const cards = [...grid.querySelectorAll(".card")].map((el) => ({
  el,
  year: el.dataset.year || "",
  type: el.dataset.type || "",
  language: el.dataset.doclang || "",          // language of the document itself
  locations: el.dataset.locations ? el.dataset.locations.split("|") : [],
}));

let lang = "fr";      // French by default

/* ---------- Language ---------- */

function t(key, ...args) {
  const v = STRINGS[lang][key];
  return typeof v === "function" ? v(...args) : v;
}

function setLang(next) {
  lang = next === "fr" ? "fr" : "en";
  document.documentElement.lang = lang;   // style.css shows only the elements of this language
  langSwitch.dataset.active = lang;
  langSwitch.querySelectorAll("button").forEach((b) =>
    b.setAttribute("aria-pressed", String(b.dataset.langChoice === lang))
  );
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  document.querySelectorAll(".card-close").forEach((b) => {
    b.setAttribute("aria-label", t("close"));
    b.title = t("close");
  });
  const meta = document.querySelector('meta[name="description"]');
  if (meta) meta.content = t("meta");
  update(); // the cards are sorted by title in the site language
}

/* ---------- Tabs ---------- */

const tabs = [...document.querySelectorAll('[role="tab"]')];

function selectTab(tab, focus) {
  for (const other of tabs) {
    const selected = other === tab;
    other.setAttribute("aria-selected", String(selected));
    other.tabIndex = selected ? 0 : -1;
    document.getElementById(other.getAttribute("aria-controls")).hidden = !selected;
  }
  if (focus) tab.focus();
}

tabs.forEach((tab, i) => {
  tab.addEventListener("click", () => {
    selectTab(tab);
    history.replaceState(null, "", "#" + tab.dataset.tab);
  });
  // Keyboard: left/right arrows move between tabs, Home/End go to the first/last one
  tab.addEventListener("keydown", (e) => {
    let next = null;
    if (e.key === "ArrowRight") next = tabs[(i + 1) % tabs.length];
    else if (e.key === "ArrowLeft") next = tabs[(i - 1 + tabs.length) % tabs.length];
    else if (e.key === "Home") next = tabs[0];
    else if (e.key === "End") next = tabs[tabs.length - 1];
    if (!next) return;
    e.preventDefault();
    selectTab(next, true);
    history.replaceState(null, "", "#" + next.dataset.tab);
  });
});

// A link to index.html#documents opens the Documents tab directly
const fromHash = tabs.find((tab) => "#" + tab.dataset.tab === location.hash);
if (fromHash) selectTab(fromHash);

/* ---------- Open / close a card ---------- */

// Card that is open, or null. Only one card is open at a time.
let openCard = null;

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

function setOpen(card, open) {
  card.el.classList.toggle("is-open", open);
  card.el.querySelector(".card-toggle").setAttribute("aria-expanded", String(open));
}

function toggleCard(card) {
  const apply = () => {
    const next = openCard === card ? null : card;
    if (openCard) setOpen(openCard, false);
    openCard = next;
    if (next) setOpen(next, true);
    card.el.querySelector(".card-toggle").focus({ preventScroll: true });
  };
  const scroll = () => {
    if (openCard) openCard.el.scrollIntoView({ block: "nearest", behavior: reduceMotion.matches ? "auto" : "smooth" });
  };
  // Smooth change: the browser animates each card from its old place and size to the new one.
  // If the visitor asks to reduce motion, the cards have no transition name (see below),
  // so the browser only crossfades the old view into the new one (short fade, no movement).
  // Browsers without the View Transitions API simply switch at once.
  if (document.startViewTransition) {
    document.startViewTransition(apply).finished.then(scroll, scroll);
  } else {
    apply();
    scroll();
  }
}

cards.forEach((card, i) => {
  // Lets each card move smoothly when one opens (not when the visitor asks to reduce motion)
  if (!reduceMotion.matches) card.el.style.viewTransitionName = "card-" + i;
  // A click anywhere on the card opens or closes it (except on the link to the document)
  card.el.addEventListener("click", (e) => {
    if (e.target.closest("a")) return;
    toggleCard(card);
  });
});

/* ---------- Sort and filter ---------- */

// Title in the site language
function titleOf(card) {
  const el = card.el.querySelector('.card-toggle [lang="' + lang + '"]') || card.el.querySelector(".card-toggle");
  return el.textContent;
}

// Readable label for a document type: "Published-paper" -> "Published paper"
function typeLabel(type) {
  return String(type || "").replace(/[-_]+/g, " ").trim();
}

function compare(a, b, order) {
  if (a.year !== b.year) {
    if (!a.year) return 1;   // undated cards always last
    if (!b.year) return -1;
    return order === "asc" ? a.year.localeCompare(b.year) : b.year.localeCompare(a.year);
  }
  return titleOf(a).localeCompare(titleOf(b), lang);
}

function update() {
  const place = locationSelect.value;
  const kind = typeSelect.value;          // document type, "" = all
  const docLang = docLangSelect.value;   // "", "en" or "fr": language of the document
  const sorted = [...cards].sort((a, b) => compare(a, b, sortSelect.value));
  let shown = 0;
  for (const card of sorted) {
    const visible = (!place || card.locations.includes(place))
      && (!docLang || card.language === docLang)
      && (!kind || card.type === kind);
    card.el.hidden = !visible;
    if (visible) shown++;
  }
  grid.append(...sorted.map((card) => card.el)); // moves the cards into the new order
  if (countEl) countEl.textContent = t("showing", shown, cards.length);
}

function fillSelect(select, values, label) {
  for (const v of values) {
    const opt = document.createElement("option");
    opt.value = v;
    opt.textContent = label(v);
    select.appendChild(opt);
  }
}

fillSelect(typeSelect,
  [...new Set(cards.map((c) => c.type).filter(Boolean))]
    .sort((a, b) => typeLabel(a).localeCompare(typeLabel(b), "fr")),
  typeLabel);
fillSelect(locationSelect,
  [...new Set(cards.flatMap((c) => c.locations))].sort((a, b) => a.localeCompare(b, "fr")),
  (p) => p);

sortSelect.addEventListener("change", update);
typeSelect.addEventListener("change", update);
locationSelect.addEventListener("change", update);
docLangSelect.addEventListener("change", update);

/* ---------- Start ---------- */

// The language is remembered only when the visitor chooses it with the switch
const LANG_KEY = "lang-choice";
langSwitch.querySelectorAll("button").forEach((b) =>
  b.addEventListener("click", () => {
    setLang(b.dataset.langChoice);
    try { localStorage.setItem(LANG_KEY, lang); } catch (e) { /* storage unavailable */ }
  })
);

let saved = null;
try { saved = localStorage.getItem(LANG_KEY); } catch (e) { /* storage unavailable */ }
setLang(saved === "en" ? "en" : "fr");
