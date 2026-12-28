export function downloadTextFile(fileName: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

export function toFileName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${slug || "workflow"}.flowforge.json`;
}

/** The end of a sentence saying what an exported file does not hold. */
export function leftOut(headers: number, samples: number): string {
  const parts = [
    headers && `${headers} sensitive header(s)`,
    samples && `${samples} sample output(s)`,
  ].filter(Boolean);
  return parts.length ? ` without ${parts.join(" and ")}` : "";
}
