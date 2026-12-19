import { Encoder } from "npm:@garmin/fitsdk@21.223.0";
import { zipSync } from "npm:fflate@0.8.4";
import { readGarminFit } from "../supabase/functions/_shared/garmin-fit.ts";

Deno.test("Ham FIT, sıkıştırılmış ve sıkıştırılmamış ZIP aynı ölçümleri verir", async () => {
  const encoder = new Encoder();
  for (let i = 0; i < 150; i++) {
    const record = {
      mesgNum: 20, timestamp: 900000000 + i * 5, distance: i * 10,
      heartRate: 110 + i % 30, cadence: 75, enhancedAltitude: 100 + i,
      positionLat: 2 ** 29, positionLong: -(2 ** 28) + i * 1000,
    };
    encoder.writeMesg(record);
  }
  const bytes = new Uint8Array(encoder.close());
  for (const data of [bytes, zipSync({ "a.FIT": bytes }), zipSync({ "folder/a.fit": bytes }, { level: 0 })]) {
    const fit = await readGarminFit(new Response(data));
    if (!fit || fit.route.length !== 150 || fit.route[0].join() !== "45,-22.5" ||
        fit.samples[149].join() !== "139,249,75,1490,745") throw Error("FIT dönüşümü");
  }
  bytes[40] ^= 1;
  for (const data of [bytes, bytes.slice(0, 12), zipSync({ "empty.txt": bytes })]) {
    if (await readGarminFit(new Response(data))) throw Error("Bozuk dosya kabul edildi");
  }
});
