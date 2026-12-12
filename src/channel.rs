//! Rank/unrank Channel Code bar-space sequences using subtree counts.
//! Memoization keeps even eight-channel codes independent of their value.
use crate::{Read, Settings, grid::Grid};
use std::collections::HashMap;

#[derive(Clone, Copy, PartialEq, Eq, Hash)]
struct State {
    n: u8,
    spaces: u8,
    bars: u8,
    last_space: u8,
    last_bar: u8,
    penultimate: u8,
}
impl State {
    fn new(n: u8) -> Self {
        Self {
            n,
            spaces: n,
            bars: n,
            last_space: 1,
            last_bar: 1,
            penultimate: 1,
        }
    }
    fn branches(self) -> impl Iterator<Item = (u8, u8, Self)> {
        let lo = if self.n == 1 { self.spaces } else { 1 };
        (lo..=self.spaces).flat_map(move |a| {
            let min = if self.last_space + self.last_bar + self.penultimate + a == 4 {
                2
            } else {
                1
            };
            let low = if self.n == 1 { self.bars.max(min) } else { min };
            (low..=self.bars).map(move |b| {
                (
                    a,
                    b,
                    Self {
                        n: self.n - 1,
                        spaces: self.spaces + 1 - a,
                        bars: self.bars + 1 - b,
                        last_space: a,
                        last_bar: b,
                        penultimate: self.last_bar,
                    },
                )
            })
        })
    }
    fn count(self, cache: &mut HashMap<Self, u32>) -> u32 {
        if self.n == 0 {
            return 1;
        }
        if let Some(n) = cache.get(&self) {
            return *n;
        }
        let n = self.branches().map(|(_, _, s)| s.count(cache)).sum();
        cache.insert(self, n);
        n
    }
}
pub fn encode(text: &str, s: &Settings) -> Result<Grid, String> {
    if !(2..=7).contains(&text.len()) || !text.bytes().all(|b| b.is_ascii_digit()) {
        return Err("Channel Code requires 2 to 7 digits.".into());
    }
    let mut value = text.parse::<u32>().unwrap();
    let mut state = State::new(text.len() as u8 + 1);
    let mut cache = HashMap::new();
    let mut row = vec![];
    row.extend((0..9).map(|i| i % 2 == 0));
    while state.n > 0 {
        let (a, b, next) = state
            .branches()
            .find(|&(_, _, child)| {
                let count = child.count(&mut cache);
                if value < count {
                    return true;
                }
                value -= count;
                false
            })
            .ok_or("Value exceeds this channel count. Add a leading zero.")?;
        row.extend(std::iter::repeat_n(false, a as usize));
        row.extend(std::iter::repeat_n(true, b as usize));
        state = next;
    }
    Ok(Grid::bars(&row, s, s.height as usize))
}
pub fn read(runs: &[u8]) -> Option<Read> {
    if !(15..=25).contains(&runs.len()) || runs.len().is_multiple_of(2) || runs[..9] != [1; 9] {
        return None;
    }
    let n = (runs.len() - 9) / 2;
    let mut state = State::new(n as u8);
    let mut cache = HashMap::new();
    let mut rank = 0;
    for pair in runs[9..].chunks_exact(2) {
        let (_, _, next) = state.branches().find(|&(a, b, child)| {
            if [a, b] == pair {
                return true;
            }
            rank += child.count(&mut cache);
            false
        })?;
        state = next;
    }
    Some(Read {
        format: "Channel Code".into(),
        text: format!("{rank:0width$}", width = n - 1),
    })
}
