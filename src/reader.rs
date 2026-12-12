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
    if let Some(layers) = scan_layers(pixels, w, h) {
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
    let frame = GrayFrame::new(&luma, w, h).map_err(|e| e.to_string())?;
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

fn scan_layers(pixels: &[u8], w: usize, h: usize) -> Option<Vec<Read>> {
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
            .or_else(|| anyd::codes::qr::scan(&frame).ok().map(Read::from))?;
        read.format = format!("Layered RGB QR · {name}");
        layers.push(read);
    }
    Some(layers)
}
