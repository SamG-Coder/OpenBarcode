# OpenBarcode

[Generate a barcode](https://samg-coder.github.io/OpenBarcode/) · [Scan a file or use a camera](https://samg-coder.github.io/OpenBarcode/scan/) · [Browse the catalog](https://samg-coder.github.io/OpenBarcode/formats/) · [Run a stocktake](https://samg-coder.github.io/OpenBarcode/stocktake/) · [Design and print labels](https://samg-coder.github.io/OpenBarcode/labels/)

OpenBarcode provides a Rust library and a static WebAssembly app. The browser processes text, images, meshes and video locally in a dedicated worker. The site serves the app and its fonts. It does not receive barcode contents or camera frames.

## What works

- The catalog contains **160 entries** including variants, application profiles and composite combinations. It covers linear, retail, postal, matrix, stacked, GS1, HIBC and colour formats. Use **Formats** to see the exact list. Each entry has example data you can edit.
- Generate PNG and SVG. Change module size, quiet zone and colours where applicable. Standard QR also supports four levels of error correction.
- Drop or paste a barcode image in **Scan**, choose a binary STL file or permit camera access over HTTPS or localhost. For best results, fill the frame with a single upright, well-lit code and leave a clear border.
- [Open a raised QR](https://samg-coder.github.io/OpenBarcode/3d-barcodes/) or select **Formats → 3D printable** and choose a format. Rotate the preview and download **STL**. The 157 supported entries use a 1 mm module pitch, 1.6 mm base and 0.8 mm relief. When either side exceeds 256 modules, the pitch drops to 0.5 mm. Verify that the printer can resolve the narrower raised faces. Use millimetres when slicing. Dark raised faces over a light base help optical scans. Keep a copy at the original scale and orientation for the geometry reader.
- Open [Layered RGB QR](https://samg-coder.github.io/OpenBarcode/layered-rgb-qr/) and enter three nonempty lines. The generator places three QR symbols in separate RGB channels at the same version. Use a lossless image. The reader separates the channels and returns each payload. This is an experimental OpenBarcode layout. It does not implement JAB Code.

## Stocktake workflow

1. Open [Stocktake](https://samg-coder.github.io/OpenBarcode/stocktake/). Use **New count** or edit the current session name to set the site, operator and count reference.
2. Start with **Item count**, **Location & item**, **Batch & quantity** or **Serial tracking**. Under **Layouts**, build a reusable sequence with up to 12 named fields. Each field becomes a file column. Reorder fields, keep values between scans, choose the default view and file type, and optionally scan the quantity last. Mark a field unique to reject a second scan of the same serial in this session. Unique records always count one unit.
3. Type or scan into the input with an Enter suffix, choose an image or allow camera access. To count the same label again on camera, remove it from view and present it again. Click a kept field to change it. A row is saved when the entire sequence is complete. Matching fields group by exact text, including leading zeroes.
4. Choose **Import → Expected stock** for a CSV template tailored to the layout. Include one row per group and an integer **Expected** column. Missing groups count as zero. Unlisted stock has an expected quantity of zero. Review **Variances** and use **Scan log** to edit individual entries.
5. **Finish count** locks records until you reopen the session. **Sessions** lists previous counts. Export includes all records, even while a filter is active.

| Export | Contents |
| --- | --- |
| Excel (.xlsx) | Counts, Scan log, Summary and Changes. Barcodes are text, quantities are numbers and nonzero variances are highlighted. |
| CSV or TSV | Choose grouped totals, individual records or the change history. Import barcode columns as text. Formula-like strings receive an apostrophe. |
| JSON backup | Restore a separate copy of a session with its layout, counts, expected stock and changes. Restore accepts up to 100,000 records and 32 MiB. Larger JSON exports are marked as archives for external use. Use **Layouts** to download a blank layout independently. |

Storage uses IndexedDB on the current browser and origin. The app checks for changes by other tabs before writing. Keep regular backups. Clearing site data or losing the device can remove unexported counts. Backup files contain the inventory and operator information in plain text. The operator name is self-reported. The change history is for local review and is editable through backups. There is no login, cross-device sync, access control or tamper-proof audit service.

## Design and print labels

Open [Labels](https://samg-coder.github.io/OpenBarcode/labels/) to try three example products. **Designs** offers a blank canvas and inventory, shelf, asset and address layouts. The preview shows the selected record. Use the arrows below the label to check the others.

1. **Choose data.** In Stocktake, click **Labels** and select grouped counts or individual scans. This imports a snapshot. Reimport after further counting. Alternatively, use **Import data** to choose a CSV, TSV or Excel file, select a worksheet, or type field names. Use text cells for identifiers with leading zeroes. Formulas use cached results. Workbook styles and custom number formats do not transfer.
2. **Connect fields.** Choose an automatic starter layout or keep your current design and match each field to a source column. Click or drag a field onto the label. Text and barcode content can contain placeholders such as `{{Barcode}}`. In the data table you can edit values, add rows, and click a heading to rename a field. These changes leave the original file or stocktake intact.
3. **Lay out the label.** Select a size, custom dimensions or orientation. Drag objects, resize at the corners, and use the properties panel for exact positioning and rotation. Text shrinks to its box. Use Shift or the multi-select tool for alignment. Layers can be reordered, locked and hidden. On phones, use the Insert, Layers and Properties tabs under the preview. The workspace supports pinch zoom and touch dragging. Undo and redo apply to the current tab's editing session.
4. **Save.** The browser keeps the draft on this device. Save named designs locally or download editable JSON. Templates include artwork, literal content and field names. Select **Include all records** for a complete project. Keep exported files secure. They are unencrypted. Clearing site storage removes local drafts and saved designs.
5. **Print.** Choose a thermal roll, sheet or custom paper. Sheet presets include 21 and 14 labels on A4, and 30 and 10 on US Letter. Select a matching label size first. Adjust margins, gaps and starting position for partly used sheets. Choose a fixed copy count or use an integer field such as Quantity. Zero quantities are skipped. The page preview shows the first sheet. Print PDFs at actual size without scaling, using the matching media. Check one physical label for alignment and readability before a large run.

The Rust/WASM file worker reads spreadsheets and builds PDFs with exact page dimensions and losslessly compressed raster artwork at 203, 300 or 600 dpi. Repeated copies reuse one image. PNG exports the current label. Printing uses a browser PDF viewer or the device's print menu. Printer-specific drivers and raw printer command languages are outside the app.

Imports support up to 24 MiB, 100,000 records, 128 columns and two million cells. Editable JSON imports support up to 64 MiB. A design supports 250 objects, 5–500 mm per side and 80 history steps. PDF batches support up to 10,000 labels, 16 million pixels per label and 96 MiB of compressed image data. Use smaller batches on memory-constrained devices.

## Site structure

The production build writes individual HTML documents and [a sitemap](https://samg-coder.github.io/OpenBarcode/sitemap.xml). Edit the page definitions in [web/pages.js](web/pages.js) and the HTML builder in [scripts/pages.mjs](scripts/pages.mjs). The format directory uses the same Rust catalog as the app. Update the production origin if hosting a fork. The stocktake module loads the Rust [file engine](crates/stocktake/src/lib.rs) in a separate worker when a spreadsheet or delimited file is needed.

## Coverage and limits

Each catalog entry has clean PNG and SVG regression fixtures. The STL tests cover every enabled format. DotCode and GS1 DotCode print as individual raised dots. MaxiCode uses staggered raised hexagons and requires at least two pixels per module for image export. Ultracode, App Clip and Layered RGB QR use colour or shapes outside the STL renderer. These exercise our writer and reader together. They do not certify standards conformance, independent reader compatibility, every legal input or camera performance. Camera and rotated-photo detection vary by format. Some specialized readers rely on aligned modules and support only a subset of encodings. Prefer a lossless original for stacked codes, dense colour codes and postal marks. No printer or physical-camera qualification is implied.

Some profiles share the same carrier. Results can contain check digits, raw GS1 fields with group separators or alternatives such as Code 39 Extended. Composite results separate components with a vertical bar. Review the decoded data before using it. A syntactically valid symbol does not register an identifier with a postal operator, retailer or Apple.

The STL reader reconstructs the module grid from the top facets of an upright OpenBarcode binary STL. It does not read a hidden payload or process arbitrary 3D scans. Export is limited to 256 mm per side and 54,000 cells including margins, with a 32 MiB mesh limit. Large symbols may need a smaller quiet zone or a shorter message.

## Use the Rust library

```rust
use openbarcode::{catalog, generate, scan_rgba, Settings};

fn main() -> Result<(), String> {
    let id = "qrcode";
    let options = Settings { scale: 6, ..Settings::default() };
    let png = generate(id, "OpenBarcode", &options, "png")?;
    let image = image::load_from_memory(&png).map_err(|e| e.to_string())?.to_rgba8();
    let reads = scan_rgba(&image, image.width() as usize, image.height() as usize, false)?;
    assert_eq!(reads[0].text, "OpenBarcode");
    assert!(catalog().iter().any(|format| format.id == id));
    Ok(())
}
```

The example uses the `image` dev dependency to unpack PNG. Pass packed RGBA8 bytes to `scan_camera_frame(&pixels, width, height, index)` for video. Increment the index on each processed frame. The scanner checks the module grid on every frame and rotates through the more expensive detectors over eight frames. Use `scan_stl(&bytes)` for relief files. The WASM interface in [src/wasm.rs](src/wasm.rs) passes images as typed arrays and returns small records as JSON.

## Build and test

Use stable Rust with the WebAssembly target, Node.js 24 and the matching wasm-bindgen CLI.

```sh
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.130 --locked
npm ci
npm run build
npm start
```

Open [the local site](http://127.0.0.1:4141/OpenBarcode/). The build writes deployable files to `dist/`. The site uses relative URLs. The [Pages workflow](.github/workflows/pages.yml) builds and tests changes, then publishes successful pushes to main.

```sh
cargo fmt -p openbarcode -p stocktake --check
cargo test --workspace --release --locked
cargo run --release --example coverage
npx playwright install chromium
npm test
```

On Windows the browser tests use installed Microsoft Edge. Set `OPENBARCODE_URL` to test a deployed URL with a trailing slash. The browser suite reports median, 95th percentile and maximum engine time across clean examples at four pixels per module, excluding browser raster decoding and worker transport. It also exercises actual downloads and a simulated video track. After building, run `npm run benchmark` to compare full and scheduled detection on a repeatable synthetic frame containing no barcode. The scheduled version distributes work across frames, so per-frame time and time to detect a particular barcode are different measurements.

## Extend the catalog

1. Add an ID, group, sample and capabilities in [src/catalog.rs](src/catalog.rs). BWIPP entries are discovered automatically.
2. Route generation in [src/writer.rs](src/writer.rs). Reuse [Grid](src/grid.rs) for colour, raster, vector and relief output.
3. Add optical detection or structural decoding in [src/reader.rs](src/reader.rs) and [src/sample.rs](src/sample.rs). Validate ambiguous inputs and checksums. Keep clean-grid assumptions explicit.
4. Add expected payloads to [tests/payloads.json](tests/payloads.json) and exercise independent messages, malformed inputs and any new export path in [tests/roundtrip.rs](tests/roundtrip.rs).

## License and credits

[MIT](LICENSE). OpenBarcode uses [bwipp-rs](https://crates.io/crates/bwipp-rs) and a [locally adapted version](vendor/README.md) of [AnyD](https://crates.io/crates/anyd). Postal patterns were cross-checked with [Zint](https://github.com/zint/zint/blob/master/backend/postal.c). See [NOTICE](NOTICE) and the [distributed dependency licenses](https://samg-coder.github.io/OpenBarcode/licenses.txt).
