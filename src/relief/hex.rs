//! Staggered 30 × 33 MaxiCode lattice. Split the deck at every half-column
//! so adjacent offset rows share both vertices of each boundary edge.
use super::{Mesh, V};
use crate::Read;
use anyd::{codes::maxicode::MaxiCodeDecoder, traits::Decode};

const STEP: f32 = 0.8660254;

pub(super) fn encode(pad: usize, ink: impl Fn(usize, usize) -> bool) -> Vec<u8> {
    let mut mesh = Mesh(vec![0; 84]);
    let width = 61 + 4 * pad;
    let height = 33 + 2 * pad;
    let raised = |x: usize, y: usize| {
        let row = height - 1 - y;
        (pad..pad + 33).contains(&row) && (pad..pad + 30).contains(&x) && ink(x - pad, row - pad)
    };
    for y in 0..height {
        let offset = (height - 1 - y + pad) % 2;
        let lo = y as f32 * STEP;
        let hi = (y + 1) as f32 * STEP;
        for x in 0..width {
            let left = x as f32 * 0.5;
            let right = left + 0.5;
            let corners = |z| [[left, lo, z], [right, lo, z], [right, hi, z], [left, hi, z]];
            let base = corners(0.);
            let plate = corners(1.6);
            mesh.quad([base[3], base[2], base[1], base[0]]);
            for (i, edge) in [y == 0, x + 1 == width, y + 1 == height, x == 0]
                .into_iter()
                .enumerate()
            {
                if edge {
                    let j = (i + 1) % 4;
                    mesh.quad([base[i], base[j], plate[j], plate[i]]);
                }
            }
            let Some(half) = x.checked_sub(offset) else {
                mesh.quad(plate);
                continue;
            };
            if !raised(half / 2, y) {
                mesh.quad(plate);
                continue;
            }
            if half % 2 == 1 {
                continue;
            }
            let boundary = [
                plate[0],
                plate[1],
                [left + 1., lo, 1.6],
                [left + 1., hi, 1.6],
                plate[2],
                plate[3],
            ];
            let center = [right, (lo + hi) / 2., 2.4];
            let ring = |r: f32, z| -> [V; 6] {
                std::array::from_fn(|i| {
                    let a = (i as f32 - 2.5) * std::f32::consts::TAU / 6.;
                    [right + r * a.cos(), center[1] + r * a.sin(), z]
                })
            };
            let bottom = ring(0.42, 1.6);
            let top = ring(0.39, 2.4);
            for i in 0..6 {
                let j = (i + 1) % 6;
                mesh.quad([boundary[i], boundary[j], bottom[j], bottom[i]]);
                mesh.quad([bottom[i], bottom[j], top[j], top[i]]);
                mesh.triangle(center, top[i], top[j]);
            }
        }
    }
    mesh.finish()
}

pub(super) fn read(size: V, min: V, max: V, faces: impl Iterator<Item = [V; 3]>) -> Option<Read> {
    let pad = (size[0] - 30.5) / 2.;
    if !(0.0..=32.0).contains(&pad)
        || pad.fract().abs() > 0.001
        || (size[1] - (33. + 2. * pad) * STEP).abs() > 0.001
    {
        return None;
    }
    let mut bits = [[false; 30]; 33];
    for tri in faces {
        if tri.iter().any(|p| (p[2] - max[2]).abs() > 0.001) {
            continue;
        }
        let y = tri.iter().map(|p| max[1] - p[1]).sum::<f32>() / (3. * STEP) - pad;
        if !(0.0..33.0).contains(&y) {
            return None;
        }
        let row = y as usize;
        let x = tri.iter().map(|p| p[0] - min[0]).sum::<f32>() / 3. - pad - (row % 2) as f32 * 0.5;
        if !(0.0..30.0).contains(&x) {
            return None;
        }
        bits[row][x as usize] = true;
    }
    let grid = crate::sample::matrix(30, 33, |x, y| bits[y][x]);
    MaxiCodeDecoder::new().decode(&grid).ok().map(Into::into)
}
