// Bu dosya yalnızca lab.py tarafından hazırlanan geçici çalışma alanında çalışır.
import handlers from "./handlers.ts";
const port = Number(Deno.args[0]);
const host = "127.0.0.1:" + port;
const mime: Record<string,string> = {
  html: "text/html; charset=utf-8", js: "text/javascript", mjs: "text/javascript",
  css: "text/css", svg: "image/svg+xml", json: "application/json", png: "image/png",
  webp: "image/webp", woff2: "font/woff2", wasm: "application/wasm"
};
const csp = "default-src 'self'; connect-src 'self' http://127.0.0.1:54321 ws://127.0.0.1:54321; " +
  "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; " +
  "object-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
if ((await Deno.permissions.request({name:"net", host:"example.invalid"})).state !== "denied")
  throw Error("Dış ağ erişimi açık");
Deno.serve({hostname:"127.0.0.1",port}, async req => {
  const origin = req.headers.get("origin");
  if (req.headers.get("host") !== host || (origin && origin !== "http://" + host))
    return new Response(null, {status:403});
  const path = new URL(req.url).pathname;
  const demo = /^\/demo-login\/(garmin|samsung|fitbit)$/.exec(path);
  if (demo) {
    if (req.method !== "POST" || origin !== "http://" + host)
      return new Response(null, {status:403});
    const identifier = demo[1] + "@vitalarc.test";
    const password = JSON.parse(await Deno.readTextFile(Deno.args[1]))[identifier];
    if (!password) return new Response(null, {status:503});
    const engine = "/functions/v1/garmin-coach-engine";
    const result = await handlers.get(engine)!(new Request("http://" + host + engine, {
      method:"POST", headers:{"Content-Type":"application/json",origin},
      body:JSON.stringify({action:"loginUser",identifier,password})
    }));
    return new Response(result.body, {status:result.status,headers:{
      "Content-Type":"application/json","Cache-Control":"no-store"
    }});
  }
  const fn = handlers.get(path);
  if (fn) return fn(req);
  const file = path === "/" ? "index.html" : path.slice(1);
  if (!/^[\w./-]+$/.test(file) || file.includes("..") || file === "sw.js")
    return new Response(null, {status:404});
  try {
    return new Response(await Deno.readFile("www/"+file), {headers:{
      "Content-Type":mime[file.split(".").pop()!] || "application/octet-stream",
      "Cache-Control":"no-store", "Content-Security-Policy":csp, "Referrer-Policy":"no-referrer"
    }});
  } catch { return new Response(null, {status:404}); }
});
