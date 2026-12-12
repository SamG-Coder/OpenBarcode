//! Code One A–H. Remove the central bands and reference islands,
//! recover interleaved nibble pairs, and verify all parity by re-encoding.
use crate::Read;
use anyd::output::BitMatrix;
use bwipp::{Encoded, Symbology};

pub fn decode(m: &BitMatrix) -> Option<Read> {
    let (w, h) = (m.width(), m.height());
    // Data columns, codewords, height of the centre band, first reference
    // pair, spacing and length. The lower islands mirror the upper ones.
    let (cols, count, band, first, step, length) = match (w, h) {
        (18, 16) => (16, 10, 6, 4, 99, 6),
        (22, 22) => (20, 19, 8, 4, 99, 8),
        (32, 28) => (28, 44, 8, 4, 22, 11),
        (42, 40) => (36, 91, 10, 4, 16, 16),
        (54, 52) => (48, 182, 10, 4, 22, 22),
        (76, 70) => (68, 370, 10, 4, 22, 31),
        (98, 104) => (88, 732, 12, 6, 21, 47),
        (134, 148) => (120, 1480, 12, 6, 20, 69),
        _ => return None,
    };
    let mut data = vec![];
    for y in 0..h {
        if ((h - band) / 2..(h + band) / 2).contains(&y) {
            continue;
        }
        for x in 0..w {
            let (col, island) = if y < h / 2 {
                (x, y < length)
            } else {
                (w - x - 1, h - y < length)
            };
            if island && col >= first && (col - first) % step < 2 {
                continue;
            }
            data.push(m.get(x, y));
        }
    }
    let mut words = vec![];
    for rows in data.chunks_exact(cols * 2) {
        for x in (0..cols).step_by(4) {
            let mut v = 0u8;
            for i in [x, x + cols] {
                for &bit in &rows[i..i + 4] {
                    v = v * 2 + u8::from(bit)
                }
            }
            words.push(v)
        }
    }
    let text = unpack(words.get(..count)?)?;
    let Encoded::Matrix(check) = Symbology::CodeOne.encode(&text, &Default::default()).ok()? else {
        return None;
    };
    if check.width() != w
        || check.height() != h
        || (0..h).any(|y| (0..w).any(|x| check.get(x, y) != m.get(x, y)))
    {
        return None;
    }
    Some(Read {
        format: "Code One".into(),
        text,
    })
}
fn decimal(bytes: &[u8], out: &mut Vec<u8>) -> Option<usize> {
    let mut pos = 4;
    let read = |pos: usize, n: usize| -> Option<usize> {
        if pos + n > bytes.len() * 8 {
            return None;
        }
        Some((pos..pos + n).fold(0, |v, b| {
            v * 2 + ((bytes[b / 8] >> (7 - b % 8)) & 1) as usize
        }))
    };
    while let Some(v) = read(pos, 10) {
        if v >= 1008 {
            break;
        }
        if !(1..=1000).contains(&v) {
            return None;
        }
        out.extend(format!("{:03}", v - 1).bytes());
        pos += 10;
    }
    if read(pos, 6) == Some(63) {
        pos += 6
    }
    if pos % 8 != 0
        && pos % 8 <= 4
        && let Some(n @ 1..=10) = read(pos, 4)
    {
        out.push(47 + n as u8)
    }
    Some(pos.div_ceil(8))
}
fn unpack(data: &[u8]) -> Option<String> {
    let mut out = Vec::new();
    let mut i = 0;
    while i < data.len() {
        let word = data[i];
        i += 1;
        match word {
            1..=128 => out.push(word - 1),
            129 => break,
            130..=229 => out.extend(format!("{:02}", word - 130).bytes()),
            230 | 238 | 239 => {
                while i + 1 < data.len() && data[i] != 255 {
                    let n = u16::from_be_bytes([data[i], data[i + 1]]).checked_sub(1)?;
                    i += 2;
                    for v in [n / 1600, n / 40 % 40, n % 40] {
                        out.push(match v {
                            0..=2 if word == 238 => [13, 42, 62][v as usize],
                            3 => 32,
                            4..=13 => 44 + v as u8,
                            14..=39 => {
                                if word == 239 {
                                    83 + v as u8
                                } else {
                                    51 + v as u8
                                }
                            }
                            _ => return None,
                        });
                    }
                }
                if data.get(i) == Some(&255) {
                    i += 1
                }
            }
            231 => {
                let mut n = *data.get(i)? as usize;
                i += 1;
                if n >= 250 {
                    n = (n - 249) * 250 + *data.get(i)? as usize;
                    i += 1
                }
                out.extend(data.get(i..i + n)?);
                i += n;
            }
            240..=255 => i = i - 1 + decimal(&data[i - 1..], &mut out)?,
            _ => return None,
        }
    }
    String::from_utf8(out).ok()
}
