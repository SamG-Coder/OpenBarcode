use serde::Serialize;

#[derive(Debug, Serialize)]
pub struct Format {
    pub id: &'static str,
    pub name: &'static str,
    pub group: &'static str,
    pub sample: &'static str,
    pub scan: bool,
    pub relief: bool,
}

pub fn catalog() -> Vec<Format> {
    let mut formats: Vec<_> = bwipp::Symbology::all()
        .iter()
        .map(|sym| {
            let id = sym.id();
            let sample = match id {
                "qrcode" => "https://samg-coder.github.io/OpenBarcode/",
                "ean13" => "5901234123457",
                "code128" => "OPENBARCODE-128",
                "pdf417" => "OpenBarcode | PDF417 | 1234567890",
                "datamatrix" => "OpenBarcode",
                "azteccode" => "OpenBarcode",
                "pdf417_truncated" => "OpenBarcode | PDF417",
                "daft" => "DAFTFTADDA",
                id if id.starts_with("composite_") && id.ends_with("_ccb") => match id {
                    "composite_upca_ccb" => "012345678905|(10)BATCH(21)SERIAL1234567(91)EXTRADATAFORCC",
                    "composite_ean13_ccb" => "5901234123457|(10)BATCH(21)SERIAL1234567(91)EXTRADATAFORCC",
                    "composite_ean8_ccb" => "12345670|(10)BATCH(21)SERIAL1234567(91)EXTRADATAFORCC",
                    "composite_upce_ccb" => "0123456|(10)BATCH(21)SERIAL1234567(91)EXTRADATAFORCC",
                    "composite_databar_expanded_ccb" => "(01)90012345678908(3103)001750|(10)BATCH(21)SERIAL1234567(91)EXTRADATAFORCC",
                    _=>sym.default_data(),
                },
                _ => sym.default_data(),
            };
            Format {
                id,
                name: sym.display_name(),
                group: sym.category(),
                sample,
                scan: true,
                relief: matches!(
                    id,
                    "qrcode"
                        | "datamatrix"
                        | "azteccode"
                        | "microqrcode"
                        | "rectangularmicroqrcode"
                        | "datamatrixrectangular" | "datamatrixrectangularextension" | "hanxin" | "codeone" | "azteccodecompact" | "aztecrune" | "code16k" | "code49" | "gs1qrcode" | "gs1dlqrcode" | "gs1datamatrix" | "gs1dldatamatrix" | "gs1datamatrixrectangular" | "pdf417" | "pdf417_truncated" | "micropdf417"
                ),
            }
        })
        .collect();
    formats.extend([
        Format {
            id: "fim",
            name: "Facing Identification Mark (FIM)",
            group: "Postal",
            sample: "C",
            scan: true,
            relief: false,
        },
        Format {
            id: "dxfilm",
            name: "DX Film Edge",
            group: "1D - Specialized",
            sample: "79-7/14A",
            scan: true,
            relief: false,
        },
        Format {
            id: "mailmark4",
            name: "Royal Mail Mailmark 4-State",
            group: "Postal",
            sample: "41038422416563762EF61AH8T ",
            scan: true,
            relief: false,
        },
        Format {
            id: "appclip",
            name: "App Clip Code",
            group: "2D - Specialty",
            sample: "https://example.com",
            scan: true,
            relief: false,
        },
        Format {
            id: "gridmatrix",
            name: "Grid Matrix",
            group: "2D - Matrix",
            sample: "OpenBarcode",
            scan: true,
            relief: true,
        },
        Format {
            id: "rgbqr",
            name: "Layered RGB QR",
            group: "Colour",
            sample: "Layer one\nLayer two\nLayer three",
            scan: true,
            relief: false,
        },
    ]);
    formats
}
