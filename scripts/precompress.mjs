import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

const MINIMUM_BYTES = 256;
const WORTHWHILE_RATIO = 0.9;
const PROBE_RATIO = 0.95;
const PROBE_QUALITY = 5;

// a cheap pass says whether the slow one is worth running, so already-compressed
// formats fall out on their own rather than from a list of extensions
const probe = (source) => brotliCompressSync(source, { params: { [constants.BROTLI_PARAM_QUALITY]: PROBE_QUALITY } });

const encodings = {
  br: (source) =>
    brotliCompressSync(source, {
      params: {
        [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
        [constants.BROTLI_PARAM_SIZE_HINT]: source.length,
      },
    }),
  gz: (source) => gzipSync(source, { level: constants.Z_BEST_COMPRESSION }),
};

const sidecar = new RegExp(`\\.(${Object.keys(encodings).join("|")})$`);

const root = process.argv[2] ?? "public";
const saved = Object.fromEntries(Object.keys(encodings).map((extension) => [extension, { files: 0, bytes: 0 }]));

for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile() || sidecar.test(entry.name)) continue;

  const path = join(entry.parentPath, entry.name);
  const source = readFileSync(path);
  if (source.length < MINIMUM_BYTES) continue;
  if (probe(source).length > source.length * PROBE_RATIO) continue;

  for (const [extension, encode] of Object.entries(encodings)) {
    const compressed = encode(source);
    if (compressed.length > source.length * WORTHWHILE_RATIO) continue;

    writeFileSync(`${path}.${extension}`, compressed);
    saved[extension].files += 1;
    saved[extension].bytes += source.length - compressed.length;
  }
}

for (const [extension, { files, bytes }] of Object.entries(saved)) {
  console.log(`${extension}: precompressed ${files} files, ${(bytes / 1024).toFixed(1)}KB smaller on the wire`);
}
