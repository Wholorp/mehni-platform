const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46] // %PDF
const DOCX_MAGIC = [0x50, 0x4b, 0x03, 0x04] // PK.. (zip)

function bytesStartWith(buf: Uint8Array, sig: number[]) {
  if (buf.length < sig.length) return false
  for (let i = 0; i < sig.length; i++) if (buf[i] !== sig[i]) return false
  return true
}

export function checkContentLength(
  headers: Headers,
  maxBytes = 5 * 1024 * 1024
): { ok: true } | { ok: false; error: string } {
  const cl = parseInt(headers.get("content-length") || "0", 10)
  if (cl > maxBytes) return { ok: false, error: "File too large (max 5MB)" }
  return { ok: true }
}

export async function validateCvFile(
  file: File,
  maxBytes = 5 * 1024 * 1024
): Promise<{ ok: true; kind: "pdf" | "docx" } | { ok: false; error: string }> {
  if (!file) return { ok: false, error: "No file provided" }
  if (file.size === 0) return { ok: false, error: "Empty file" }
  if (file.size > maxBytes) return { ok: false, error: "File too large (max 5MB)" }

  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer())
  if (bytesStartWith(head, PDF_MAGIC)) return { ok: true, kind: "pdf" }
  if (bytesStartWith(head, DOCX_MAGIC)) return { ok: true, kind: "docx" }
  return { ok: false, error: "Unsupported file format (PDF/DOCX only)" }
}
