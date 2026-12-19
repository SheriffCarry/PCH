const origin = "https://protoxcommunityhub.pages.dev";

export function modelPath(model, type = "glb") {
  const slug = model.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return type + "/" + slug;
}

export function metadata(model) {
  const suffix = model?.type === "css" && model.owner || "Protox Community Hub";
  const title = model ? model.name + " - " + suffix : "Protox Community Hub";
  const credit = model?.owner ? " by " + model.owner : "";
  const description = model?.type === "css"
    ? "Preview and download " + model.name + credit + ", a CSS theme for Protox.io."
    : model
    ? "Preview " + model.name + credit + " in 3D and download the GLB for Protox.io."
    : "Discover community creations for Protox.io. Explore 3D models, CSS themes, crosshairs, scopes, and sounds from fellow players.";
  const image = model?.type === "css" ? model.Image : model ? model.downloadUrl.replace(/\.glb$/i, ".webp") : "src/assets/icon.png";
  const url = origin + "/" + (model ? modelPath(model, model.type) : "");
  return {
    title, description, url,
    "og:title": title,
    "og:description": description,
    "og:url": url,
    "og:image": new URL(image, origin).href,
    "og:image:alt": model?.name || "Protox Community Hub",
    "twitter:card": model ? "summary_large_image" : "summary"
  };
}
