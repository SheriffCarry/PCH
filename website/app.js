import { metadata, modelPath } from "./metadata.mjs";

const base = document.querySelector("base");
base.href = document.baseURI;
const siteRoot = new URL(base.href);
const localCheckout = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)
  && siteRoot.pathname.endsWith("/website/");
const contentRoot = localCheckout
  ? new URL("../", siteRoot)
  : new URL("https://raw.githubusercontent.com/imnotkoolkid/PCH/refs/heads/main/");
const catalogPath = location.pathname.includes("/glb/") ? siteRoot.pathname : location.pathname;
const byId = id => document.getElementById(id);
const search = byId("search");
const sort = byId("sort");
const filters = byId("filters");
const results = byId("results");
const dialog = byId("modelDialog");
const viewer = byId("viewer");
const statusText = byId("viewerStatus");
const selectedTags = new Set();
const selectedCreators = new Set();
let models = [];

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
      if (selection.has(value)) selection.delete(value);
      else selection.add(value);
      button.setAttribute("aria-pressed", selection.has(value));
      render();
    };
    return button;
  });
  options.append(...buttons, empty);
  input.oninput = () => {
    const query = input.value.trim().toLowerCase();
    for (const button of buttons) {
      button.hidden = !button.textContent.toLowerCase().includes(query);
    }
    empty.hidden = buttons.some(button => !button.hidden);
  };
}

// Browsers ignore the download attribute on cross-origin links.
async function downloadModel(event) {
  const url = new URL(event.currentTarget.href);
  if (url.origin === location.origin || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error("Download unavailable");
    const link = document.createElement("a");
    link.download = decodeURIComponent(url.pathname.split("/").pop());
    link.href = URL.createObjectURL(await response.blob());
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  } catch {
    location.assign(url);
  }
}

function setDetails(container, model) {
  const owner = container.querySelector(".owner");
  owner.replaceChildren();
  if (model.ownerlink) {
    const link = document.createElement("a");
    link.textContent = model.owner;
    link.href = model.ownerlink;
    link.target = "_blank";
    link.rel = "noopener";
    owner.append("by ", link);
  } else {
    owner.textContent = model.owner ? "by " + model.owner : "Unknown creator";
  }
  const download = container.querySelector(".download");
  download.href = model.downloadUrl;
  download.onclick = downloadModel;
  download.title = "Download " + model.name + " (.glb)";
  download.setAttribute("aria-label", download.title);
  const tags = container.querySelector(".tags");
  tags.replaceChildren();
  for (const tag of model.tags) {
    const chip = document.createElement("span");
    chip.textContent = tag;
    tags.append(chip);
  }
}

async function openPreview(model) {
  byId("modelName").textContent = model.name;
  setDetails(dialog, model);
  const linkLabel = byId("copyLink").querySelector("span");
  linkLabel.textContent = "Copy link";
  byId("copyLink").onclick = async () => {
    const url = new URL(modelPath(model), siteRoot);
    try {
      await navigator.clipboard.writeText(url.href);
      linkLabel.textContent = "Copied";
    } catch {
      window.prompt("Copy this preview link", url.href);
    }
  };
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
  const requested = new URLSearchParams(location.search).get("model");
  const path = location.pathname.replace(/\/(index\.html)?$/, "");
  const model = models.find(item => path === siteRoot.pathname + modelPath(item))
    || models.find(item => item.name === requested);
  updateMetadata(model);
  if (!model) {
    dialog.close();
    return;
  }
  history.replaceState(history.state, "", new URL(modelPath(model), siteRoot));
  if (byId("glbPanel").hidden) byId("glbs").click();
  openPreview(model);
}

dialog.onclick = event => {
  if (event.target === dialog) dialog.close();
};
dialog.onclose = () => {
  if (dialog.open) return;
  viewer.replaceChildren();
  if (location.pathname.startsWith(siteRoot.pathname + "glb/")) {
    if (history.state?.fromCatalog) history.back();
    else {
      history.replaceState(null, "", catalogPath);
      updateMetadata();
    }
  }
};

function makeCard(model) {
  const card = byId("card").content.firstElementChild.cloneNode(true);
  const image = card.querySelector("img");
  const preview = (/\.glb$/i.test(model.downloadUrl)
    ? model.downloadUrl.replace(/\.glb$/i, ".webp")
    : null);
  image.loading = "lazy";
  function showPlaceholder() {
    image.onerror = null;
    image.src = "assets/icon.png";
    image.style.width = "20%";
  }
  if (preview) {
    image.onerror = showPlaceholder;
    image.src = preview;
  } else {
    showPlaceholder();
  }
  setDetails(card, model);
  const open = card.querySelector(".openPreview");
  open.textContent = model.name;
  open.setAttribute("aria-haspopup", "dialog");
  open.href = new URL(modelPath(model), siteRoot);
  open.onclick = event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    history.pushState({ fromCatalog: true }, "", open.href);
    syncPreview();
  };
  return card;
}

function render() {
  const query = search.value.trim().toLowerCase();
  const matches = models.filter(model => {
    if (selectedCreators.size && !selectedCreators.has(model.owner)) return false;
    if (selectedTags.size && !model.tags.some(tag => selectedTags.has(tag))) return false;
    return [model.name, model.owner, ...model.tags].join(" ").toLowerCase().includes(query);
  });
  if (sort.value !== "featured") {
    const direction = sort.value === "alpha" ? 1 : -1;
    matches.sort((a, b) => direction * a.name.localeCompare(b.name));
  }

  byId("reset").hidden = !selectedTags.size && !selectedCreators.size && !query;
  byId("count").textContent = matches.length;
  results.replaceChildren(...matches.map(makeCard));
  byId("message").hidden = matches.length > 0;
  byId("message").textContent = "No models found. Try another search or clear the filters.";
  lucide.createIcons();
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
    input.oninput();
  }
  render();
}

async function load() {
  const response = await fetch(new URL("data/glb.json", contentRoot));
  if (!response.ok) throw new Error("GLB catalog unavailable");
  const catalog = await response.json();
  models = catalog.map(model => ({
    ...model,
    downloadUrl: new URL(model.downloadUrl, contentRoot).href
  }));
  makeFilters("tags", models.flatMap(model => model.tags), selectedTags, "tag");
  makeFilters("creators", models.map(model => model.owner).filter(Boolean), selectedCreators, "user");
  render();
  window.addEventListener("popstate", syncPreview);
  syncPreview();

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
    if (event.key === "/" && !byId("glbPanel").hidden && !dialog.open && !event.target.matches("input")) {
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
    positionIndicator();
  }

  for (const tab of tabs) tab.addEventListener("click", () => select(tab));
  tablist.addEventListener("keydown", event => {
    const index = tabs.indexOf(event.target);
    if (index < 0) return;
    const next = {
      ArrowLeft: (index - 1 + tabs.length) % tabs.length,
      ArrowRight: (index + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    tabs[next].focus();
    select(tabs[next]);
  });

  positionIndicator();
  const resize = new ResizeObserver(positionIndicator);
  for (const tab of tabs) resize.observe(tab);
}

setupResourceTabs();
lucide.createIcons();
load().catch(error => {
  console.error(error);
  byId("message").textContent = "Unable to load the GLB catalog. Please try again later.";
});
