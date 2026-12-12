//! Isolated GS1 Composite symbols. Read the secondary first so the
//! primary alone can never count as a successful composite decode.
use crate::{
    Read,
    sample::{decode_row, matrix},
};
use anyd::{
    codes::{databar::DataBarDecoder, pdf417::CODEWORD_PATTERNS},
    output::{BitMatrix, Encoding, LinearPattern},
    traits::Decode,
};
use std::collections::HashMap;
use std::sync::LazyLock;

static WORDS: LazyLock<HashMap<u32, (usize, u32)>> = LazyLock::new(|| {
    let mut codes = HashMap::with_capacity(2787);
    for (cluster, table) in CODEWORD_PATTERNS.iter().enumerate() {
        for (cw, &bits) in table.iter().enumerate() {
            codes.insert(bits, (cluster, cw as u32));
        }
    }
    codes
});

fn bounds(m: &BitMatrix, y: usize) -> Option<(usize, usize)> {
    let left = (0..m.width()).find(|&x| m.get(x, y))?;
    let end = (0..m.width()).rfind(|&x| m.get(x, y))? + 1;
    Some((left, end - left))
}

fn equal(m: &BitMatrix, a: usize, b: usize) -> bool {
    (0..m.width()).all(|x| m.get(x, a) == m.get(x, b))
}

pub fn scan(m: &BitMatrix) -> Option<Read> {
    if m.width() < 50 || m.height() < 12 || !equal(m, 0, 1) {
        return None;
    }
    let (left, width) = bounds(m, 0)?;
    let row_height = if equal(m, 0, 2) { 3 } else { 2 };
    let offsets: Vec<usize> = match (row_height, width) {
        (2, 55) => vec![10, 27],
        (2, 72) => vec![0, 27, 44],
        (2, 82) => vec![10, 37, 54],
        (2, 99) => vec![10, 27, 54, 71],
        (3, w) if w >= 86 && (w - 69) % 17 == 0 => {
            (0..(w - 69) / 17).map(|i| 34 + i * 17).collect()
        }
        _ => return None,
    };
    let mut words = vec![];
    let mut y = 0;
    let mut expected = None;
    'rows: while y + row_height < m.height()
        && equal(m, y, y + row_height - 1)
        && bounds(m, y) == Some((left, width))
    {
        let mut row = vec![];
        for &dx in &offsets {
            let bits = (0..17).fold(0u32, |acc, i| {
                (acc << 1) | u32::from(m.get(left + dx + i, y))
            });
            let Some(&(cluster, cw)) = WORDS.get(&bits) else {
                break 'rows;
            };
            if let Some(k) = expected
                && k != cluster
            {
                break 'rows;
            }
            expected = Some(cluster);
            row.push(cw);
        }
        words.extend(row);
        expected = expected.map(|i| (i + 1) % 3);
        y += row_height;
    }
    if words.len() < 6 || words.len() > 928 || y + 4 >= m.height() {
        return None;
    }
    // The number of consecutive zero syndromes is the ECC length.
    let mut root = 1;
    let k = (1..words.len())
        .take_while(|_| {
            root = root * 3 % 929;
            words.iter().fold(0u32, |acc, v| (acc * root + v) % 929) == 0
        })
        .count();
    if k < 2 {
        return None;
    }
    let stream = words.get(..words.len() - k)?;
    let (kind, bits) = if row_height == 3 {
        ("CC-C", unpack_bytes(stream.get(1..)?)?)
    } else if stream.starts_with(&[920]) {
        ("CC-B", unpack_bytes(stream)?)
    } else {
        ("CC-A", unpack_base928(stream)?)
    };
    let secondary = general_field(&bits)?;
    let primary = primary(m, y)?;
    Some(Read {
        format: format!("{} + {kind}", primary.format),
        text: format!("{}|{secondary}", primary.text),
    })
}

fn primary(m: &BitMatrix, split: usize) -> Option<Read> {
    let last = m.height() - 1;
    let (x, n) = bounds(m, last)?;
    let bits: Vec<_> = (x..x + n).map(|i| m.get(i, last)).collect();
    let depth = m.height() - split;
    if matches!(depth, 14 | 70) || depth >= 72 && m.width() >= 100 {
        let mut ys = vec![split + 1];
        for y in split + 2..m.height() {
            if !equal(m, y, y - 1) {
                ys.push(y)
            }
        }
        if ys.len() >= 3 {
            for shift in 0..=2 {
                let w = if matches!(depth, 14 | 70) {
                    50
                } else {
                    m.width() + shift
                };
                let enc = matrix(w, ys.len(), |x, y| x >= shift && m.get(x - shift, ys[y]));
                if let Ok(v) = DataBarDecoder::new().decode(&enc) {
                    return Some(v.into());
                }
            }
        }
    }
    if let Some(v) = decode_row(bits.clone()) {
        return Some(v);
    }
    // BWIPP drops the leading white guard and, for Limited, the final
    // five-module space. Restore both before structural decoding.
    for tail in [0, 1, 5] {
        let mut row = vec![false];
        row.extend(&bits);
        row.extend(std::iter::repeat_n(false, tail));
        let enc = Encoding::Linear(LinearPattern {
            modules: row,
            quiet_zone: 0,
        });
        if let Ok(v) = DataBarDecoder::new().decode(&enc) {
            return Some(v.into());
        }
    }
    None
}

fn unpack_base928(words: &[u32]) -> Option<Vec<u8>> {
    let n = [59usize, 78, 88, 98, 108, 118, 138, 167, 197]
        .into_iter()
        .find(|&bits| {
            let cells = bits / 69 * 7
                + if bits % 69 == 0 {
                    0
                } else {
                    bits % 69 / 10 + 1
                };
            cells == words.len()
        })?;
    let mut out = Vec::with_capacity(n);
    for group in words.chunks(7) {
        let value = group.iter().fold(0u128, |acc, &c| acc * 928 + c as u128);
        let length = (n - out.len()).min(69);
        if value >= 1 << length {
            return None;
        }
        out.extend((0..length).rev().map(|i| ((value >> i) & 1) as u8));
    }
    Some(out)
}

fn unpack_bytes(words: &[u32]) -> Option<Vec<u8>> {
    let [920, latch, data @ ..] = words else {
        return None;
    };
    if !matches!(latch, 901 | 924) {
        return None;
    }
    let data = &data[..data.iter().position(|&c| c == 900).unwrap_or(data.len())];
    let groups = if *latch == 924 {
        data.len() / 5
    } else {
        data.len().checked_sub(1)? / 5
    };
    let mut bytes = vec![];
    for chunk in data[..groups * 5].chunks_exact(5) {
        let value = chunk.iter().fold(0u64, |acc, &v| acc * 900 + v as u64);
        bytes.extend_from_slice(&value.to_be_bytes()[2..]);
    }
    for &byte in &data[groups * 5..] {
        bytes.push(u8::try_from(byte).ok()?)
    }
    Some(
        bytes
            .into_iter()
            .flat_map(|b| (0..8).rev().map(move |i| (b >> i) & 1))
            .collect(),
    )
}

fn take(bits: &mut &[u8], n: usize) -> Option<u8> {
    let (head, tail) = bits.split_at_checked(n)?;
    *bits = tail;
    Some(head.iter().fold(0, |acc, &b| (acc << 1) | b))
}

fn general_field(mut bits: &[u8]) -> Option<String> {
    let mut out = String::new();
    if take(&mut bits, 1)? == 1 {
        if take(&mut bits, 3)? != 3 {
            return None;
        }
        out.push_str("10");
    }
    let mut mode = 0;
    while bits.len() >= 3 {
        if mode == 0 {
            if bits.starts_with(&[0, 0, 0, 0]) {
                bits = &bits[4..];
                mode = 1;
                continue;
            }
            if bits.len() < 7 {
                break;
            }
            let pair = take(&mut bits, 7)?.checked_sub(8)?;
            for n in [pair / 11, pair % 11] {
                out.push(if n == 10 { '\x1d' } else { (b'0' + n) as char })
            }
        } else {
            if bits.starts_with(&[0, 0, 0]) {
                mode = 0;
                bits = &bits[3..];
                continue;
            }
            if bits.len() < 5 {
                break;
            }
            let v = take(&mut bits, 5)?;
            let byte = match v {
                4 => {
                    mode = 3 - mode;
                    continue;
                }
                5..=14 => v + 43,
                15 => {
                    mode = 0;
                    29
                }
                16.. if mode == 1 => {
                    let c = (v << 1) | take(&mut bits, 1)?;
                    match c {
                        32..=57 => c + 33,
                        58 => 42,
                        59..=62 => c - 15,
                        _ => return None,
                    }
                }
                16.. => {
                    let c = (v << 2) | take(&mut bits, 2)?;
                    match c {
                        64..=89 => c + 1,
                        90..=115 => c + 7,
                        _ => *b"!\"%&'()*+,-./:;<=>?_ "
                            .get((((c << 1) | take(&mut bits, 1)?) - 232) as usize)?,
                    }
                }
                _ => return None,
            };
            out.push(byte as char);
        }
    }
    let value = out.trim_end_matches('\x1d');
    (!value.is_empty()).then(|| value.into())
}
