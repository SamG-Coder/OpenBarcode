use anyd::{GrayFrame, Symbol, pipeline};
use serde::Serialize;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct Read {
    pub format: String,
    pub text: String,
}

impl From<Symbol> for Read {
    fn from(sym: Symbol) -> Self {
        let mut text = sym
            .text()
            .unwrap_or_else(|| String::from_utf8_lossy(&sym.payload_bytes()).into_owned());
        if let anyd::SymbolMeta::Ean(meta) = &sym.meta
            && let Some(extra) = &meta.addon
        {
            text.push('+');
            text.push_str(&String::from_utf8_lossy(&extra.digits));
        }
        if sym.symbology == anyd::Symbology::AztecRunes
            && let [byte] = sym.payload_bytes().as_slice()
        {
            text = byte.to_string()
        }
        let format = if sym.symbology == anyd::Symbology::Postnet && text.len() == 8 {
            "CEPNet"
        } else {
            sym.symbology.name()
        };
        Self {
            format: format.into(),
            text,
        }
    }
}

/// Decode an RGBA image or one camera frame. Transparent pixels composite onto white.
pub fn scan_rgba(pixels: &[u8], w: usize, h: usize, live: bool) -> Result<Vec<Read>, String> {
    decode(pixels, w, h, live, None)
}

/// Streaming API. Increment index once per processed frame to distribute the
/// expensive photo detectors across the stream. An isolated grid is always tried.
pub fn scan_camera_frame(
    pixels: &[u8],
    w: usize,
    h: usize,
    index: u32,
) -> Result<Vec<Read>, String> {
    decode(pixels, w, h, true, Some(index % 8))
}

fn decode(
    pixels: &[u8],
    w: usize,
    h: usize,
    live: bool,
    pass: Option<u32>,
) -> Result<Vec<Read>, String> {
    if w < 8 || h < 8 || w > 8192 || h > 8192 || w * h > 16_777_216 || pixels.len() != 4 * w * h {
        return Err("Invalid frame dimensions or RGBA buffer length.".into());
    }
    let luma: Vec<_> = pixels
        .chunks_exact(4)
        .map(|p| {
            let y = (77 * p[0] as u32 + 150 * p[1] as u32 + 29 * p[2] as u32) >> 8;
            (255 - (255 - y) * p[3] as u32 / 255) as u8
        })
        .collect();
    // A tilted RGB QR can look like a valid single QR in luminance.
    // Give all three channels the same perspective search on each QR pass.
    if let Some(layers) = scan_layers(pixels, w, h, matches!(pass, None | Some(0 | 4))) {
        return Ok(layers);
    }
    if w == h
        && let Some(read) = crate::color::rings(&luma, w)
    {
        return Ok(vec![read]);
    }
    if let Some(read) = crate::sample::sample(&luma, w) {
        return Ok(interpret(read));
    }
    if luma.iter().all(|&v| v.abs_diff(luma[0]) < 12) {
        return Ok(vec![]);
    }
    // Retry exact quarter turns without interpolation. Avoid transposing
    // large photos. On camera, distribute retries across consecutive frames.
    if w * h <= 4_194_304
        && let Some(read) = rotated_grid(&luma, w, h, pass)
    {
        return Ok(interpret(read));
    }
    let frame = GrayFrame::new(&luma, w, h).map_err(|e| e.to_string())?;
    if let Some(pass) = pass {
        // Long parallel bars produce many false QR finder candidates. Try
        // linear and stacked readers early and keep the second QR pass for
        // mixed scenes. No detectors are permanently excluded by this hint.
        if pass == 0 {
            let coherence = edge_coherence(&luma, w, h);
            if coherence > 0.5 {
                return Ok(stream_detectors(&frame, 1));
            }
            if coherence > 0.1 {
                return Ok(stream_detectors(&frame, 6));
            }
        }
        return Ok(stream_detectors(&frame, pass));
    }
    if let Ok(sym) = anyd::codes::qr::scan(&frame) {
        return Ok(vec![sym.into()]);
    }
    let found = if live {
        pipeline::scan_all(&frame)
    } else {
        pipeline::scan_image(&frame)
    };
    Ok(found
        .into_iter()
        .flat_map(|v| interpret(v.into()))
        .collect())
}

/// Coherence of the image structure tensor, sampled on a sparse grid.
/// Squaring the gradients treats opposite edges of a bar as one direction.
fn edge_coherence(luma: &[u8], width: usize, height: usize) -> f64 {
    let (mut xx, mut xy, mut yy) = (0f64, 0f64, 0f64);
    let mut count = 0;
    for y in (1..height - 1).step_by(3) {
        for x in (1..width - 1).step_by(3) {
            let i = y * width + x;
            let dx = f64::from(luma[i + 1]) - f64::from(luma[i - 1]);
            let dy = f64::from(luma[i + width]) - f64::from(luma[i - width]);
            if dx * dx + dy * dy < 48. * 48. {
                continue;
            }
            xx += dx * dx;
            xy += dx * dy;
            yy += dy * dy;
            count += 1;
        }
    }
    if count <= 100 {
        return 0.;
    }
    ((xx - yy).powi(2) + 4. * xy * xy) / (xx + yy).powi(2)
}

fn rotated_grid(luma: &[u8], w: usize, h: usize, pass: Option<u32>) -> Option<Read> {
    let mut rotated = Vec::with_capacity(luma.len());
    if pass.is_none() || pass == Some(3) {
        rotated.extend(luma.iter().rev().copied());
        if let Some(v) = crate::sample::sample(&rotated, w) {
            return Some(v);
        }
        rotated.clear();
    }
    if pass.is_none() || matches!(pass, Some(1 | 5)) {
        for x in 0..w {
            for y in (0..h).rev() {
                rotated.push(luma[y * w + x])
            }
        }
        if pass != Some(5)
            && let Some(v) = crate::sample::sample(&rotated, h)
        {
            return Some(v);
        }
        if pass != Some(1) {
            rotated.reverse();
            return crate::sample::sample(&rotated, h);
        }
    }
    None
}

fn stream_detectors(f: &GrayFrame<'_>, pass: u32) -> Vec<Read> {
    use anyd::codes::*;
    let sym = match pass {
        0 | 4 => qr::scan(f).ok(),
        1 | 5 => {
            return pipeline::scan_1d(f)
                .into_iter()
                .flat_map(|s| interpret(s.into()))
                .collect();
        }
        2 => datamatrix::scan(f).ok(),
        3 => aztec::scan(f).ok().or_else(|| maxicode::scan(f).ok()),
        6 => pdf417::scan(f)
            .or_else(|| pdf417::scan_micro(f).ok())
            .or_else(|| microqr::scan(f).ok())
            .or_else(|| rmqr::scan(f).ok()),
        _ => appclip::scan(f).ok(),
    };
    sym.into_iter().flat_map(|v| interpret(v.into())).collect()
}

// Some applications reuse a carrier with no extra identifying marks.
// Preserve the raw carrier and present a possible interpretation alongside it.
fn interpret(read: Read) -> Vec<Read> {
    let mut alternatives = vec![];
    let raw = read.text.as_bytes();
    match read.format.as_str() {
        "Telepen" if raw.iter().all(|v| (27..=126).contains(v)) => {
            let text = raw
                .iter()
                .map(|v| format!("{:02}", v - 27))
                .collect::<String>();
            alternatives.push(Read {
                format: "Telepen Numeric (possible)".into(),
                text,
            });
        }
        "Code 39" => {
            if let Ok(bytes) = anyd::codes::code39::collapse_full_ascii(raw)
                && bytes != raw
                && let Ok(text) = String::from_utf8(bytes)
            {
                alternatives.push(Read {
                    format: "Code 39 Extended (possible)".into(),
                    text,
                });
            }
            if raw.len() == 6
                && let Some(v) = raw.iter().try_fold(0u32, |n, ch| {
                    b"0123456789BCDFGHJKLMNPQRSTUVWXYZ"
                        .iter()
                        .position(|b| b == ch)
                        .map(|i| n * 32 + i as u32)
                })
                && v < 1_000_000_000
            {
                let digits = format!("{v:09}");
                let sum = digits[..8]
                    .bytes()
                    .enumerate()
                    .map(|(i, b)| {
                        let v = (b - 48) * (1 + i % 2) as u8;
                        v / 10 + v % 10
                    })
                    .sum::<u8>();
                if sum % 10 == digits.as_bytes()[8] - 48 {
                    alternatives.push(Read {
                        format: "Code 32 (possible)".into(),
                        text: digits,
                    });
                }
            }
        }
        _ => {}
    }
    alternatives.insert(0, read);
    alternatives
}

fn scan_layers(pixels: &[u8], w: usize, h: usize, perspective: bool) -> Option<Vec<Read>> {
    // Require multiple distinct hues. This avoids three QR searches on
    // monochrome and uniformly tinted frames.
    let mut hues = 0u8;
    for p in pixels.chunks_exact(4).step_by(13) {
        let bin = ((p[0] > 128) as u8) * 4 + ((p[1] > 128) as u8) * 2 + (p[2] > 128) as u8;
        if (1..7).contains(&bin) && p[..3].iter().max()? - p[..3].iter().min()? > 100 {
            hues |= 1 << bin;
        }
    }
    if hues.count_ones() < 2 {
        return None;
    }
    if let Some(v) = crate::color::ultra(pixels, w, h) {
        return Some(vec![v]);
    }
    let mut layers = vec![];
    for (i, name) in ["Red", "Green", "Blue"].iter().enumerate() {
        let channel: Vec<_> = pixels.chunks_exact(4).map(|p| p[i]).collect();
        let frame = GrayFrame::new(&channel, w, h).ok()?;
        let mut read = crate::sample::sample(&channel, w)
            .filter(|v| v.format == "QR Code")
            .or_else(|| {
                if perspective {
                    anyd::codes::qr::scan(&frame).ok().map(Read::from)
                } else {
                    None
                }
            })?;
        read.format = format!("Layered RGB QR · {name}");
        layers.push(read);
    }
    Some(layers)
}
