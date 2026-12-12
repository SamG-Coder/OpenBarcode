//! Four-of-six Korean postal digits and US facing identification marks.
//! Digit positions and FIM patterns cross-checked against Zint postal.c.
use crate::{Read, Settings, grid::Grid};

const KOREA: [u8; 10] = [
    0b111001, 0b001111, 0b010111, 0b100111, 0b011011, 0b101011, 0b110011, 0b011101, 0b101101,
    0b110101,
];
const FIM: [u16; 5] = [
    0b110010011,
    0b101101101,
    0b110101011,
    0b111010111,
    0b101000101,
];
fn checksum(digits: &[u8]) -> u8 {
    (10 - digits.iter().sum::<u8>() % 10) % 10
}

pub fn write(id: &str, text: &str, s: &Settings) -> Result<Grid, String> {
    if id == "fim" {
        let [ch] = text.as_bytes() else {
            return Err("Use A, B, C, D or E.".into());
        };
        let pattern = FIM
            .get(ch.to_ascii_uppercase().wrapping_sub(b'A') as usize)
            .ok_or("Use A, B, C, D or E.")?;
        let row: Vec<_> = (0..17)
            .map(|x| x % 2 == 0 && pattern & (1 << (x / 2)) != 0)
            .collect();
        return Ok(Grid::bars(&row, s, 48));
    }
    if text.len() != 6 || !text.bytes().all(|b| b.is_ascii_digit()) {
        return Err("Enter six postal digits.".into());
    }
    let mut digits: Vec<_> = text.bytes().rev().map(|b| b - 48).collect();
    digits.push(checksum(&digits));
    let row: Vec<_> = digits
        .iter()
        .flat_map(|&d| (0..24).map(move |x| x % 4 == 0 && KOREA[d as usize] & (32 >> (x / 4)) != 0))
        .collect();
    Ok(Grid::bars(&row, s, s.height as usize))
}

pub fn read(row: &[bool]) -> Option<Read> {
    if row.len() == 17 && row.iter().skip(1).step_by(2).all(|&v| !v) {
        let v = row
            .iter()
            .step_by(2)
            .fold(0u16, |bits, &b| bits * 2 + b as u16);
        let i = FIM.iter().position(|&p| v == p)?;
        return Some(Read {
            format: "FIM".into(),
            text: ((b'A' + i as u8) as char).to_string(),
        });
    }
    if !matches!(row.len(), 157 | 161 | 165)
        || row.iter().enumerate().any(|(i, &b)| b && i % 4 != 0)
    {
        return None;
    }
    let bits = std::iter::repeat_n(false, 165 - row.len())
        .chain(row.iter().copied())
        .step_by(4)
        .collect::<Vec<_>>();
    let mut digits: Vec<u8> = bits
        .chunks_exact(6)
        .map(|chunk| {
            let pattern = chunk.iter().fold(0u8, |bits, &b| bits * 2 + b as u8);
            KOREA.iter().position(|&p| p == pattern).map(|v| v as u8)
        })
        .collect::<Option<_>>()?;
    if digits.pop()? != checksum(&digits) {
        return None;
    }
    Some(Read {
        format: "Korean Postal".into(),
        text: digits
            .into_iter()
            .rev()
            .map(|v| (b'0' + v) as char)
            .collect(),
    })
}
