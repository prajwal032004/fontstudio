let pendingFile: File | null = null;

export function setPendingHandwritingFile(file: File | null) {
  pendingFile = file;
}

export function takePendingHandwritingFile(): File | null {
  const f = pendingFile;
  pendingFile = null;
  return f;
}
