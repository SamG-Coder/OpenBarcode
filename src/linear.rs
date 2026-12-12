//! Decode less common run-length alphabets. Build the reverse lookup from
//! the writer's character patterns, then verify the full symbol including
//! guards and check characters. Never look up user payloads.
use crate::Read;
use bwipp::{Encoded, Options, Symbology as S};
use std::sync::LazyLock;

struct Alphabet {
    sym: S,
    prefix: usize,
    suffix: usize,
    size: usize,
    options: Options,
    glyphs: Vec<(char, Vec<u8>)>,
}
impl Alphabet {
    fn build(
        sym: S,
        alphabet: &str,
        prefix: usize,
        suffix: usize,
        size: usize,
        options: Options,
    ) -> Self {
        let glyphs = alphabet
            .chars()
            .filter_map(|ch| {
                let Encoded::Linear(pat) = sym.encode(&ch.to_string(), &options).ok()? else {
                    return None;
                };
                Some((ch, pat.bars.get(prefix..prefix + size)?.to_vec()))
            })
            .collect();
        Self {
            sym,
            prefix,
            suffix,
            size,
            options,
            glyphs,
        }
    }
    fn read(&self, runs: &[u8]) -> Option<Read> {
        let end = runs.len().checked_sub(self.suffix)?;
        let body = runs.get(self.prefix..end)?;
        if body.is_empty() || body.len() % self.size != 0 {
            return None;
        }
        let text: String = body
            .chunks_exact(self.size)
            .map(|chunk| {
                self.glyphs
                    .iter()
                    .find(|(_, pattern)| pattern == chunk)
                    .map(|(ch, _)| *ch)
            })
            .collect::<Option<_>>()?;
        let Encoded::Linear(check) = self.sym.encode(&text, &self.options).ok()? else {
            return None;
        };
        (check.bars == runs).then(|| Read {
            format: self.sym.display_name().into(),
            text,
        })
    }
}

static ALPHABETS: LazyLock<Vec<Alphabet>> = LazyLock::new(|| {
    const DIGITS: &str = "0123456789";
    vec![
        Alphabet::build(S::Matrix2of5, DIGITS, 6, 5, 6, Options::default()),
        Alphabet::build(S::DataLogic2of5, DIGITS, 4, 3, 6, Options::default()),
        Alphabet::build(S::Coop2of5, DIGITS, 4, 3, 6, Options::default()),
        Alphabet::build(S::Plessey, "0123456789ABCDEF", 8, 25, 8, Options::default()),
        Alphabet::build(
            S::Bc412,
            "0123456789ABCDEFGHIJKLMNPQRSTUVWXYZ",
            2,
            11,
            8,
            Options::default()
                .with("includestartstop", "true")
                .with("includecheck", "true"),
        ),
        Alphabet::build(
            S::Posicode,
            "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%",
            8,
            23,
            6,
            Options::default(),
        ),
    ]
});

pub fn read(bits: &[bool]) -> Option<Read> {
    let mut runs = vec![];
    let mut end = 0;
    while end < bits.len() {
        let start = end;
        while end < bits.len() && bits[end] == bits[start] {
            end += 1
        }
        runs.push(u8::try_from(end - start).ok()?);
    }
    ALPHABETS
        .iter()
        .find_map(|a| a.read(&runs))
        .or_else(|| crate::channel::read(&runs))
}

pub fn marks(row: &[u8], threshold: u8, pitch: usize) -> Option<Read> {
    if !row.len().is_multiple_of(pitch) {
        return None;
    }
    let cells: Vec<_> = row
        .chunks_exact(pitch)
        .map(|c| c[pitch / 2] < threshold)
        .collect();
    let mut matches = vec![];
    for pad in 0..=32 {
        if cells.len() <= pad * 2 + 18 || !(cells.len() - pad * 2).is_multiple_of(9) {
            continue;
        }
        if cells[..pad].contains(&true) || cells[cells.len() - pad..].contains(&true) {
            continue;
        }
        let mut digits = String::new();
        for chunk in cells[pad..cells.len() - pad].chunks_exact(9) {
            if chunk.iter().filter(|&&b| b).count() > 1 {
                digits.clear();
                break;
            }
            let digit = chunk.iter().position(|b| *b).map_or(0, |i| i + 1);
            digits.push(char::from(b'0' + digit as u8));
        }
        if !digits.is_empty() {
            matches.push(digits)
        }
    }
    // An all-white digit at either end cannot be distinguished from
    // nine extra modules of padding. Prefer the shortest plausible value.
    let ambiguous = matches.len() > 1;
    matches.pop().map(|text| Read {
        format: if ambiguous {
            "Flattermarken (possible)"
        } else {
            "Flattermarken"
        }
        .into(),
        text,
    })
}
