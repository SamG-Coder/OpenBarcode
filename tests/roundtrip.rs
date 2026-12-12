use openbarcode::{Settings, catalog, generate, scan_rgba, scan_stl};
use std::collections::{HashMap, HashSet};

fn decode(id: &str, data: &str, s: &Settings) -> Vec<String> {
    let png = generate(id, data, s, "png").unwrap_or_else(|e| panic!("{id}: {e}"));
    let image = image::load_from_memory(&png).unwrap().to_rgba8();
    scan_rgba(
        &image,
        image.width() as usize,
        image.height() as usize,
        false,
    )
    .unwrap()
    .into_iter()
    .map(|r| r.text)
    .collect()
}

#[test]
fn catalog_pixel_regression() {
    let expected: HashMap<String, Vec<String>> =
        serde_json::from_str(include_str!("payloads.json")).unwrap();
    let mut ids = HashSet::new();
    let mut failures = vec![];
    for f in catalog() {
        assert!(ids.insert(f.id), "duplicate {}", f.id);
        let values = &expected[f.id];
        for scale in [4, 8] {
            let opts = Settings {
                scale,
                ..Default::default()
            };
            let svg = generate(f.id, f.sample, &opts, "svg").unwrap();
            assert!(svg.starts_with(b"<svg"), "{}", f.id);
            let decoded = decode(f.id, f.sample, &opts);
            if !values.iter().all(|v| decoded.contains(v)) {
                failures.push((f.id, scale, decoded))
            }
        }
        if f.id.starts_with("composite_") {
            assert!(values[0].contains('|'))
        }
    }
    assert_eq!(ids.len(), expected.len());
    assert!(failures.is_empty(), "{failures:#?}");
}

#[test]
fn relief_roundtrips_without_an_embedded_payload() {
    for f in catalog().into_iter().filter(|f| f.relief) {
        let opts = Settings::default();
        let stl = generate(f.id, f.sample, &opts, "stl").unwrap();
        assert!(stl[..80].iter().all(|&v| v == 0));
        let reads = scan_stl(&stl).unwrap();
        let expected = decode(f.id, f.sample, &opts);
        assert_eq!(
            reads.into_iter().map(|r| r.text).collect::<Vec<_>>(),
            expected,
            "{}",
            f.id
        );
    }
}

#[test]
fn relief_edges_pair_with_opposite_winding() {
    for id in ["qrcode", "dotcode", "maxicode"] {
        let stl = generate(id, "Watertight", &Settings::default(), "stl").unwrap();
        let mut edges = HashMap::new();
        for face in stl[84..].chunks_exact(50) {
            let points: Vec<_> = face[12..48].chunks_exact(12).collect();
            for i in 0..3 {
                let a = points[i];
                let b = points[(i + 1) % 3];
                assert_ne!(a, b);
                assert!(edges.insert((a, b), true).is_none());
            }
        }
        assert!(edges.keys().all(|&(a, b)| edges.contains_key(&(b, a))));
    }
}

#[test]
fn hexagonal_modules_and_identical_colour_channels() {
    let message = "SHIP 24";
    for scale in 2..=32 {
        let opts = Settings {
            scale,
            ..Default::default()
        };
        assert_eq!(
            decode("maxicode", message, &opts),
            [message],
            "scale {scale}"
        );
    }
    for margin in [0, 1, 8, 15, 32] {
        let opts = Settings {
            margin,
            ..Default::default()
        };
        let stl = generate("maxicode", message, &opts, "stl").unwrap();
        assert_eq!(scan_stl(&stl).unwrap()[0].text, message);
    }
    assert_eq!(
        decode("rgbqr", "same\nsame\nsame", &Settings::default()),
        ["same", "same", "same"]
    );
}

#[test]
fn datamatrix_text_fill_before_unlatch() {
    // Fixed ECC 200 symbol from the datamatrix 0.3 writer. The last Text
    // triplet ends in Shift 2, followed by explicit unlatch and ASCII padding.
    let rows: [u16; 16] = [
        0xaaaa, 0xe2fd, 0xd20a, 0xf32d, 0xb80a, 0x9e43, 0xff5a, 0x86c9, 0x897e, 0xa815, 0xd8ca,
        0xda11, 0x9a8e, 0xcca5, 0x9f32, 0xffff,
    ];
    let image = image::RgbaImage::from_fn(96, 96, |x, y| {
        let dark = (16..80).contains(&x)
            && (16..80).contains(&y)
            && rows[(y as usize - 16) / 4] & (0x8000 >> ((x - 16) / 4)) != 0;
        if dark {
            image::Rgba([0, 0, 0, 255])
        } else {
            image::Rgba([255; 4])
        }
    });
    let results = scan_rgba(&image, 96, 96, false).unwrap();
    assert_eq!(results[0].text, "OpenBarcode");
}

#[test]
fn reads_quarter_turns() {
    for (id, text) in [
        ("datamatrix", "turned"),
        ("code128", "2026-A"),
        ("qrcode", "Rotation"),
        ("pdf417", "123 ABC"),
        ("azteccode", "Rotation"),
        ("gridmatrix", "Rust"),
    ] {
        let png = generate(id, text, &Settings::default(), "png").unwrap();
        let image = image::load_from_memory(&png).unwrap();
        for rotated in [image.rotate90(), image.rotate180(), image.rotate270()] {
            let rgba = rotated.to_rgba8();
            let reads =
                scan_rgba(&rgba, rgba.width() as usize, rgba.height() as usize, false).unwrap();
            assert!(reads.iter().any(|v| v.text == text), "{id} {reads:?}");
        }
    }
}

#[test]
fn independent_payloads() {
    let mut failures = vec![];
    for (id, text) in [
        ("qrcode", "零 · café · 🦀"),
        ("datamatrix", "DM:104R"),
        ("azteccode", "Mixed 3741!"),
        ("code128", "Hello 8457"),
        ("code39", "SECOND-9"),
        ("code93", "PLANT-123"),
        ("channelcode", "7742862"),
        ("codeone", "WORLD"),
        ("codeone", "0123456789012345"),
        ("gs1dotcode", "(01)09506000134352"),
        ("dotcode", "OpenBarcode 123"),
        ("pdf417", "123 Line street"),
        ("micropdf417", "TEST-54321"),
        ("maxicode", "SHIP 24"),
        ("ultracode", "Test color 123"),
        ("gridmatrix", "Rust"),
        ("fim", "A"),
        ("korean_postal", "010203"),
        (
            "rgbqr",
            "ab\nLonger message with more than forty characters\nxyz",
        ),
        ("appclip", "https://example.org"),
    ] {
        let expected = match id {
            "gs1dotcode" => "0109506000134352",
            _ => text,
        };
        let got = decode(id, text, &Settings::default());
        if !expected.lines().all(|l| got.iter().any(|v| v == l)) {
            failures.push((id, text, got))
        }
    }
    assert!(failures.is_empty(), "{failures:#?}");
}

#[test]
fn invalid_inputs_are_rejected() {
    for (id, text) in [
        ("unknown", "?"),
        ("qrcode", ""),
        ("ean8", "abcd"),
        ("rgbqr", "only two\nlines"),
        ("channelcode", "9999999"),
        ("korean_postal", "A"),
    ] {
        assert!(
            generate(id, text, &Settings::default(), "svg").is_err(),
            "{id}"
        );
    }
    assert!(scan_rgba(&[], usize::MAX, usize::MAX, false).is_err());
    assert!(
        scan_rgba(&[255; 64 * 64 * 4], 64, 64, true)
            .unwrap()
            .is_empty()
    );
    assert!(scan_stl(&[0; 84]).is_err());
    assert!(scan_stl(&[255; 234]).is_err());
    assert!(
        generate(
            "qrcode",
            "example",
            &Settings {
                scale: 0,
                ..Default::default()
            },
            "png"
        )
        .is_err()
    );
}
