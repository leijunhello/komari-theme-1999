import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(await readFile(join(root, "komari-theme.json"), "utf8"));
const prefix = `/themes/${manifest.short}/dist/`;

async function files(folder, relative = "") {
  const entries = await readdir(join(folder, relative), { withFileTypes: true });
  const result = await Promise.all(entries.map((entry) => {
    const filename = join(relative, entry.name);
    return entry.isDirectory() ? files(folder, filename) : [filename];
  }));
  return result.flat();
}

const input = join(root, "src");
const output = join(root, "dist");
const assets = await Promise.all((await files(input)).sort().map(async (name) => ({
  name, content: await readFile(join(input, name)),
})));
const digest = createHash("sha256");
for (const { name, content } of assets) digest.update(name).update(content);
const version = digest.digest("hex").slice(0, 12);

for (const { name, content } of assets) {
  const full = join(output, name);
  await mkdir(dirname(full), { recursive: true });
  let result = content;
  if (name === "index.html") {
    result = content.toString("utf8").replace(/(src|href)="((?:assets\/|favicon\.svg)[^"]*)"/g,
      (_, attribute, asset) => `${attribute}="${prefix}${asset}?v=${version}"`);
  } else if (name.endsWith(".js")) {
    result = content.toString("utf8").replace(/(\bfrom\s+)(["'])(\.[^"']+)\2/g,
      (_, head, quote, asset) => `${head}${quote}${asset}?v=${version}${quote}`);
  } else if (name.endsWith(".css")) {
    result = content.toString("utf8").replace(/url\((['"]?)(\.\.[^)'"\s]+)\1\)/g,
      (_, quote, asset) => `url(${quote}${asset}?v=${version}${quote})`);
  }
  await writeFile(full, result);
}

console.log(`Komari 1999 built ${assets.length} assets (${version})`);
