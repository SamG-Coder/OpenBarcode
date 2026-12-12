//! Fast paths for an isolated symbol with a regular module pitch.
//! Perspective, rotation and clutter fall through to the image detectors.
use crate::Read;
use anyd::{
    codes::*,
    output::{BitMatrix, Encoding, LinearPattern},
    traits::Decode,
};

pub(crate) fn sample(pixels: &[u8], stride: usize) -> Option<Read> {
    let (mut lo, mut hi) = (255u8, 0u8);
    for &p in pixels {
        lo = lo.min(p);
        hi = hi.max(p)
    }
    if hi - lo < 32 {
        return None;
    }
    let threshold = lo + (hi - lo) / 2;
    let (mut left, mut right, mut top, mut bottom) = (stride, 0, pixels.len() / stride, 0);
    for (y, row) in pixels.chunks_exact(stride).enumerate() {
        if let Some(start) = row.iter().position(|&p| p < threshold) {
            left = left.min(start);
            right = right.max(row.iter().rposition(|&p| p < threshold)?);
            top = top.min(y);
            bottom = y;
        }
    }
    let dark = |x: usize, y: usize| pixels[(top + y) * stride + x + left] < threshold;
    let (width, height) = (right + 1 - left, bottom + 1 - top);
    if width < 4 || height < 2 {
        return None;
    }
    if let Some(sym) = maxi(pixels, stride, threshold) {
        return Some(sym);
    }
    let mut pitch = width;
    // Round dots do not reach the cell edges. Estimate spacing between
    // dots on the parity lattice independently of their painted radius.
    if !dark(0, 0) || !dark(width - 1, 0) || !dark(0, height - 1) {
        for p in 2..=32 {
            if !stride.is_multiple_of(p) || !(pixels.len() / stride).is_multiple_of(p) {
                continue;
            }
            let pad = left.min(top) / p;
            let cols = (stride / p).saturating_sub(pad * 2);
            let rows = (pixels.len() / stride / p).saturating_sub(pad * 2);
            if (cols + rows) % 2 != 1 || !(5..=200).contains(&cols) || !(5..=200).contains(&rows) {
                continue;
            }
            let dot = |x: usize, y: usize| {
                pixels[((pad + y) * p + p / 2) * stride + (pad + x) * p + p / 2] < threshold
            };
            if (0..rows).any(|y| (0..cols).any(|x| (x + y) % 2 == 1 && dot(x, y))) {
                continue;
            }
            let grid = matrix(cols, rows, dot);
            if let Ok(v) = dotcode::DotCodeDecoder::new().decode(&grid) {
                return Some(v.into());
            }
        }
    }
    let mut linear = true;
    for y in [
        height / 2,
        height / 8,
        height * 7 / 8,
        height / 3,
        height * 2 / 3,
    ] {
        let mut last = 0;
        let mut prev = dark(0, y);
        for x in 1..width {
            let bit = dark(x, y);
            if bit != prev {
                pitch = pitch.min(x - last);
                last = x;
                prev = bit;
            }
            if bit != dark(x, height / 2) {
                linear = false
            }
        }
        pitch = pitch.min(width - last);
    }
    if pitch == 0 || !width.is_multiple_of(pitch) {
        return None;
    }
    let w = width / pitch;
    let at = |x: usize, y: usize| dark(x * pitch + pitch / 2, y);
    if matches!(w, 23 | 31) && height == pitch * 8 {
        let tracks = matrix(w, 2, |x, y| at(x, (2 + 4 * y) * pitch));
        if let Ok(v) = dxfilm::DxFilmDecoder::new().decode(&tracks) {
            return Some(v.into());
        }
    }
    if linear {
        let bits: Vec<_> = (0..w).map(|x| at(x, height / 2)).collect();
        if let Some(v) = decode_row(bits) {
            return Some(v);
        }
        if let Some(v) =
            crate::linear::marks(&pixels[top * stride..(top + 1) * stride], threshold, pitch)
        {
            return Some(v);
        }
    }
    if w <= 257 && w % 2 == 1 && (0..w).all(|x| at(x, height / 2) == x.is_multiple_of(2)) {
        let bars = matrix(w, 3, |x, y| {
            at(x, [height / 8, height / 2, height * 7 / 8][y])
        });
        if (0..w).step_by(2).all(|x| at(x, height * 7 / 8)) {
            let two = matrix(w, 3, |x, y| {
                y < 2 && at(x, if y == 0 { height / 8 } else { height / 2 })
            });
            if let Ok(sym) = postal::PostalDecoder::new().decode(&two) {
                return Some(sym.into());
            }
        }
        if let Ok(sym) = postal::PostalDecoder::new().decode(&bars) {
            return Some(sym.into());
        }
        if let Encoding::Matrix(m) = bars {
            let states: String = (0..w)
                .step_by(2)
                .map(|x| match (m.get(x, 0), m.get(x, 2)) {
                    (true, true) => 'F',
                    (false, true) => 'D',
                    (true, false) => 'A',
                    _ => 'T',
                })
                .collect();
            if states.len() <= 16 && states.len() >= 2 && !states.contains('T') {
                let value = states.chars().fold(0u32, |v, c| {
                    v * 3
                        + match c {
                            'D' => 1,
                            'A' => 2,
                            _ => 3,
                        }
                });
                return Some(Read {
                    format: "Pharmacode Two-Track".into(),
                    text: value.to_string(),
                });
            }
            if states.contains('T') && states.len() >= 4 && height == pitch * 8 {
                return Some(Read {
                    format: "DAFT".into(),
                    text: states,
                });
            }
        }
    }
    if w > 640 || !height.is_multiple_of(pitch) {
        return None;
    }
    let h = height / pitch;
    if !(3..=600).contains(&h) || w < 8 {
        return None;
    }
    let cell = |x, y| at(x, y * pitch + pitch / 2);
    if w == 81 && h % 9 == 1 && h >= 19 {
        let m = matrix(70, h / 9, |x, y| cell(10 + x, 4 + y * 9));
        if let Some(v) = try_set(
            &m,
            &[
                &code16k::Code16kDecoder::new(),
                &code49::Code49Decoder::new(),
            ],
        ) {
            return Some(v);
        }
    }
    if (h + 1).is_multiple_of(11) && w >= 57 {
        let m = matrix(w, (h + 1) / 11, |x, y| cell(x, 5 + 11 * y));
        if let Ok(v) = codablockf::CodablockFDecoder::new().decode(&m) {
            return Some(v.into());
        }
    }
    if (w == 50 && (h == 13 || h == 69)) || (h >= 71 && (h + 3) % 37 == 0) {
        let ys: Vec<_> = (0..h)
            .filter(|&y| y == 0 || (0..w).any(|x| cell(x, y) != cell(x, y - 1)))
            .collect();
        for shift in 0..=1 {
            let sampled = matrix(w + shift, ys.len(), |x, y| {
                x >= shift && cell(x - shift, ys[y])
            });
            if let Ok(sym) = databar::DataBarDecoder::new().decode(&sampled) {
                return Some(sym.into());
            }
        }
    }
    if w >= 52 && (w - 35).is_multiple_of(17) && h.is_multiple_of(3) {
        // Compact PDF417 omits the 34 trailing indicator/stop modules.
        // The decoder validates data and ECC independently of those columns.
        let full = matrix(w + 34, h, |x, y| x < w && cell(x, y));
        if let Ok(v) = pdf417::Pdf417Decoder::new().decode(&full) {
            return Some(v.into());
        }
    }
    let m = matrix(w, h, cell);
    if let Encoding::Matrix(mat) = &m
        && let Some(read) = crate::code_one::decode(mat)
    {
        return Some(read);
    }
    if let Encoding::Matrix(mat) = &m
        && let Some(read) = crate::composite::scan(mat)
    {
        return Some(read);
    }
    if w == h {
        if w >= 21
            && w % 4 == 1
            && w <= 177
            && let Ok(v) = qr::QrDecoder::new().decode(&m)
        {
            return Some(v.into());
        }
        if (11..=17).contains(&w)
            && w % 2 == 1
            && let Ok(v) = microqr::MicroQrDecoder::new().decode(&m)
        {
            return Some(v.into());
        }
        if w % 2 == 1
            && let Some(v) = try_set(
                &m,
                &[&aztec::AztecDecoder::new(), &hanxin::HanXinDecoder::new()],
            )
        {
            return Some(v);
        }
        if w % 2 == 0
            && let Some(v) = try_set(
                &m,
                &[
                    &datamatrix::DataMatrixDecoder::new(),
                    &gridmatrix::GridMatrixDecoder::new(),
                ],
            )
        {
            return Some(v);
        }
    } else {
        if h <= 32
            && let Some(v) = try_set(
                &m,
                &[
                    &datamatrix::DataMatrixDecoder::new(),
                    &rmqr::RmqrDecoder::new(),
                ],
            )
        {
            return Some(v);
        }
        if let Some(v) = try_set(
            &m,
            &[
                &pdf417::MicroPdf417Decoder::new(),
                &pdf417::Pdf417Decoder::new(),
            ],
        ) {
            return Some(v);
        }
    }
    if (w + h) % 2 == 1
        && w <= 200
        && h <= 200
        && let Ok(v) = dotcode::DotCodeDecoder::new().decode(&m)
    {
        return Some(v.into());
    }
    None
}

fn maxi(pixels: &[u8], width: usize, t: u8) -> Option<Read> {
    let height = pixels.len() / width;
    // Odd pitches introduce a half pixel at the right edge of a staggered
    // row. Round the footprint before recovering the integer quiet zone.
    let delta = width.checked_sub(height)?;
    if !(1..=116).contains(&delta) {
        return None;
    }
    let (pitch, pad) = (1..=64).find_map(|pitch: usize| {
        let extra = width.checked_sub((61 * pitch).div_ceil(2))?;
        let rows = (pitch as f32 * (1. + 32. * 0.8660254)).ceil() as usize;
        (extra % 2 == 0 && extra + rows == height).then_some((pitch, extra as f32 / 2.))
    })?;
    let grid = matrix(30, 33, |x, y| {
        let px = (pad + (x as f32 + 0.5 + (y % 2) as f32 * 0.5) * pitch as f32) as usize;
        let py = (pad + (y as f32 * 0.8660254 + 0.5) * pitch as f32) as usize;
        pixels.get(py * width + px).is_some_and(|p| *p < t)
    });
    maxicode::MaxiCodeDecoder::new()
        .decode(&grid)
        .ok()
        .map(Into::into)
}

pub(crate) fn matrix(w: usize, h: usize, cell: impl Fn(usize, usize) -> bool) -> Encoding {
    let mut m = BitMatrix::new(w, h, 0);
    for y in 0..h {
        for x in 0..w {
            m.set(x, y, cell(x, y));
        }
    }
    Encoding::Matrix(m)
}

fn try_set(enc: &Encoding, readers: &[&dyn Decode]) -> Option<Read> {
    readers
        .iter()
        .find_map(|reader| reader.decode(enc).ok().map(Into::into))
}

pub(crate) fn decode_row(bits: Vec<bool>) -> Option<Read> {
    if bits.len() < 6 {
        return None;
    }
    if let Some(v) = crate::postal::read(&bits) {
        return Some(v);
    }
    let row = Encoding::Linear(LinearPattern {
        modules: bits,
        quiet_zone: 10,
    });
    if let Some(v) = try_set(
        &row,
        &[
            &ean::EanDecoder::new(),
            &code128::Code128Decoder::new(),
            &code93::Code93Decoder::new(),
            &code39::Code39Decoder::new(),
            &itf::ItfDecoder::new(),
            &codabar::CodabarDecoder::new(),
            &code11::Code11Decoder::new().with_check_count(2),
            &code11::Code11Decoder::new(),
            &twoof5::TwoOf5Decoder::new(),
            &msi::MsiDecoder::new(),
            &msi::MsiDecoder::plessey(),
            &telepen::TelepenDecoder::with_check(true),
            &telepen::TelepenDecoder::new(),
            &pharmacode::PharmacodeDecoder::new(),
        ],
    ) {
        return Some(v);
    }
    let Encoding::Linear(mut pat) = row else {
        return None;
    };
    if let Some(read) = crate::linear::read(&pat.modules) {
        return Some(read);
    }
    pat.modules.insert(0, false);
    for pad in [0, 1, 5] {
        let mut test = pat.clone();
        test.modules.extend(std::iter::repeat_n(false, pad));
        if let Ok(v) = databar::DataBarDecoder::new().decode(&Encoding::Linear(test)) {
            return Some(v.into());
        }
    }
    None
}
