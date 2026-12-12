//! Recover Ultracode's vertical five-colour tiles. Validate the whole
//! candidate (including the ECC tiles) against a fresh encoding.
use crate::Read;
/// Direct polar sampling for upright circular codes. The perspective
/// detector remains available for photos and rotated symbols.
pub fn rings(pixels: &[u8], size: usize) -> Option<Read> {
    if size < 192 {
        return None;
    }
    let mut gaps = Vec::with_capacity(128);
    let mut colors = vec![];
    for (radius, base, count) in [
        (177.2016, -78., 17),
        (224.1012, -85., 23),
        (271.0008, -70., 26),
        (317.9004, -63., 29),
        (364.8, -70., 33),
    ] {
        let sample = |i: f64| {
            let rad = (base + i * 360. / count as f64).to_radians();
            let r = radius * size as f64 / 800.;
            let x = (size as f64 / 2. + r * rad.cos()) as usize;
            let y = (size as f64 / 2. + r * rad.sin()) as usize;
            pixels[y * size + x]
        };
        for i in 0..count {
            let gap = sample(i as f64) < 205;
            gaps.push(gap);
            if !gap {
                let ink = sample(i as f64 + 0.5);
                if ink > 210 {
                    return None;
                }
                colors.push(ink > 70);
            }
        }
    }
    gaps.extend(colors);
    let text = anyd::codes::appclip::decode_bits(&gaps).ok()?;
    Some(Read {
        format: "App Clip Code".into(),
        text,
    })
}
pub fn appclip(data: &str, s: &crate::Settings, output: &str) -> Result<Vec<u8>, String> {
    use anyd::codes::appclip;
    use resvg::{tiny_skia, usvg};
    if data.len() > 256 || !data.is_ascii() {
        return Err("Use a short ASCII URL for App Clip Code.".into());
    }
    let size = 100 * s.scale.clamp(4, 16);
    let svg = appclip::generate_svg(data, &Default::default()).map_err(|e| e.to_string())?;
    // The upstream SVG includes an optional plaintext payload. Strip it.
    let start = svg.find("viewBox=").ok_or("Missing viewBox.")?;
    let svg = format!("<svg width=\"{size}\" height=\"{size}\" {}", &svg[start..]);
    if output == "svg" {
        return Ok(svg.into_bytes());
    }
    if output != "png" {
        return Err("Choose SVG or PNG.".into());
    }
    let tree = usvg::Tree::from_str(&svg, &Default::default(), &Default::default())
        .map_err(|e| e.to_string())?;
    let mut pixels = tiny_skia::Pixmap::new(size, size).ok_or("Image too large.")?;
    pixels.fill(tiny_skia::Color::WHITE);
    resvg::render(
        &tree,
        tiny_skia::Transform::identity(),
        &mut pixels.as_mut(),
    );
    let mut bytes = vec![];
    let mut enc = png::Encoder::new(&mut bytes, size, size);
    enc.set_color(png::ColorType::Rgba);
    enc.set_compression(png::Compression::Fast);
    enc.write_header()
        .and_then(|mut out| out.write_image_data(pixels.data()))
        .map_err(|e| e.to_string())?;
    Ok(bytes)
}
use bwipp::symbology::ultracode::{ULTRACODE_PALETTE as PALETTE, ULTRACODE_TILES, encode};
pub(crate) fn ultra(pixels: &[u8], width: usize, height: usize) -> Option<Read> {
    let dark = |p: &[u8]| p[0].max(p[1]).max(p[2]) < 90;
    let start = pixels.chunks_exact(4).position(dark)?;
    let (x0, y0) = (start % width, start / width);
    let first = &pixels[start * 4..(y0 + 1) * width * 4];
    let w = first.chunks_exact(4).take_while(|p| dark(p)).count();
    let h = pixels[start * 4..]
        .chunks_exact(4)
        .step_by(width)
        .take_while(|p| dark(p))
        .count();
    if h < 13 || w < 10 || y0 + h > height {
        return None;
    }
    for rows in [13, 19, 25, 31] {
        if h % rows != 0 {
            continue;
        }
        let pitch = h / rows;
        if w % pitch != 0 || !(10..=80).contains(&(w / pitch)) {
            continue;
        }
        let cols = w / pitch;
        let index = |x: usize, y: usize| {
            let i = ((y0 + y * pitch + pitch / 2) * width + x0 + x * pitch + pitch / 2) * 4;
            let p = &pixels[i..i + 3];
            PALETTE[..6].iter().position(|c| {
                p[0].abs_diff(c.r) < 64 && p[1].abs_diff(c.g) < 64 && p[2].abs_diff(c.b) < 64
            })
        };
        if index(0, 0) != Some(5) || index(1, 1) != Some(0) || index(3, 1) != Some(5) {
            continue;
        }
        let mut words = vec![];
        for x in 5..cols - 1 {
            if x % 16 == 3 {
                continue;
            }
            for y in (1..rows - 1).step_by(6) {
                let mut tile = 0;
                for dy in 0..5 {
                    tile = tile * 10 + [0, 1, 3, 5, 6, 9][index(x, y + dy)?];
                }
                words.push(ULTRACODE_TILES.iter().position(|&v| v == tile)?);
            }
        }
        let len = words.get(1)?.checked_sub(3)?;
        let start = words.iter().position(|&v| v == 283)? + 2;
        let bytes = words
            .get(start..start + len)?
            .iter()
            .map(|&v| u8::try_from(v).ok())
            .collect::<Option<Vec<_>>>()?;
        let text = String::from_utf8(bytes).ok()?;
        let m = encode(&text, &Default::default()).ok()?;
        if m.width() == cols
            && m.height() == rows
            && (0..rows).all(|y| (0..cols).all(|x| index(x, y) == Some(m.get(x, y) as usize)))
        {
            return Some(Read {
                format: "Ultracode".into(),
                text,
            });
        }
    }
    None
}
