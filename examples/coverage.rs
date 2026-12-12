//! Measure cross-library image reads. No embedded payload or format hints.
use openbarcode::{Settings, catalog, generate, scan_rgba};
use std::time::Instant;
fn main() {
    for f in catalog() {
        let opts = Settings {
            scale: 4,
            ..Default::default()
        };
        let png = match generate(f.id, f.sample, &opts, "png") {
            Ok(bytes) => bytes,
            Err(e) => {
                eprintln!("{}: {e}", f.id);
                continue;
            }
        };
        let image = image::load_from_memory(&png).unwrap().to_rgba8();
        let start = Instant::now();
        let reads = scan_rgba(
            &image,
            image.width() as usize,
            image.height() as usize,
            false,
        )
        .unwrap();
        let ms = start.elapsed().as_secs_f64() * 1000.;
        let values: Vec<_> = reads.into_iter().map(|v| (v.format, v.text)).collect();
        println!(
            "{}\t{ms:.2}\t{}x{}\t{:?}\t{values:?}",
            f.id,
            image.width(),
            image.height(),
            f.sample
        );
    }
}
