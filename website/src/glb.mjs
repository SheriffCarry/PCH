
export const slots = {
  AK: "Assault Rifle",
  Sniper: "Sniper",
  MP5: "MP5",
  MG5: "Machine Gun",
  Shotgun: "Shotgun",
  Revolver: "Revolver",
  Mac10: "MAC-10",
  Semi: "Semi Auto",
  FAMAS: "FAMAS",
  Pistol: "Pistol",
  Deagle: "Desert Eagle",
  Bayonet: "Bayonet",
  Karambit: "Karambit"
};
export async function forSlot(file, slot) {
  if (!Object.hasOwn(slots, slot)) throw new Error("Unknown model slot");
  const header = new DataView(await file.slice(0, 20).arrayBuffer());
  if (header.byteLength !== 20 || header.getUint32(0, true) !== 0x46546c67 ||
      header.getUint32(4, true) !== 2 || header.getUint32(8, true) !== file.size ||
      header.getUint32(16, true) !== 0x4e4f534a) {
    throw new Error("Invalid GLB header");
  }
  const end = 20 + header.getUint32(12, true);
  if (end > file.size || end % 4) throw new Error("Invalid GLB chunk length");
  const data = JSON.parse(await file.slice(20, end).text());
  const root = data.nodes[data.scenes[data.scene ?? 0].nodes[0]];
  const node = root.children?.length ? data.nodes[root.children[0]] : root;
  if (node?.mesh == null) throw new Error("Missing model mesh");
  if (node.name === slot) return file;
  node.name = slot;

  // Pad JSON to four bytes and reuse the entire binary payload unchanged.
  const json = new TextEncoder().encode(JSON.stringify(data));
  const padding = new Uint8Array((4 - json.length % 4) % 4).fill(0x20);
  const length = json.length + padding.length;
  header.setUint32(8, 20 + length + file.size - end, true);
  header.setUint32(12, length, true);
  return new Blob([header, json, padding, file.slice(end)], { type: "model/gltf-binary" });
}
