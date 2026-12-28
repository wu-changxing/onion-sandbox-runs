import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { assets } from "./assets";
import { Buffer } from "buffer";
const http = httpRouter();
http.route({
  path: "/api/run-event",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    if (
      !process.env.CALLBACK_SECRET ||
      (req.headers.get("X-Callback-Secret") ??
        req.headers.get("CALLBACK_SECRET")) !== process.env.CALLBACK_SECRET
    )
      return new Response(null, { status: 403 });
    const { runId, kind, message } = await req.json();
    const ok = await ctx.runMutation(internal.runs.step, {
      runId,
      kind,
      message,
    });
    return new Response(null, { status: ok ? 204 : 409 });
  }),
});
const mime: Record<string, string> = {
  js: "text/javascript",
  css: "text/css",
  html: "text/html",
  woff2: "font/woff2",
  svg: "image/svg+xml",
};
http.route({
  pathPrefix: "/",
  method: "GET",
  handler: httpAction(async (_, req) => {
    const path = new URL(req.url).pathname;
    const file = path.startsWith("/assets/") ? path : "/index.html";
    if (!assets[file]) return new Response(null, { status: 404 });
    return new Response(new Uint8Array(Buffer.from(assets[file], "base64")), {
      headers: {
        "Content-Type":
          mime[file.split(".").pop()!] || "application/octet-stream",
        "Cache-Control": file.endsWith("html")
          ? "no-cache"
          : "public,max-age=31536000,immutable",
      },
    });
  }),
});
export default http;
