import {buildWllama} from "./build-wllama.mjs";
import { build } from "esbuild";
import { readFile, writeFile, cp, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const dir = "dist";
await mkdir(dir, { recursive: true });
await cp("public", dir, { recursive: true });
await buildWllama(dir + "/ai/wllama");
const key = (await readFile("extension-key.txt", "utf8")).trim();
const manifest = {
  manifest_version: 3,
  name: "모아두기 · 큐레이션 아카이브",
  version: JSON.parse(await readFile("package.json", "utf8")).version,
  minimum_chrome_version: "116",
  description:
    "쇼핑몰 상품과 네이버 지도·카카오맵·Google 지도 맛집을 확인하고 내 Google 시트에 기록합니다.",
  key,
  action: { default_popup: "popup.html", default_title: "모아두기" },
  side_panel: { default_path: "panel.html" },
  content_security_policy: { extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'" },
  options_page: "options.html",
  icons: Object.fromEntries(
    [16, 32, 48, 128].map((n) => [n, "icon-" + n + ".png"]),
  ),
  background: { service_worker: "worker.js", type: "module" },
  permissions: ["activeTab", "scripting", "storage", "identity", "sidePanel"],
  host_permissions: [
    "sheets.googleapis.com", "www.coupang.com", "m.coupang.com", "mc.coupang.com",
    "m.oliveyoung.co.kr", "m.supplyroute.co.kr", "www.oliveyoung.co.kr", "www.musinsa.com", "www.supplyroute.co.kr", "supplyroute.co.kr",
    "www.lush.co.kr", "lush.co.kr", "www.uniqlo.com", "mujikorea.co.kr",
    "www.mujikorea.co.kr", "brand.naver.com", "smartstore.naver.com",
    "m.smartstore.naver.com", "m.brand.naver.com", "m.map.naver.com", "place.map.kakao.com", "map.naver.com", "pcmap.place.naver.com", "m.place.naver.com", "naver.me",
  ].map((host) => "https://" + host + "/*").concat(
    ["www.google.com", "google.com", "maps.google.com", "www.google.co.kr", "google.co.kr", "maps.google.co.kr"].map((host) => "https://" + host + "/maps*"),
  ),
};
const projectConfig = JSON.parse(await readFile("google-client.json", "utf8"));
const client = (
  process.env.GOOGLE_OAUTH_CLIENT_ID ?? projectConfig.clientId
).trim();
if (client) {
  if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(client))
    throw Error("Google OAuth 클라이언트 ID 형식을 확인하세요.");
  manifest.oauth2 = {
    client_id: client,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  };
}
await writeFile(
  path.join(dir, "manifest.json"),
  JSON.stringify(manifest, null, 2),
);
await build({
  entryPoints: {
    theme: "src/theme.css",
    popup: "src/popup.jsx",
    options: "src/options.jsx",
    worker: "src/worker.js",
    "ai/download": "src/ai-download.js",
    "ai/infer": "src/ai-infer.js",
  },
  outdir: dir,
  bundle: true,
  loader: { ".woff2": "file" },
  assetNames: "assets/[name]-[hash]",
  minify: true,
  format: "esm",
  target: "chrome116",
  legalComments: "eof",
  define: { "process.env.NODE_ENV": '"production"' },
});
for (const [name, title] of [
  ["popup", "모아두기"],
  ["options", "모아두기 설정"],
  ["panel", "모아두기"],
]) {
  const bundle = name === "panel" ? "popup" : name;
  const html =
    '<!doctype html><html lang="ko" data-seed data-seed-color-mode="system" data-seed-user-color-scheme="light"><head><meta charset="utf-8"><link rel="stylesheet" href="theme.css"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' +
    title +
    '</title><script src="theme.js"></script><link rel="stylesheet" href="' +
    bundle +
    '.css"></head><body><div id="root"></div><script type="module" src="' +
    bundle +
    '.js"></script></body></html>';
  await writeFile(path.join(dir, name + ".html"), html);
}
console.log(
  "모아두기 빌드 완료 · Google OAuth " + (client ? "설정됨" : "미설정"),
);

// Distribute the original license and notice texts with the local bundle.
const { readdir } = await import("node:fs/promises");
const licenses = [
  "Pretendard · SIL Open Font License\n" +
    (await readFile("node_modules/pretendard/dist/LICENSE.txt", "utf8")),
];
async function collect(packageDir) {
  const pkg = JSON.parse(
    await readFile(path.join(packageDir, "package.json"), "utf8"),
  );
  const files = (await readdir(packageDir)).filter((x) =>
    /^(LICENSE|LICENCE|NOTICE)(\..*)?$/i.test(x),
  );
  for (const file of files)
    licenses.push(
      pkg.name +
        " " +
        pkg.version +
        " · " +
        file +
        "\n" +
        (await readFile(path.join(packageDir, file), "utf8")),
    );
}
for (const ent of await readdir("node_modules", { withFileTypes: true })) {
  if (!ent.isDirectory() || ent.name.startsWith(".")) continue;
  const name = path.join("node_modules", ent.name);
  if (ent.name.startsWith("@")) {
    for (const child of await readdir(name))
      await collect(path.join(name, child));
  } else await collect(name);
}
await writeFile(
  path.join(dir, "THIRD-PARTY-NOTICES.txt"),
  licenses.join("\n\n"),
);
