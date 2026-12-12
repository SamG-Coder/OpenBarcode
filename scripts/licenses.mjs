import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";

export function rustLicenses() {
  const metadata = JSON.parse(
    execFileSync(
      "cargo",
      [
        "metadata",
        "--format-version",
        "1",
        "--locked",
        "--filter-platform",
        "wasm32-unknown-unknown",
      ],
      { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
    ),
  );
  return metadata.packages
    .map((pkg) => {
      const dir = dirname(pkg.manifest_path);
      const names = readdirSync(dir).filter((name) =>
        /^(license|licence|copying|notice)([-.].*)?$/i.test(name),
      );
      const selected = names.filter(
        (name) =>
          !name.toLowerCase().includes("apache") ||
          !names.some((n) => n.toLowerCase().includes("mit")),
      );
      const texts = selected.flatMap((name) => {
        try {
          return [readFileSync(join(dir, name), "utf8")];
        } catch {
          return [];
        }
      });
      return [
        pkg.name +
          " " +
          pkg.version +
          " (" +
          (pkg.license || "see upstream") +
          ")",
        pkg.repository,
        ...texts,
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n\n");
}
