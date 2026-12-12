//! Browser ABI. Keep image buffers binary and serialize only small records.
use crate::{Read, catalog, generate, scan_rgba, scan_stl};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub fn formats() -> String {
    serde_json::to_string(&catalog()).expect("catalog contains only strings and flags")
}

#[wasm_bindgen]
pub fn write(id: &str, data: &str, options: &str, output: &str) -> Result<Vec<u8>, JsError> {
    let settings = serde_json::from_str(options)?;
    generate(id, data, &settings, output).map_err(|msg| JsError::new(&msg))
}

fn json(reads: Result<Vec<Read>, String>) -> Result<String, JsError> {
    let results = reads.map_err(|msg| JsError::new(&msg))?;
    Ok(serde_json::to_string(&results)?)
}

#[wasm_bindgen]
pub fn scan(pixels: &[u8], width: usize, height: usize, live: bool) -> Result<String, JsError> {
    json(scan_rgba(pixels, width, height, live))
}

#[wasm_bindgen]
pub fn read_stl(bytes: &[u8]) -> Result<String, JsError> {
    json(scan_stl(bytes))
}

#[wasm_bindgen]
pub fn camera_frame(
    pixels: &[u8],
    width: usize,
    height: usize,
    index: u32,
) -> Result<String, JsError> {
    json(crate::scan_camera_frame(pixels, width, height, index))
}
