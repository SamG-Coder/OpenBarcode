//! A 1 mm pitch (0.5 mm for wide symbols), 1.6 mm plate and 0.8 mm relief.
//! Each raised top is inset by 0.05 mm. Diagonal neighbours therefore
//! never create a non-manifold vertical edge at a shared corner.
use crate::{Read, Settings, grid::Grid, scan_rgba};
mod hex;
pub(crate) fn maxicode(pad: usize, ink: impl Fn(usize, usize) -> bool) -> Vec<u8> {
    hex::encode(pad, ink)
}
type V = [f32; 3];

struct Mesh(Vec<u8>);
impl Mesh {
    fn finish(mut self) -> Vec<u8> {
        let count = ((self.0.len() - 84) / 50) as u32;
        self.0[80..84].copy_from_slice(&count.to_le_bytes());
        self.0
    }
    fn triangle(&mut self, a: V, b: V, c: V) {
        let u: V = std::array::from_fn(|i| b[i] - a[i]);
        let v: V = std::array::from_fn(|i| c[i] - a[i]);
        let n = [
            u[1] * v[2] - u[2] * v[1],
            u[2] * v[0] - u[0] * v[2],
            u[0] * v[1] - u[1] * v[0],
        ];
        let length = n.iter().map(|x| x * x).sum::<f32>().sqrt();
        for value in n.map(|x| x / length).into_iter().chain(a).chain(b).chain(c) {
            self.0.extend(value.to_le_bytes());
        }
        self.0.extend([0, 0]);
    }
    fn quad(&mut self, [a, b, c, d]: [V; 4]) {
        self.triangle(a, b, c);
        self.triangle(a, c, d);
    }

    /// Stitch a circular (16-sided) raised dot to the square plate cell.
    /// Only the four original edges remain on the cell boundary.
    fn dot(&mut self, plate: [V; 4], pitch: f32) {
        let [x, y, _] = plate[0];
        let center = [x + pitch / 2., y + pitch / 2., 2.4];
        let ring = |r: f32, z| -> [V; 16] {
            std::array::from_fn(|i| {
                let angle = (i as f32 - 6.) * std::f32::consts::TAU / 16.;
                [center[0] + r * angle.cos(), center[1] + r * angle.sin(), z]
            })
        };
        let base = ring(0.44 * pitch, 1.6);
        let top = ring(0.40 * pitch, 2.4);
        for i in 0..16 {
            let j = (i + 1) % 16;
            let a = i / 4;
            let b = (a + 1) % 4;
            if i % 4 == 2 {
                self.triangle(plate[a], plate[b], base[i]);
            }
            let corner = if i % 4 < 2 { a } else { b };
            self.triangle(plate[corner], base[j], base[i]);
            self.quad([base[i], base[j], top[j], top[i]]);
            self.triangle(center, top[i], top[j]);
        }
    }
}

pub(crate) fn encode(grid: &Grid, s: &Settings) -> Result<Vec<u8>, String> {
    let pad = s.margin as usize;
    let (w, h) = (grid.w + 2 * pad, grid.h + 2 * pad);
    let pitch = if w.max(h) > 256 { 0.5 } else { 1. };
    let mut mesh = Mesh(vec![0; 84]);
    let raised_count = grid.cells.iter().filter(|&&c| c == s.foreground).count();
    let triangles = 4 * w * h + 4 * w + 4 * h + raised_count * if grid.dots { 66 } else { 8 };
    if 84 + triangles * 50 > 32 * 1024 * 1024 {
        return Err("Mesh exceeds 32 MiB. Reduce the data or quiet zone.".into());
    }
    mesh.0.reserve(triangles * 50);
    for y in 0..h {
        for x in 0..w {
            let row = h - y - 1;
            let raised = x >= pad
                && row >= pad
                && x < pad + grid.w
                && row < pad + grid.h
                && grid.cells[(row - pad) * grid.w + x - pad] == s.foreground;
            let corners = |d: f32, z| {
                let (a, b) = (x as f32 * pitch, y as f32 * pitch);
                [
                    [a + d, b + d, z],
                    [a + pitch - d, b + d, z],
                    [a + pitch - d, b + pitch - d, z],
                    [a + d, b + pitch - d, z],
                ]
            };
            let base = corners(0., 0.);
            let plate = corners(0., 1.6);
            let top = if raised { corners(0.05, 2.4) } else { plate };
            mesh.quad([base[3], base[2], base[1], base[0]]);
            if raised && grid.dots {
                mesh.dot(plate, pitch)
            } else {
                mesh.quad(top);
            }
            for (i, edge) in [y == 0, x + 1 == w, y + 1 == h, x == 0]
                .into_iter()
                .enumerate()
            {
                let j = (i + 1) % 4;
                if edge {
                    mesh.quad([base[i], base[j], plate[j], plate[i]])
                }
                if raised && !grid.dots {
                    mesh.quad([plate[i], plate[j], top[j], top[i]])
                }
            }
        }
    }
    debug_assert_eq!(mesh.0.len(), 84 + triangles * 50);
    Ok(mesh.finish())
}

/// Project horizontal top facets of an upright, axis-aligned binary STL.
/// No data or format identifier is stored in the STL header.
pub fn scan_stl(bytes: &[u8]) -> Result<Vec<Read>, String> {
    let invalid = "Expected an upright binary STL relief with a flat base.";
    if bytes.len() < 84 || bytes.len() > 32 * 1024 * 1024 {
        return Err(invalid.into());
    }
    let count = u32::from_le_bytes(bytes[80..84].try_into().unwrap()) as usize;
    if count != (bytes.len() - 84) / 50 || bytes.len() != 84 + count * 50 {
        return Err(invalid.into());
    }
    let triangles = bytes[84..].chunks_exact(50).map(|t| {
        let points: [V; 3] = std::array::from_fn(|i| {
            std::array::from_fn(|j| {
                let k = 12 + i * 12 + j * 4;
                f32::from_le_bytes(t[k..k + 4].try_into().unwrap())
            })
        });
        points
    });
    let mut min = [f32::MAX; 3];
    let mut max = [f32::MIN; 3];
    for vertex in triangles.clone().flatten() {
        for i in 0..3 {
            if !vertex[i].is_finite() || vertex[i].abs() > 1e6 {
                return Err(invalid.into());
            }
            min[i] = min[i].min(vertex[i]);
            max[i] = max[i].max(vertex[i]);
        }
    }
    let size: V = std::array::from_fn(|i| max[i] - min[i]);
    if size.iter().any(|&d| d <= 0.) {
        return Err(invalid.into());
    }
    if let Some(code) = hex::read(size, min, max, triangles.clone()) {
        return Ok(vec![code]);
    }
    // Top facets on a plateau all project into the same module.
    // Each bottom facet spans exactly one module in both horizontal axes.
    let base = triangles
        .clone()
        .find(|tri| tri.iter().all(|p| (p[2] - min[2]).abs() < 0.001))
        .ok_or(invalid)?;
    let pitch = base.iter().map(|v| v[0]).fold(f32::NEG_INFINITY, f32::max)
        - base.iter().map(|v| v[0]).fold(f32::INFINITY, f32::min);
    if !(0.49..=1.01).contains(&pitch) {
        return Err(invalid.into());
    }
    let (w, h) = (
        (size[0] / pitch).round() as usize,
        (size[1] / pitch).round() as usize,
    );
    if !(2..=512).contains(&w) || !(2..=512).contains(&h) || w * h > 54000 {
        return Err(invalid.into());
    }
    const SCALE: usize = 6;
    let mut pixels = vec![255; w * h * SCALE * SCALE * 4];
    for tri in triangles {
        if tri.iter().any(|p| (p[2] - max[2]).abs() > 0.001) {
            continue;
        }
        let cx = tri.iter().map(|p| p[0] - min[0]).sum::<f32>() / 3.;
        let cy = tri.iter().map(|p| max[1] - p[1]).sum::<f32>() / 3.;
        let (x, y) = ((cx / pitch) as usize, (cy / pitch) as usize);
        if x >= w || y >= h {
            continue;
        }
        for row in y * SCALE..(y + 1) * SCALE {
            let start = (row * w + x) * SCALE * 4;
            for p in pixels[start..start + SCALE * 4].chunks_exact_mut(4) {
                p[..3].fill(0);
            }
        }
    }
    scan_rgba(&pixels, w * SCALE, h * SCALE, false)
}
