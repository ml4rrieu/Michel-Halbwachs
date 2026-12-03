"use strict";

// Folder that holds the PDFs, and location of metadata.json (both relative to index.html)
const DATA_DIR = "document_to_share";
const METADATA_URL = "content/metadata.json";
// Texts of the header and of the "Story" tab (sections "Header (EN|FR)" and "Narrative (EN|FR)")
const TEXTS_URL = "content/michel-halbwachs-texts.md";
// Pictures of the "Présentation" tab: folder and legends (legend_fr / legend_en)
const PICTURES_DIR = "content";
const PICTURES_URL = "content/meta-picture.json";

// Words of the texts that become links (the markdown file holds plain text only)
const TEXT_LINKS = {
  "Limnological Engineering": "https://www.limnological-engineering.com/",
};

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
    errorTexts: (msg) =>
      "Unable to load " + TEXTS_URL + " (" + msg + ").",
    openDoc: "Open the document",
    close: "Close",
    newTab: " (opens another website in a new tab)",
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
    errorTexts: (msg) =>
      "Impossible de charger " + TEXTS_URL + " (" + msg + ").",
    openDoc: "Accéder au document",
    close: "Fermer",
    newTab: " (ouvre un autre site dans un nouvel onglet)",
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
let lang = "fr";      // French by default
let loadError = null;
let textsError = null;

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
  renderTextsError();
  if (items.length) update(); // re-render cards: titles and language tags follow the site language
}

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

/* ---------- Texts (header and story), from the markdown file ---------- */

const bioBox = document.getElementById("bio");
const storyPanel = document.getElementById("panel-story");

// Split the markdown into its "## " sections: { "header (en)": [lines], ... }
// The numbering of the headings ("## 3. Narrative (EN)") is ignored.
// Only the "Header" and "Narrative" sections are shown on the page: the other ones
// (e.g. "## méta", notes for the developer) are never published.
function parseSections(md) {
  const sections = {};
  let current = null;
  for (const line of md.split(/\r?\n/)) {
    const m = /^##\s+(?:\d+\.\s*)?(.+?)\s*$/.exec(line);  // "##" but not "###"
    if (m) { current = m[1].toLowerCase(); sections[current] = []; }
    else if (current) sections[current].push(line);
  }
  return sections;
}

// Blocks separated by blank lines: [{ heading: true|false, text }]
// or, for a picture line "![](2001-nyos.png)": [{ image: "2001-nyos.png" }]
function blocksOf(lines) {
  const blocks = [];
  let buf = [];
  const flush = () => {
    if (buf.length) blocks.push({ heading: false, text: buf.join(" ") });
    buf = [];
  };
  for (const raw of lines || []) {
    const line = raw.trim();
    const h = /^###\s+(.+)$/.exec(line);
    const img = /^!\[[^\]]*\]\(\s*([^)\s]+)\s*\)$/.exec(line);
    if (!line) flush();
    else if (h) { flush(); blocks.push({ heading: true, text: h[1] }); }
    else if (img) { flush(); blocks.push({ image: img[1] }); }
    else buf.push(line);
  }
  flush();
  return blocks;
}

// Append text to an element, turning the words of TEXT_LINKS into links
function appendText(el, text) {
  const names = Object.keys(TEXT_LINKS);
  if (!names.length) { el.appendChild(document.createTextNode(text)); return; }
  const escaped = names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  for (const part of text.split(new RegExp("(" + escaped.join("|") + ")"))) {
    if (!part) continue;
    if (TEXT_LINKS[part]) {
      const a = document.createElement("a");
      a.href = TEXT_LINKS[part];
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = part;
      el.appendChild(a);
    } else {
      el.appendChild(document.createTextNode(part));
    }
  }
}

// Header: all paragraphs of the section in a single <p>, separated by line breaks
function renderBio(sections) {
  const nodes = ["en", "fr"].map((code) => {
    const p = document.createElement("p");
    p.lang = code;
    blocksOf(sections["header (" + code + ")"]).forEach((b, i) => {
      if (i) p.appendChild(document.createElement("br"));
      appendText(p, b.text);
    });
    return p;
  });
  bioBox.replaceChildren(...nodes);
}

// Picture with its legend in italics below; the legend comes from meta-picture.json
function makeFigure(filename, code, pictures) {
  const info = pictures.find((p) => p.filename === filename) || {};
  const figure = document.createElement("figure");
  figure.className = "story-figure";
  const img = document.createElement("img");
  img.src = PICTURES_DIR + "/" + encodeURIComponent(filename);
  img.alt = "";            // the legend below describes the picture
  img.loading = "lazy";
  img.decoding = "async";
  figure.appendChild(img);
  const legend = (code === "fr" ? info.legend_fr : info.legend_en) || info.legend_raw || "";
  if (legend) {
    const caption = document.createElement("figcaption");
    caption.textContent = legend;
    figure.appendChild(caption);
  }
  return figure;
}

// Story tab: "###" becomes a heading, picture lines become figures,
// the other blocks become paragraphs
function renderStory(sections, pictures) {
  const nodes = ["en", "fr"].map((code) => {
    const article = document.createElement("article");
    article.lang = code;
    for (const b of blocksOf(sections["narrative (" + code + ")"])) {
      if (b.image) { article.appendChild(makeFigure(b.image, code, pictures)); continue; }
      const el = document.createElement(b.heading ? "h2" : "p");
      appendText(el, b.text);
      article.appendChild(el);
    }
    return article;
  });
  storyPanel.replaceChildren(...nodes);
}

function renderTextsError() {
  if (!textsError || !storyPanel) return;
  const p = document.createElement("p");
  p.className = "error";
  p.textContent = t("errorTexts", textsError);
  storyPanel.replaceChildren(p);
}

// Legends of the pictures; if the file is missing, the pictures are shown without legend
const picturesLoad = fetch(PICTURES_URL)
  .then((r) => (r.ok ? r.json() : []))
  .catch(() => []);

fetch(TEXTS_URL)
  .then((r) => {
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.text();
  })
  .then((md) => picturesLoad.then((pictures) => {
    const sections = parseSections(md);
    renderBio(sections);
    renderStory(sections, Array.isArray(pictures) ? pictures : []);
  }))
  .catch((e) => {
    textsError = e.message;
    renderTextsError();
  });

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

// Abstract in the site language, falling back to the other language
function abstractOf(item) {
  return (lang === "fr" ? item.abstract_fr || item.abstract_en : item.abstract_en || item.abstract_fr) || "";
}

// Link of the document: local PDF if there is one, otherwise the web link
function hrefOf(item) {
  return item.filename
    ? DATA_DIR + "/" + encodeURIComponent(item.filename)
    : (item.weblink || "");
}

// Card that is open (index in items), or null. Only one card is open at a time.
let openId = null;

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

function toggleCard(id) {
  openId = openId === id ? null : id;
  const apply = () => {
    update();
    // The cards are re-created: give the focus back to the button of the clicked card
    const card = grid.querySelector('[data-id="' + id + '"]');
    if (card) card.querySelector(".card-toggle").focus({ preventScroll: true });
  };
  const scroll = () => {
    const card = openId === null ? null : grid.querySelector('[data-id="' + openId + '"]');
    if (card) card.scrollIntoView({ block: "nearest", behavior: reduceMotion.matches ? "auto" : "smooth" });
  };
  // Smooth change: the browser animates each card from its old place and size to the new one.
  // If the visitor asks to reduce motion, the cards have no transition name (see makeCard),
  // so the browser only crossfades the old view into the new one (short fade, no movement).
  // Browsers without the View Transitions API simply switch at once.
  if (document.startViewTransition) {
    document.startViewTransition(apply).finished.then(scroll, scroll);
  } else {
    apply();
    scroll();
  }
}

function makeCard(item) {
  const isOpen = item._id === openId;
  const card = document.createElement("article");
  card.className = "card" + (isOpen ? " is-open" : "");
  card.dataset.id = item._id;
  // Lets each card move smoothly when one opens (not when the visitor asks to reduce motion)
  if (!reduceMotion.matches) card.style.viewTransitionName = "card-" + item._id;
  // A click anywhere on the card opens or closes it (except on the link to the document)
  card.addEventListener("click", (e) => {
    if (e.target.closest("a")) return;
    toggleCard(item._id);
  });

  // The title holds the button, so the card can also be opened with the keyboard
  const h3 = document.createElement("h3");
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "card-toggle";
  toggle.setAttribute("aria-expanded", String(isOpen));
  toggle.textContent = titleOf(item) || item.filename;
  h3.appendChild(toggle);
  card.appendChild(h3);
  const a = card;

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

  // Details of the open card: abstract, then the button to the document (outside this site)
  if (isOpen) {
    // Close button, shown at the top right of the open card (the click closes the card
    // through the click listener of the card)
    const close = document.createElement("button");
    close.type = "button";
    close.className = "card-close";
    close.setAttribute("aria-label", t("close"));
    close.title = t("close");
    close.textContent = "×";
    a.appendChild(close);

    const details = document.createElement("div");
    details.className = "card-details";
    const abstract = abstractOf(item);
    if (abstract) {
      const p = document.createElement("p");
      p.className = "abstract";
      p.textContent = abstract;
      details.appendChild(p);
    }
    const href = hrefOf(item);
    if (href) {
      const link = document.createElement("a");
      link.className = "doc-button";
      link.href = href;
      link.target = "_blank";
      link.rel = "noopener";
      link.textContent = t("openDoc") + " ";
      const arrow = document.createElement("span");
      arrow.setAttribute("aria-hidden", "true");
      arrow.textContent = "↗";
      const sr = document.createElement("span");
      sr.className = "sr-only";
      sr.textContent = t("newTab");
      link.append(arrow, sr);
      details.appendChild(link);
    }
    a.appendChild(details);
  }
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
    items.forEach((it, i) => { it._id = i; });
    fillTypes();
    fillLocations();
    update();
  })
  .catch((e) => {
    loadError = e.message;
    renderError();
  });