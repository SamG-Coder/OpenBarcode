//! OpenBarcode's headless API. All processing, including camera frames, is local.
#![forbid(unsafe_code)]
mod catalog;
mod channel;
mod code_one;
mod color;
mod composite;
mod grid;
mod linear;
mod postal;
mod reader;
mod relief;
mod sample;
pub use relief::scan_stl;
#[cfg(target_arch = "wasm32")]
mod wasm;
mod writer;

pub use catalog::{Format, catalog};
pub use reader::{Read, scan_camera_frame, scan_rgba};
pub use writer::{Settings, generate};
