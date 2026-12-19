import { Decoder, Stream } from "npm:@garmin/fitsdk@21.223.0";
import { unzipSync } from "npm:fflate@0.8.4";

const maxBytes = 8 * 1024 * 1024;

// Garmin Personal API ham FIT veya içinde FIT bulunan bir ZIP döndürebilir.
export async function readGarminFit(response: Response) {
  if (!response.body || Number(response.headers.get("content-length")) > maxBytes) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > maxBytes) return null;
    chunks.push(chunk);
  }
  let bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    let found = false;
    const files = unzipSync(bytes, {
      filter(entry) {
        if (found || !/\.fit$/i.test(entry.name) || entry.originalSize > maxBytes) return false;
        found = true;
        return true;
      },
    });
    const fit = Object.values(files)[0];
    if (!fit || fit.length > maxBytes) return null;
    bytes = new Uint8Array(fit);
  }
  if (bytes.length < 14) return null;
  const decoder = new Decoder(Stream.fromByteArray(bytes));
  if (!decoder.checkIntegrity()) return null;
  const { messages, errors } = decoder.read({ convertDateTimesToDates: false });
  const records = messages.recordMesgs;
  if (errors.length || !records?.length) return null;
  const degrees = 180 / 2 ** 31;
  const route: number[][] = [];
  const samples: (number | null)[][] = [];
  const start = records.find(r => Number.isFinite(r.timestamp))?.timestamp;
  for (const r of records) {
    if (r.positionLat != null && r.positionLong != null) {
      route.push([r.positionLat * degrees, r.positionLong * degrees]);
    }
    samples.push([
      r.heartRate || null, r.enhancedAltitude ?? r.altitude ?? null,
      r.cadence == null ? null : r.cadence + (r.fractionalCadence || 0),
      r.distance ?? null,
      start != null && r.timestamp != null ? Number(r.timestamp) - Number(start) : null,
    ]);
  }
  return { route, samples };
}
