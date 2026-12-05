let counter = 0;

/** Registers raw font bytes with the page so text can be rendered in it. Returns the CSS family name. */
export async function registerFontBytes(bytes: Uint8Array | ArrayBuffer, prefix = "fs-test"): Promise<{ family: string; face: FontFace }> {
  const family = `${prefix}-${Date.now().toString(36)}-${counter++}`;
  const buf = bytes instanceof Uint8Array ? bytes.slice().buffer : bytes;
  const face = new FontFace(family, buf as ArrayBuffer);
  await face.load();
  document.fonts.add(face);
  return { family, face };
}

export function unregisterFont(face: FontFace | null | undefined) {
  if (face) document.fonts.delete(face);
}
