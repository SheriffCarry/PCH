import { metadata, modelPath } from "./metadata.mjs?v=5";
import { forSlot, slots } from "./glb.mjs";

const base = document.querySelector("base");
base.href = document.baseURI;
const siteRoot = new URL(base.href);
const contentRoot = new URL("https://raw.githubusercontent.com/imnotkoolkid/PCH/refs/heads/main/");
const catalogPath = /\/(glb|css)\//.test(location.pathname) ? siteRoot.pathname : location.pathname;
const isThemePage = () => location.pathname.startsWith(siteRoot.pathname + "css/");
const byId = id => document.getElementById(id);
const search = byId("search");
const sort = byId("sort");
const filters = byId("filters");
const results = byId("results");
const message = byId("message");
const cardTemplate = byId("card").content.firstElementChild;
const dialog = byId("modelDialog");
const viewer = byId("viewer");
const statusText = byId("viewerStatus");
const selectedTags = new Set();
const selectedCreators = new Set();
let models = [];
let activeType;
const catalogs = new Map();
const copyCss = byId("copyCss");
const themeStatus = byId("themeStatus");
const installProgress = "Installing in NERV Client...";
const connectionError = "Can't reach NERV. Open the updated client and allow local network access for PCH.";

function makeFilters(group, values, selection, icon) {
  const options = byId(group);
  const input = options.closest("details").querySelector("input");
  const empty = document.createElement("p");
  empty.textContent = "No matches";
  empty.hidden = true;

  const buttons = [...new Set(values)].sort().map(value => {
    const button = document.createElement("button");
    const symbol = document.createElement("i");
    symbol.dataset.lucide = icon;
    button.append(symbol, value);
    button.setAttribute("aria-pressed", "false");
    button.onclick = () => {
      if (!selection.delete(value)) selection.add(value);
      button.setAttribute("aria-pressed", selection.has(value));
      render();
    };
    return button;
  });
  options.replaceChildren(...buttons, empty);
  input.oninput = () => {
    const query = input.value.trim().toLowerCase();
    for (const button of buttons) {
      button.hidden = !button.textContent.toLowerCase().includes(query);
    }
    empty.hidden = buttons.some(button => !button.hidden);
  };
}

const picker = byId("slotDialog");
const slotSelect = byId("slotSelect");
const slotOptions = byId("slotOptions");
const downloadStatus = byId("downloadStatus");
const confirmDownload = byId("confirmDownload");
const confirmInstall = byId("confirmInstall");
const installToast = byId("installToast");
let installToastTimer;
function selectSlot(slot) {
  slotSelect.value = slot;
  slotSelect.querySelector("span").textContent = slots[slot];
  for (const option of slotOptions.children) {
    option.setAttribute("aria-pressed", option.value === slot);
  }
}
for (const [slot, label] of Object.entries(slots)) {
  const option = document.createElement("button");
  option.value = slot;
  option.textContent = label;
  option.onclick = () => {
    selectSlot(slot);
    slotOptions.hidePopover();
    slotSelect.focus();
  };
  slotOptions.append(option);
}
selectSlot(slotOptions.firstElementChild.value);

function positionSlots() {
  const { left, bottom, width } = slotSelect.getBoundingClientRect();
  slotOptions.style.left = left + "px";
  slotOptions.style.top = bottom + 9 + "px";
  slotOptions.style.width = width + "px";
  const style = getComputedStyle(slotOptions);
  const rowHeight = parseFloat(style.getPropertyValue("--slot-row-height"));
  const gap = parseFloat(style.getPropertyValue("--slot-row-gap"));
  const padding = parseFloat(style.getPropertyValue("--slot-list-padding")) * 2
    + parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
  const availableHeight = window.innerHeight - bottom - 21;
  const rows = Math.max(1, Math.min(6, Math.floor((availableHeight - padding + gap) / (rowHeight + gap))));
  slotOptions.style.maxHeight = rows * rowHeight + (rows - 1) * gap + padding + "px";
}
slotOptions.onbeforetoggle = event => {
  if (event.newState === "open") positionSlots();
};
slotOptions.ontoggle = () => {
  if (!slotOptions.matches(":popover-open")) return;
  const selected = slotOptions.querySelector('[aria-pressed="true"]');
  selected.focus({ preventScroll: true });
  selected.scrollIntoView({ block: "nearest" });
};
window.addEventListener("resize", () => {
  if (slotOptions.matches(":popover-open")) positionSlots();
});

function navigate(event, items, previous, next) {
  const index = items.indexOf(event.target);
  if (index < 0) return;
  const target = {
    [previous]: items.at(index - 1),
    [next]: items[(index + 1) % items.length],
    Home: items[0],
    End: items.at(-1)
  }[event.key];
  if (target) {
    event.preventDefault();
    target.focus();
    return target;
  }
}
const slotButtons = [...slotOptions.children];
slotOptions.onkeydown = event => navigate(event, slotButtons, "ArrowUp", "ArrowDown");

function chooseSlot(model, install = false) {
  const controller = new AbortController();
  byId("slotTitle").textContent = (install ? "Install " : "Download ") + model.name + " for";
  confirmInstall.hidden = !install;
  confirmDownload.hidden = install;
  downloadStatus.classList.remove("error");
  downloadStatus.textContent = "";
  slotSelect.disabled = confirmDownload.disabled = confirmInstall.disabled = false;
  confirmInstall.onclick = () => installModel(model, slotSelect.value, controller.signal);
  confirmDownload.onclick = () => downloadModel(model, slotSelect.value, controller.signal);
  picker.addEventListener("close", () => controller.abort(), { once: true });
  picker.showModal();
}

async function installModel(model, slot, signal) {
  slotSelect.disabled = confirmInstall.disabled = true;
  downloadStatus.classList.remove("error");
  downloadStatus.textContent = installProgress;
  const slug = modelPath(model).slice("glb/".length);
  try {
    const response = await requestInstall(slot, slug, signal);
    if (signal.aborted || !picker.open) return;
    if (response.status === 204) {
      picker.close();
      showInstalled();
      return;
    }
    const errors = {
      409: "Another swap is in progress or the slot changed. Try again.",
      422: "NERV could not validate this model for the selected slot.",
      502: "NERV could not load this model from PCH. Try again.",
      503: "Open a regular NERV Client window and try again."
    };
    downloadStatus.textContent = errors[response.status] || "NERV could not save the swap. Try again.";
  } catch {
    if (signal.aborted || !picker.open) return;
    downloadStatus.textContent = connectionError;
  }
  downloadStatus.classList.add("error");
  slotSelect.disabled = confirmInstall.disabled = false;
}

picker.onclick = dialog.onclick = event => {
  if (event.target === event.currentTarget) event.currentTarget.close();
};

async function downloadModel(model, slot, signal) {
  slotSelect.disabled = confirmDownload.disabled = true;
  downloadStatus.classList.remove("error");
  downloadStatus.textContent = "Preparing download for " + slots[slot] + "...";
  try {
    const response = await fetch(model.downloadUrl, { signal });
    if (!response.ok) throw new Error("Download unavailable");
    const file = await forSlot(await response.blob(), slot);
    if (signal.aborted || !picker.open) return;
    saveFile(file, model.name + " - " + slots[slot] + ".glb");
    picker.close();
  } catch (error) {
    if (signal.aborted || !picker.open) return;
    console.error(error);
    downloadStatus.classList.add("error");
    downloadStatus.textContent = "Download failed. Please try again.";
    slotSelect.disabled = confirmDownload.disabled = false;
  }
}

function saveFile(file, filename) {
  const link = document.createElement("a");
  link.download = filename;
  link.href = URL.createObjectURL(file);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

function setDetails(container, model) {
  const owner = container.querySelector(".owner");
  if (model.ownerlink) {
    const link = document.createElement("a");
    link.textContent = model.owner;
    link.href = model.ownerlink;
    link.target = "_blank";
    link.rel = "noopener";
    owner.replaceChildren("by ", link);
  } else {
    owner.textContent = model.owner ? "by " + model.owner : "Unknown creator";
  }
  const download = container.querySelector(".download");
  download.disabled = false;
  if (model.type === "css") {
    download.removeAttribute("aria-haspopup");
    download.onclick = () => downloadTheme(model, download, container);
  } else {
    download.setAttribute("aria-haspopup", "dialog");
    download.onclick = () => chooseSlot(model);
  }
  download.title = "Download " + model.name + " (." + model.type + ")";
  download.setAttribute("aria-label", download.title);
  container.querySelector(".tags").replaceChildren(...model.tags.map(tag => {
    const chip = document.createElement("span");
    chip.textContent = tag;
    return chip;
  }));
}

function requestInstall(slot, slug, signal) {
  return fetch("http://127.0.0.1:49371/pch/v1/install/" + slot + "/" + slug, {
    method: "POST",
    headers: { "X-PCH-Install": "1" },
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(75000)])
  });
}

function showInstalled() {
  clearTimeout(installToastTimer);
  installToast.hidden = false;
  installToastTimer = setTimeout(() => { installToast.hidden = true; }, 2000);
}

async function fetchTheme(theme, signal) {
  const response = await fetch(theme.downloadUrl, { signal });
  if (!response.ok) throw new Error("CSS unavailable");
  return response;
}

async function copyTheme(theme, signal) {
  const label = copyCss.querySelector("span");
  copyCss.disabled = true;
  label.textContent = "Copying...";
  try {
    const text = fetchTheme(theme, signal).then(response => response.text());
    if (window.ClipboardItem && navigator.clipboard?.write) {
      // Start the clipboard write during the click, even if the stylesheet is still loading.
      const blob = text.then(css => new Blob([css], { type: "text/plain" }));
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
    } else {
      const css = await text;
      signal.throwIfAborted();
      await navigator.clipboard.writeText(css);
    }
    if (!signal.aborted) label.textContent = "Copied";
  } catch {
    if (!signal.aborted) label.textContent = "Copy failed";
  } finally {
    if (!signal.aborted) {
      setTimeout(() => {
        if (signal.aborted) return;
        label.textContent = "Copy CSS";
        copyCss.disabled = false;
      }, 1500);
    }
  }
}

async function downloadTheme(theme, button, container) {
  button.disabled = true;
  container.querySelector(".cardError")?.remove();
  try {
    const response = await fetchTheme(theme);
    saveFile(await response.blob(), theme.name + ".css");
  } catch {
    const error = document.createElement("p");
    error.className = "cardError actionStatus error";
    error.setAttribute("role", "alert");
    error.textContent = "Download failed. Please try again.";
    container.querySelector(".info, .dialogDetails").append(error);
  } finally {
    button.disabled = false;
  }
}

async function installTheme(theme, button, signal) {
  button.disabled = true;
  themeStatus.classList.remove("error");
  themeStatus.textContent = installProgress;
  try {
    const response = await requestInstall("css", theme.url.pathname.split("/").pop(), signal);
    if (signal.aborted) return;
    if (response.status === 204) {
      themeStatus.textContent = "";
      showInstalled();
    } else {
      const errors = {
        409: "Another install or style change is in progress. Try again.",
        503: "Open a regular NERV Client window and try again."
      };
      themeStatus.classList.add("error");
      themeStatus.textContent = errors[response.status] || "NERV could not install this theme. Try again.";
    }
  } catch {
    if (signal.aborted) return;
    themeStatus.classList.add("error");
    themeStatus.textContent = connectionError;
  } finally {
    if (!signal.aborted) button.disabled = false;
  }
}

function showTheme(theme) {
  const gallery = byId("gallery").content.firstElementChild.cloneNode(true);
  const slides = gallery.querySelector(".slides");
  const button = gallery.querySelector("button");
  const images = [...slides.querySelectorAll("img")];
  let current = 0;
  let scale = 1, x = 0, y = 0;
  let drag;
  viewer.replaceChildren(gallery);

  function status() {
    if (!gallery.isConnected) return;
    const image = images[current];
    statusText.textContent = !image.complete ? "Loading screenshot..."
      : image.naturalWidth ? "" : "Screenshot unavailable.";
  }
  images.forEach((image, i) => {
    image.alt = theme.name + (i ? " - In game" : " - Home screen");
    image.onload = image.onerror = status;
    image.src = i ? theme.ingameImage : theme.Image;
  });

  function transform() {
    const limitX = gallery.clientWidth * (scale - 1) / 2;
    const limitY = gallery.clientHeight * (scale - 1) / 2;
    x = Math.max(-limitX, Math.min(limitX, x));
    y = Math.max(-limitY, Math.min(limitY, y));
    images[current].style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    slides.classList.toggle("zoomed", scale > 1);
  }
  gallery.addEventListener("wheel", event => {
    if (!event.deltaY || !images[current].naturalWidth) return;
    event.preventDefault();
    const rect = gallery.getBoundingClientRect();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1);
    const next = Math.min(5, Math.max(1, scale * Math.exp(-delta * .002)));
    const ratio = next / scale;
    x = x * ratio + (event.clientX - rect.left - rect.width / 2) * (1 - ratio);
    y = y * ratio + (event.clientY - rect.top - rect.height / 2) * (1 - ratio);
    scale = next;
    transform();
  }, { passive: false });
  slides.onpointerdown = event => {
    if (scale === 1 || event.button !== 0 || !event.isPrimary) return;
    slides.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX - x, y: event.clientY - y };
  };
  slides.onpointermove = event => {
    if (drag?.id !== event.pointerId) return;
    x = event.clientX - drag.x;
    y = event.clientY - drag.y;
    transform();
  };
  slides.onlostpointercapture = () => { drag = null; };

  function select(index) {
    drag = null;
    scale = 1;
    transform();
    current = index;
    gallery.classList.toggle("ingame", index === 1);
    button.setAttribute("aria-label", index ? "Show home screen" : "Show in-game screenshot");
    images.forEach((image, i) => image.setAttribute("aria-hidden", i !== current));
    status();
  }
  button.onclick = () => select(1 - current);
  dialog.onkeydown = event => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const index = event.key === "ArrowRight" ? 1 : 0;
      if (index !== current) select(index);
    }
  };
  select(0);
}

function setupCopyLink(copyLink, href) {
  const linkLabel = copyLink.querySelector("span");
  linkLabel.textContent = "Copy link";
  copyLink.onclick = async () => {
    try {
      await navigator.clipboard.writeText(href);
      linkLabel.textContent = "Copied";
    } catch {
      window.prompt("Copy this preview link", href);
    }
  };
}

async function openPreview(model) {
  byId("modelName").textContent = model.name;
  const theme = model.type === "css";
  const install = byId("installModel");
  install.disabled = false;
  dialog.classList.toggle("theme", theme);
  copyCss.hidden = !theme;
  themeStatus.textContent = "";
  dialog.querySelector(".cardError")?.remove();
  dialog.onkeydown = null;
  if (theme) {
    const controller = new AbortController();
    dialog.addEventListener("close", () => controller.abort(), { once: true });
    copyCss.disabled = false;
    copyCss.querySelector("span").textContent = "Copy CSS";
    copyCss.onclick = () => copyTheme(model, controller.signal);
    install.removeAttribute("aria-haspopup");
    install.onclick = () => installTheme(model, install, controller.signal);
  } else {
    install.setAttribute("aria-haspopup", "dialog");
    install.onclick = () => chooseSlot(model, true);
  }
  setDetails(dialog, model);
  setupCopyLink(byId("copyLink"), model.url.href);
  if (theme) {
    showTheme(model);
    dialog.showModal();
    return;
  }
  const scene = document.createElement("model-viewer");
  scene.setAttribute("alt", model.name + " 3D preview");
  scene.setAttribute("camera-controls", "");
  scene.setAttribute("interaction-prompt", "none");
  scene.setAttribute("exposure", "1.35");
  viewer.replaceChildren(scene);
  statusText.textContent = "Loading 3D preview...";
  dialog.showModal();

  function showError() {
    if (!scene.isConnected) return;
    statusText.textContent = "Could not display this model. You can still download the GLB.";
  }
  scene.addEventListener("error", showError);
  scene.addEventListener("load", () => {
    if (!scene.isConnected) return;
    const { x, z } = scene.getDimensions();
    const angles = z > x ? "105deg 78deg" : "15deg 78deg";
    const aspect = viewer.clientWidth / viewer.clientHeight;
    const distance = Math.min(100, Math.max(62, 115 / aspect));
    scene.cameraOrbit = `${angles} ${distance}%`;
    scene.jumpCameraToGoal();
    statusText.textContent = "";
  });
  try {
    await import("./assets/model-viewer.min.js");
    if (scene.isConnected) scene.src = model.downloadUrl;
  } catch (error) {
    console.error(error);
    showError();
  }
}

function updateMetadata(model) {
  const { title, url, ...tags } = metadata(model);
  document.title = title;
  document.querySelector('link[rel="canonical"]').href = url;
  for (const [key, value] of Object.entries(tags)) {
    document.querySelector(`meta[property="${key}"], meta[name="${key}"]`).content = value;
  }
}

function syncPreview() {

  picker.close();
  const requested = new URLSearchParams(location.search).get("model");
  const path = location.pathname.replace(/\/(index\.html)?$/, "");
  const model = models.find(item => path === item.url.pathname)
    || models.find(item => item.name === requested);
  updateMetadata(model);
  if (!model) {
    dialog.close();
    return;
  }
  history.replaceState(history.state, "", model.url);
  openPreview(model);
}

dialog.onclose = () => {
  if (dialog.open) return;
  clearTimeout(installToastTimer);
  installToast.hidden = true;
  viewer.replaceChildren();
  if (isThemePage() || location.pathname.startsWith(siteRoot.pathname + "glb/")) {
    if (history.state?.fromCatalog) history.back();
    else {
      history.replaceState(null, "", catalogPath);
      updateMetadata();
    }
  }
};

function getCard(model) {
  if (model.card) return model.card;
  const card = cardTemplate.cloneNode(true);
  const image = card.querySelector("img");
  const preview = model.Image || model.downloadUrl.replace(/\.glb$/i, ".webp");
  function showPlaceholder() {
    model.card = null; // Retry failed thumbnails on the next render.
    image.onerror = null;
    image.src = new URL("./assets/icon.png", import.meta.url);
    image.style.width = "20%";
  }
  if (preview === model.downloadUrl) showPlaceholder();
  else {
    image.onerror = showPlaceholder;
    image.src = preview;
  }
  setDetails(card, model);
  const open = card.querySelector(".openPreview");
  open.textContent = model.name;
  open.href = model.url;
  open.onclick = event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    history.pushState({ fromCatalog: true }, "", open.href);
    syncPreview();
  };
  model.card = card;
  return card;
}

function render() {
  const query = search.value.trim().toLowerCase();
  const matches = models.filter(model => {
    if (selectedCreators.size && !selectedCreators.has(model.owner)) return false;
    if (selectedTags.size && !model.tags.some(tag => selectedTags.has(tag))) return false;
    return model.searchText.includes(query);
  });
  if (sort.value !== "featured") {
    const direction = sort.value === "alpha" ? 1 : -1;
    matches.sort((a, b) => direction * a.name.localeCompare(b.name));
  }

  byId("reset").hidden = !selectedTags.size && !selectedCreators.size && !query;
  byId("count").textContent = matches.length;
  results.replaceChildren(...matches.map(getCard));
  message.hidden = matches.length > 0;
}

function reset() {
  search.value = "";
  selectedTags.clear();
  selectedCreators.clear();
  for (const button of filters.querySelectorAll("[aria-pressed]")) {
    button.setAttribute("aria-pressed", "false");
  }
  for (const input of filters.querySelectorAll("input")) {
    input.value = "";
    input.oninput?.();
  }
  render();
}

async function fetchCatalog(type) {
  const response = await fetch(new URL("data/" + type + ".json", contentRoot));
  if (!response.ok) throw new Error("Catalog unavailable");
  const catalog = await response.json();
  return catalog.map(item => ({
    ...item, type,
    url: new URL(modelPath(item, type), siteRoot),
    searchText: [item.name, item.owner, ...item.tags].join(" ").toLowerCase(),
    downloadUrl: new URL(item.downloadUrl, contentRoot).href,
    Image: item.Image && new URL(item.Image, contentRoot).href,
    ingameImage: item.ingameImage && new URL(item.ingameImage, contentRoot).href
  }));
}

async function load(type) {
  const panel = byId(type + "Panel");
  if (activeType === type && catalogs.has(type)) return;
  activeType = type;
  const themes = type === "css";
  const label = themes ? "themes" : "models";
  const previous = byId("catalogTitle").closest('[role="tabpanel"]');
  if (previous !== panel) panel.append(...previous.children);
  byId("catalogTitle").textContent = themes ? "CSS Themes" : "GLB Models";
  search.placeholder = themes ? "Search CSS..." : "Search GLBs...";
  search.setAttribute("aria-label", themes ? "Search CSS" : "Search GLBs");
  sort.setAttribute("aria-label", "Sort " + label);
  models = [];
  byId("tags").replaceChildren();
  byId("creators").replaceChildren();
  reset();
  message.textContent = "Loading " + label + "...";
  try {
    if (!catalogs.has(type)) catalogs.set(type, fetchCatalog(type));
    const catalog = await catalogs.get(type);
    if (activeType !== type) return;
    models = catalog;
    makeFilters("tags", models.flatMap(model => model.tags), selectedTags, "tag");
    makeFilters("creators", models.map(model => model.owner).filter(Boolean), selectedCreators, "user");
    lucide.createIcons({ root: filters });
    message.textContent = "No " + label + " found. Try another search or clear the filters.";
    render();
    syncPreview();
  } catch (error) {
    catalogs.delete(type);
    console.error(error);
    if (activeType === type) message.textContent = "Unable to load " + label + ". Select the tab to retry.";
  }
}

function setupCatalog() {
  window.addEventListener("popstate", () => {
    const tab = isThemePage() ? "css" : "glbs";
    if ((isThemePage() || location.pathname.startsWith(siteRoot.pathname + "glb/")) &&
        byId(tab).getAttribute("aria-selected") !== "true") byId(tab).click();
    else syncPreview();
  });
  search.oninput = sort.onchange = render;
  byId("reset").onclick = reset;
  byId("mobileFilters").onclick = event => {
    event.currentTarget.setAttribute("aria-expanded", filters.classList.toggle("open"));
  };
  const views = document.querySelectorAll(".views button");
  for (const button of views) {
    button.onclick = () => {
      results.classList.toggle("list", button === views[1]);
      for (const view of views) view.setAttribute("aria-pressed", view === button);
    };
  }
  document.addEventListener("keydown", event => {
    if (event.key === "/" && !byId("catalogTitle").closest('[role="tabpanel"]').hidden && !dialog.open && !picker.open && !event.target.matches("input")) {
      event.preventDefault();
      search.focus();
    }
  });
}

function setupResourceTabs() {
  const tablist = document.querySelector('[role="tablist"]');
  const tabs = [...tablist.querySelectorAll('[role="tab"]')];
  let active = tabs[0];

  function positionIndicator() {
    tablist.style.setProperty("--tab-left", active.offsetLeft + "px");
    tablist.style.setProperty("--tab-width", active.offsetWidth + "px");
  }

  function select(tab) {
    active = tab;
    for (const item of tabs) {
      const selected = item === tab;
      item.setAttribute("aria-selected", selected);
      item.tabIndex = selected ? 0 : -1;
      byId(item.getAttribute("aria-controls")).hidden = !selected;
    }
    if (tab.id === "css" || tab.id === "glbs") load(tab.id === "css" ? "css" : "glb");
    positionIndicator();
  }

  for (const tab of tabs) tab.addEventListener("click", () => select(tab));
  tablist.addEventListener("keydown", event => {
    const tab = navigate(event, tabs, "ArrowLeft", "ArrowRight");
    if (tab) select(tab);
  });

  positionIndicator();
  const resize = new ResizeObserver(positionIndicator);
  for (const tab of tabs) resize.observe(tab);
}

lucide.createIcons({ inTemplates: true });
setupCatalog();
setupResourceTabs();
byId(isThemePage() ? "css" : "glbs").click();
