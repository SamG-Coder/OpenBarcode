# Decoder dependency

`anyd` is the library source of [AnyDCode 0.3.1](https://crates.io/crates/anyd/0.3.1) under the MIT license. The package is kept here so that native Rust and WASM builds can use the same targeted changes. Its examples and external test data are omitted.

* The PDF417 module exposes its existing codeword table for GS1 Composite.
* The Code 39 module exposes its Full ASCII conversion for ambiguous readings.
* The Data Matrix decoder also accepts Shift 2 and Shift 2 plus Upper Shift fill immediately before an explicit Text or C40 unlatch. The datamatrix 0.3 encoder uses these sequences. Re-encoding may choose different padding.
* DataBar decodes the linked GTIN ranges and accepts the Expanded linkage bit. OpenBarcode reads the matching secondary component separately.
* The QR segment parser accepts first-position FNC1 and interprets percent escapes in GS1 alphanumeric segments.
* Australia Post prefers character data when both customer field interpretations are legal. This matches the default writer. The bars alone cannot always establish the sender's intent.

The integration tests in the parent crate exercise these cases. When upgrading, recheck upstream support and remove patches that are no longer necessary.
