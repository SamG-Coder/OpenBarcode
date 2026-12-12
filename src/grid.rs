//! Common module grid for QR, colour layers, Grid Matrix and relief printing.
use crate::Settings;
use anyd::{
    SymbolMeta,
    codes::{
        gridmatrix::GridMatrixEncoder,
        qr::{EcLevel, QrEncoder},
    },
    output::Encoding,
    traits::Encode,
};
use std::fmt::Write;

pub(crate) struct Grid {
    pub w: usize,
    pub h: usize,
    pub cells: Vec<[u8; 3]>,
    pub dots: bool,
}

impl Grid {
    /// Flatten square modules, bar runs and postal tracks without rasterizing an image.
    pub(crate) fn from_pattern(
        pattern: bwipp::Encoded,
        height: usize,
        s: &Settings,
    ) -> Result<Self, String> {
        use bwipp::{Encoded::*, encoding::Bar4State};
        let ink = |on| if on { s.foreground } else { s.background };
        let expand = |runs: &[u8]| {
            runs.iter()
                .enumerate()
                .flat_map(|(i, n)| std::iter::repeat_n(i % 2 == 0, *n as usize))
                .collect::<Vec<_>>()
        };
        let grid = match pattern {
            Matrix(m) => Self::new(m.width(), m.height(), |x, y| ink(m.get(x, y))),
            Dots(m) => Self {
                dots: true,
                ..Self::new(m.width(), m.height(), |x, y| ink(m.get(x, y)))
            },
            Linear(p) => {
                if p.total_width() > 512 {
                    return Err("The barcode exceeds 512 modules.".into());
                }
                Self::bars(&expand(&p.bars), s, height)
            }
            Stacked(p) => {
                let width = p.width() as usize;
                let rows: Vec<_> = p.rows.iter().map(|r| expand(&r.bars)).collect();
                let pitch = height + 1;
                if rows.is_empty() || width > 512 || rows.len() * pitch > 513 {
                    return Err("The symbol exceeds the print area.".into());
                }
                Self::new(width, rows.len() * pitch - 1, |x, y| {
                    ink(y % pitch < height && rows[y / pitch].get(x) == Some(&true))
                })
            }
            Postal4State(p) => Self::new((p.bars.len() * 2).saturating_sub(1), 8, |x, y| {
                ink(x % 2 == 0
                    && match p.bars[x / 2] {
                        Bar4State::Full => true,
                        Bar4State::Ascender => y < 5,
                        Bar4State::Descender => y >= 3,
                        Bar4State::Tracker => (3..5).contains(&y),
                    })
            }),
            _ => return Err("This format requires a different surface geometry.".into()),
        };
        Ok(grid)
    }
    pub(crate) fn tracks(id: &str, data: &str, s: &Settings) -> Result<Self, String> {
        let encoded = if id == "dxfilm" {
            let e = anyd::codes::dxfilm::DxFilmEncoder::new();
            e.build_text(data).and_then(|sym| e.encode(&sym))
        } else {
            let e = anyd::codes::postal::PostalEncoder::new();
            e.build_mailmark(data).and_then(|sym| e.encode(&sym))
        }
        .map_err(|e| e.to_string())?;
        let Encoding::Matrix(m) = encoded else {
            return Err("Expected a track layout.".into());
        };
        Ok(Self::new(m.width(), 8, |x, y| {
            let row = if id == "dxfilm" {
                y / 4
            } else {
                [0, 0, 0, 1, 1, 2, 2, 2][y]
            };
            if m.get(x, row) {
                s.foreground
            } else {
                s.background
            }
        }))
    }
    pub(crate) fn bars(row: &[bool], s: &Settings, h: usize) -> Self {
        Self::new(row.len(), h, |x, _| {
            if row[x] { s.foreground } else { s.background }
        })
    }
    pub(crate) fn pdf(
        sym: bwipp::Symbology,
        data: &str,
        opts: &bwipp::Options,
        s: &Settings,
    ) -> Result<Self, String> {
        let bwipp::Encoded::Matrix(m) = sym.encode(data, opts).map_err(|e| e.to_string())? else {
            return Err("Expected stacked rows.".into());
        };
        let factor = if sym.id().contains("micro") { 2 } else { 3 };
        Ok(Self::new(m.width(), m.height() * factor, |x, y| {
            if m.get(x, y / factor) {
                s.foreground
            } else {
                s.background
            }
        }))
    }
    pub(crate) fn databar(id: &str, data: &str, s: &Settings) -> Result<Self, String> {
        let enc = anyd::codes::databar::DataBarEncoder::new();
        let body = data.strip_prefix("(01)").unwrap_or(data).as_bytes();
        let sym = if id == "databar_limited" {
            enc.build_limited(body)
        } else {
            enc.build_omni(body)
        }
        .map_err(|e| e.to_string())?;
        let Encoding::Linear(p) = enc.encode(&sym).map_err(|e| e.to_string())? else {
            return Err("Expected a DataBar row.".into());
        };
        Ok(Self::bars(
            &p.modules,
            s,
            if id == "databar_truncated" {
                13
            } else {
                s.height as usize
            },
        ))
    }
    pub fn encode(id: &str, data: &str, s: &Settings) -> Result<Self, String> {
        let level = match s.ecc {
            'L' => EcLevel::L,
            'M' => EcLevel::M,
            'Q' => EcLevel::Q,
            'H' => EcLevel::H,
            _ => return Err("Invalid error correction level.".into()),
        };
        let mut matrices = vec![];
        match id {
            "qrcode" | "rgbqr" => {
                let encoder = QrEncoder::new();
                let mut symbols = vec![];
                let lines = if id == "rgbqr" {
                    data.lines().collect()
                } else {
                    vec![data]
                };
                if id == "rgbqr" && (lines.len() != 3 || lines.iter().any(|s| s.is_empty())) {
                    return Err(
                        "Enter exactly three non-empty lines, one per color channel.".into(),
                    );
                }
                // Equal payloads in every channel would otherwise collapse
                // into a monochrome symbol indistinguishable from a plain QR.
                let identical = lines.len() == 3 && lines[0] == lines[1] && lines[1] == lines[2];
                let mut max_version = 1;
                for line in lines {
                    let sym = encoder.build_text(line, level).map_err(|e| e.to_string())?;
                    if let SymbolMeta::Qr(meta) = &sym.meta {
                        max_version = max_version.max(meta.version.number());
                    }
                    symbols.push(sym);
                }
                for (i, mut sym) in symbols.into_iter().enumerate() {
                    if let SymbolMeta::Qr(meta) = &mut sym.meta {
                        meta.version = anyd::codes::qr::Version::new(max_version).unwrap();
                        if identical {
                            meta.mask =
                                anyd::codes::qr::Mask::new((meta.mask.index() + i as u8) % 8)
                                    .unwrap();
                        }
                    }
                    matrices.push(encoder.encode(&sym).map_err(|e| e.to_string())?);
                }
            }
            "datamatrix" => {
                let e = anyd::codes::datamatrix::DataMatrixEncoder::new();
                let symbol = e.build_text(data).map_err(|e| e.to_string())?;
                matrices.push(e.encode(&symbol).map_err(|e| e.to_string())?);
            }
            "gridmatrix" => {
                let e = GridMatrixEncoder::new();
                let symbol = e.build_text(data).map_err(|e| e.to_string())?;
                matrices.push(e.encode(&symbol).map_err(|e| e.to_string())?);
            }
            _ => return Err("Unsupported matrix.".into()),
        }
        let layers: Vec<_> = matrices
            .iter()
            .filter_map(|enc| match enc {
                Encoding::Matrix(m) => Some(m),
                _ => None,
            })
            .collect();
        let (w, h) = (layers[0].width(), layers[0].height());
        Ok(Self::new(w, h, |x, y| {
            if layers.len() == 3 {
                std::array::from_fn(|i| if layers[i].get(x, y) { 0 } else { 255 })
            } else if layers[0].get(x, y) {
                s.foreground
            } else {
                s.background
            }
        }))
    }

    fn new(w: usize, h: usize, pixel: impl Fn(usize, usize) -> [u8; 3]) -> Self {
        Self {
            dots: false,
            w,
            h,
            cells: (0..w * h).map(|i| pixel(i % w, i / w)).collect(),
        }
    }

    pub fn render(&self, s: &Settings, output: &str) -> Result<Vec<u8>, String> {
        let pad = s.margin as usize;
        let (w, h) = (self.w + pad * 2, self.h + pad * 2);
        let scale = s.scale as usize;
        let (pw, ph) = (w * scale, h * scale);
        match output {
            "svg" => {
                let hex = |rgb: [u8; 3]| format!("#{:02x}{:02x}{:02x}", rgb[0], rgb[1], rgb[2]);
                let mut paths = std::collections::BTreeMap::new();
                for (y, row) in self.cells.chunks_exact(self.w).enumerate() {
                    let mut x = 0;
                    while x < self.w {
                        let start = x;
                        let color = row[x];
                        while x < self.w && row[x] == color {
                            x += 1
                        }
                        if color != s.background {
                            let path = paths.entry(color).or_insert_with(String::new);
                            write!(
                                path,
                                "M{} {}h{}v1H{}z",
                                start + pad,
                                y + pad,
                                x - start,
                                start + pad
                            )
                            .unwrap();
                        }
                    }
                }
                let mut svg = format!(
                    r#"<svg xmlns="http://www.w3.org/2000/svg" width="{pw}" height="{ph}" viewBox="0 0 {w} {h}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="{}"/>"#,
                    hex(s.background)
                );
                for (color, d) in paths {
                    write!(svg, r#"<path fill="{}" d="{d}"/>"#, hex(color)).unwrap();
                }
                svg.push_str("</svg>");
                Ok(svg.into_bytes())
            }
            "png" => {
                crate::writer::check_size(self.w, self.h, s)?;
                let mut pixels = s.background.repeat(pw * ph);
                for (y, row) in self.cells.chunks_exact(self.w).enumerate() {
                    let start = ((y + pad) * pw + pad) * scale * 3;
                    for (x, c) in row.iter().enumerate() {
                        let p = start + x * scale * 3;
                        for pixel in pixels[p..p + scale * 3].chunks_exact_mut(3) {
                            pixel.copy_from_slice(c);
                        }
                    }
                    for j in 1..scale {
                        pixels.copy_within(start..start + self.w * scale * 3, start + j * pw * 3);
                    }
                }
                let mut bytes = vec![];
                let mut encoder = png::Encoder::new(&mut bytes, pw as u32, ph as u32);
                encoder.set_color(png::ColorType::Rgb);
                encoder.set_compression(png::Compression::Fast);
                encoder
                    .write_header()
                    .and_then(|mut out| out.write_image_data(&pixels))
                    .map_err(|e| e.to_string())?;
                Ok(bytes)
            }
            "stl" if w <= 512 && h <= 512 && w * h <= 54000 => crate::relief::encode(self, s),
            "stl" => Err(
                "Reduce data or margin to fit the 256 mm print bed and 54,000 cell limit.".into(),
            ),
            _ => Err("Unsupported export type.".into()),
        }
    }
}
