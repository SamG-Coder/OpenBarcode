use bwipp::{Options, Symbology};
use serde::Deserialize;

use crate::grid::Grid;

#[derive(Clone, Debug, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Settings {
    pub foreground: [u8; 3],
    pub background: [u8; 3],
    /// Pixels per narrow module.
    pub scale: u32,
    pub margin: u32,
    pub height: u32,
    pub ecc: char,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            foreground: [0; 3],
            background: [255; 3],
            scale: 8,
            margin: 4,
            height: 48,
            ecc: 'M',
        }
    }
}

/// Generate an SVG, PNG or raised binary STL. Data is UTF-8, subject to format restrictions.
pub fn generate(
    id: &str,
    data: &str,
    settings: &Settings,
    output: &str,
) -> Result<Vec<u8>, String> {
    if data.is_empty() {
        return Err("Enter some data to generate a barcode.".into());
    }
    if data.len() > 8192 {
        return Err("Input exceeds the 8 KiB limit.".into());
    }
    if output == "stl" && !crate::catalog().iter().any(|f| f.id == id && f.relief) {
        return Err("Select a printable format for STL.".into());
    }
    let s = settings;
    if id == "maxicode" && output != "stl" && s.scale < 2 {
        return Err("Use at least two pixels per module for staggered hexagons.".into());
    }
    if !(1..=32).contains(&s.scale) || s.margin > 32 || !(8..=128).contains(&s.height) {
        return Err("Invalid module size, quiet zone or bar height.".into());
    }
    if s.foreground == s.background {
        return Err("Choose different foreground and background colors.".into());
    }
    if matches!(id, "qrcode" | "rgbqr" | "gridmatrix" | "datamatrix") {
        return Grid::encode(id, data, s)?.render(s, output);
    }
    if id == "appclip" {
        return crate::color::appclip(data, s, output);
    }
    if matches!(id, "dxfilm" | "mailmark4") {
        return Grid::tracks(id, data, s)?.render(s, output);
    }
    if id == "channelcode" {
        return crate::channel::encode(data, s)?.render(s, output);
    }
    if matches!(id, "databar_omni" | "databar_truncated" | "databar_limited") {
        return Grid::databar(id, data, s)?.render(s, output);
    }
    if matches!(id, "fim" | "korean_postal") {
        return crate::postal::write(id, data, s)?.render(s, output);
    }
    let sym = if id == "cepnet" {
        if data.len() != 8 {
            return Err("CEPNet requires eight digits.".into());
        }
        Symbology::Postnet
    } else {
        Symbology::from_id(id).ok_or("Unknown barcode format.")?
    };
    let mut opts = Options {
        scale: s.scale,
        quiet_zone: s.margin,
        bar_height: if id.contains("codablock") {
            10
        } else {
            s.height
        },
        foreground: s.foreground,
        background: s.background,
        extras: sym
            .default_extras()
            .iter()
            .map(|&(k, v)| (k.into(), v.into()))
            .collect(),
        ..Options::default()
    };
    if !sym.category().starts_with("2D") && data.len() > 1024 {
        return Err("Use a shorter value for this format (up to 1024 bytes).".into());
    }
    if matches!(id, "code93" | "code93ext") {
        opts = opts.with("includecheck", "true");
    }
    if id == "bc412" {
        opts = opts
            .with("includestartstop", "true")
            .with("includecheck", "true");
    }
    if id.contains("pdf417") {
        return Grid::pdf(sym, data, &opts, s)?.render(s, output);
    }
    match output {
        "stl" => {
            let encoded = sym.encode(data, &opts).map_err(|e| e.to_string())?;
            if let bwipp::Encoded::Hex(code) = encoded {
                return Ok(crate::relief::maxicode(s.margin as usize, |x, y| {
                    code.is_on(y, x)
                }));
            }
            return Grid::from_pattern(encoded, opts.bar_height as usize, s)?.render(s, output);
        }
        "svg" => bwipp::render_svg(sym, data, &opts).map(String::into_bytes),
        "png" => {
            // Bound allocations before entering the raster renderer.
            use bwipp::Encoded::*;
            let (w, h) = match sym.encode(data, &opts).map_err(|e| e.to_string())? {
                Linear(p) => (p.total_width() as usize, s.height as usize),
                Matrix(m) => (m.width(), m.height()),
                Dots(m) => (m.width(), m.height()),
                Stacked(p) => (
                    p.width() as usize,
                    p.height_rows() * (opts.bar_height as usize + 1),
                ),
                Postal4State(p) => (p.len() * 2, 8),
                ColorMatrix(m) => (m.width(), m.height()),
                Hex(_) => (31, 29),
            };
            check_size(w, h, s)?;
            bwipp::render_png(sym, data, &opts)
        }
        _ => return Err("Choose PNG, SVG or STL.".into()),
    }
    .map_err(|e| e.to_string())
}

pub(crate) fn check_size(w: usize, h: usize, s: &Settings) -> Result<(), String> {
    let pad = 2 * s.margin as usize;
    let (width, height) = ((w + pad) * s.scale as usize, (h + pad) * s.scale as usize);
    if width > 32768 || height > 32768 || width * height > 16_777_216 {
        return Err("Image is too large. Reduce the scale or choose SVG.".into());
    }
    Ok(())
}
