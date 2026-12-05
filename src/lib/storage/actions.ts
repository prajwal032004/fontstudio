/** Client-side project library operations shared by the dashboard and library views. */
import type { FontProject } from "@/types/font";
import { uid } from "@/lib/font-engine/geometry";
import { parseProjectFile, projectFileName, projectFromFontBinary, serializeProject } from "@/lib/project-io/project-file";
import { ProjectFormatError } from "@/lib/project-io/normalize";
import { downloadBlob } from "@/lib/utils";
import { deleteProject, loadProject, saveProject } from "./db";

export const MAX_IMPORT_BYTES = 60 * 1024 * 1024;

export async function duplicateProject(id: string): Promise<FontProject> {
  const r = await loadProject(id);
  if (!r) throw new Error("Project not found");
  const now = Date.now();
  const copy: FontProject = {
    ...structuredClone(r.project),
    id: uid("p"),
    createdAt: now,
    updatedAt: now,
  };
  copy.info.familyName = `${r.project.info.familyName} Copy`;
  await saveProject(copy);
  return copy;
}

export async function renameProject(id: string, familyName: string) {
  const r = await loadProject(id);
  if (!r) throw new Error("Project not found");
  const p = { ...r.project, info: { ...r.project.info, familyName }, updatedAt: Date.now() };
  await saveProject(p);
}

export async function removeProject(id: string) {
  await deleteProject(id);
}

export async function exportProjectFile(id: string) {
  const r = await loadProject(id);
  if (!r) throw new Error("Project not found");
  downloadBlob(serializeProject(r.project), projectFileName(r.project), "application/json");
}

/** Import a project file (.json) or an existing font (TTF/OTF/WOFF/WOFF2). */
export async function importProjectFromFile(file: File): Promise<FontProject> {
  if (file.size > MAX_IMPORT_BYTES) throw new ProjectFormatError("File is larger than 60 MB.");
  const lower = file.name.toLowerCase();
  let p: FontProject;
  if (lower.endsWith(".json")) {
    p = parseProjectFile(await file.text());
    p.imports = [...p.imports, { id: uid("i"), kind: "project", fileName: file.name, date: Date.now(), glyphIds: [] }];
  } else if (/\.(ttf|otf|woff2?)$/.test(lower)) {
    p = await projectFromFontBinary(new Uint8Array(await file.arrayBuffer()), file.name);
  } else {
    throw new ProjectFormatError("Unsupported file. Use a .fontstudio.json project or a TTF, OTF, WOFF or WOFF2 font.");
  }
  await saveProject(p);
  return p;
}
