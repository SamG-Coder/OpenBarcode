use calamine::{Data, Reader, open_workbook_auto_from_rs};
use flate2::{Compression, write::ZlibEncoder};
use pdf_writer::{Content, Filter, Finish, Name, Pdf, Rect, Ref};
use serde::Deserialize;
use std::io::{Cursor, Write};
#[cfg(target_arch = "wasm32")]
use wasm_bindgen::prelude::*;

fn cell(value: &Data) -> String {
    match value {
        Data::DateTime(dt) if dt.is_datetime() => {
            let (y, m, d, h, min, s, _) = dt.to_ymd_hms_milli();
            let date = format!("{y:04}-{m:02}-{d:02}");
            if h == 0 && min == 0 && s == 0 {
                date
            } else {
                format!("{date} {h:02}:{min:02}:{s:02}")
            }
        }
        _ => value.to_string(),
    }
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen)]
pub fn label_data(bytes: &[u8], kind: &str, sheet: usize) -> Result<String, String> {
    if bytes.len() > 24 * 1024 * 1024 {
        return Err("Choose a file up to 24 MiB.".into());
    }
    let mut names = Vec::new();
    let mut rows = Vec::new();
    let limit = "Use up to 100,000 rows, 128 columns and two million cells.";
    match kind {
        "excel" => {
            let mut book = open_workbook_auto_from_rs(Cursor::new(bytes)).map_err(
                |_| "Cannot read this workbook. Save an unencrypted XLSX file or use CSV.",
            )?;
            names = book.sheet_names();
            let name = names.get(sheet).ok_or("Choose an available worksheet.")?;
            let range = book.worksheet_range(name).map_err(|e| e.to_string())?;
            if range.height() > 100_001
                || range.width() > 128
                || range.height().saturating_mul(range.width()) > 2_000_000
            {
                return Err(limit.into());
            }
            for row in range.rows() {
                rows.push(row.iter().map(cell).collect::<Vec<_>>());
            }
        }
        "csv" | "tsv" | "semicolon" => {
            let sep = match kind {
                "tsv" => b'\t',
                "semicolon" => b';',
                _ => b',',
            };
            let mut reader = csv::ReaderBuilder::new()
                .delimiter(sep)
                .flexible(true)
                .has_headers(false)
                .from_reader(bytes);
            let mut width = 0;
            for r in reader.records() {
                let row = r.map_err(|_| "Save the data as UTF-8 CSV or Excel.")?;
                width = width.max(row.len());
                if rows.len() > 100_000 || width > 128 || width * (rows.len() + 1) > 2_000_000 {
                    return Err(limit.into());
                }
                rows.push(row.iter().map(str::to_owned).collect());
            }
        }
        _ => return Err("Unsupported data type.".into()),
    }
    serde_json::to_string(&(names, rows)).map_err(|e| e.to_string())
}

// All dimensions are in mm. Convert only at the PDF boundary.
const PT: f32 = 72.0 / 25.4;
#[derive(Deserialize)]
struct Layout {
    pw: f32,
    ph: f32,
    w: f32,
    h: f32,
    x: f32,
    y: f32,
    gx: f32,
    gy: f32,
    cols: usize,
    rows: usize,
    start: usize,
    marks: bool,
}
impl Layout {
    fn capacity(&self) -> Result<usize, String> {
        let n = self.cols.saturating_mul(self.rows);
        if !(1..=10000).contains(&n)
            || self.start >= n
            || [self.pw, self.ph, self.w, self.h]
                .iter()
                .any(|v| !(1.0..=1500.0).contains(v))
            || [self.x, self.y, self.gx, self.gy].iter().any(|v| *v < 0.0)
            || self.x + (self.w + self.gx) * self.cols as f32 - self.gx > self.pw + 0.001
            || self.y + (self.h + self.gy) * self.rows as f32 - self.gy > self.ph + 0.001
        {
            return Err("Labels must fit entirely on the selected paper.".into());
        }
        Ok(n)
    }
}

/// Encode each record once. Consecutive copies share one PDF image resource
/// across sheet boundaries and the worker can release the input pixels at once.
#[cfg_attr(target_arch = "wasm32", wasm_bindgen)]
pub struct LabelPdf {
    pdf: Pdf,
    images: Vec<Ref>,
    bytes: usize,
}
impl Default for LabelPdf {
    fn default() -> Self {
        Self {
            pdf: Pdf::new(),
            images: Vec::new(),
            bytes: 0,
        }
    }
}
#[cfg_attr(target_arch = "wasm32", wasm_bindgen)]
impl LabelPdf {
    #[cfg_attr(target_arch = "wasm32", wasm_bindgen(constructor))]
    pub fn new() -> Self {
        Self::default()
    }
    pub fn add(
        &mut self,
        width: u32,
        height: u32,
        rgba: &[u8],
        copies: usize,
    ) -> Result<(), String> {
        let count = width as u64 * height as u64;
        if !(1..=16_000_000).contains(&count) || count * 4 != rgba.len() as u64 {
            return Err("Choose a smaller label or lower the print resolution.".into());
        }
        if copies == 0 || copies > 10_000 - self.images.len() {
            return Err("Print up to 10,000 labels per document.".into());
        }
        let id = Ref::new(3 + self.images.len() as i32);
        let mut encoded = ZlibEncoder::new(Vec::new(), Compression::fast());
        let mut row = Vec::with_capacity(width as usize * 3);
        for line in rgba.chunks_exact(width as usize * 4) {
            row.clear();
            for pixel in line.chunks_exact(4) {
                row.extend_from_slice(&pixel[..3]);
            }
            encoded.write_all(&row).map_err(|e| e.to_string())?;
        }
        let data = encoded.finish().map_err(|e| e.to_string())?;
        self.bytes += data.len();
        if self.bytes > 96 * 1024 * 1024 {
            return Err(
                "Split the range into smaller PDF batches or reduce the resolution.".into(),
            );
        }
        let mut image = self.pdf.image_xobject(id, &data);
        image.filter(Filter::FlateDecode);
        image
            .width(width as i32)
            .height(height as i32)
            .bits_per_component(8);
        image.color_space().device_rgb();
        self.images.extend(std::iter::repeat_n(id, copies));
        Ok(())
    }
    pub fn finish(mut self, layout: &str) -> Result<Vec<u8>, String> {
        let l: Layout = serde_json::from_str(layout).map_err(|e| e.to_string())?;
        let n = l.capacity()?;
        if self.images.is_empty() {
            return Err("Choose at least one record.".into());
        }
        let pages = (self.images.len() + l.start).div_ceil(n);
        let base = 3 + self.images.len() as i32;
        let tree = Ref::new(2);
        let page_id = |p: usize| Ref::new(base + 2 * p as i32);
        self.pdf.catalog(Ref::new(1)).pages(tree);
        self.pdf
            .pages(tree)
            .kids((0..pages).map(page_id))
            .count(pages as i32);
        for p in 0..pages {
            let content_id = Ref::new(base + 2 * p as i32 + 1);
            let mut page = self.pdf.page(page_id(p));
            page.parent(tree)
                .media_box(Rect::new(0., 0., l.pw * PT, l.ph * PT))
                .contents(content_id);
            let mut c = Content::new();
            {
                let mut resources = page.resources();
                let mut objects = resources.x_objects();
                for slot in 0..n {
                    let k = p * n + slot;
                    if k < l.start {
                        continue;
                    }
                    let Some(&id) = self.images.get(k - l.start) else {
                        break;
                    };
                    let tag = format!("L{slot}");
                    let name = Name(tag.as_bytes());
                    objects.pair(name, id);
                    let x = (l.x + (slot % l.cols) as f32 * (l.w + l.gx)) * PT;
                    let y = (l.ph - l.y - l.h - (slot / l.cols) as f32 * (l.h + l.gy)) * PT;
                    c.save_state()
                        .transform([l.w * PT, 0., 0., l.h * PT, x, y])
                        .x_object(name)
                        .restore_state();
                    if l.marks {
                        c.set_line_width(0.25)
                            .set_stroke_gray(0.65)
                            .rect(x, y, l.w * PT, l.h * PT)
                            .stroke();
                    }
                }
            }
            page.finish();
            self.pdf.stream(content_id, &c.finish());
        }
        Ok(self.pdf.finish())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn spreadsheet_round_trip() {
        let x = crate::export_tables(
            r#"[{"name":"Stock","columns":["ID","Quantity"],"rows":[["0012",2]]}]"#,
            "xlsx",
        )
        .unwrap();
        assert_eq!(
            label_data(&x, "excel", 0).unwrap(),
            r#"[["Stock"],[["ID","Quantity"],["0012","2"]]]"#
        );
        assert!(label_data(&x, "excel", 1).is_err());
        assert_eq!(
            label_data(b"ID;Name\n001;\"test;test\"", "semicolon", 0).unwrap(),
            r#"[[],[["ID","Name"],["001","test;test"]]]"#
        );
    }
    #[test]
    fn copies_and_partial_sheets() {
        let l = r#"{"pw":210,"ph":297,"w":100,"h":140,"cols":2,"rows":2,"gx":3,"gy":4,"x":2,"y":4,"start":2,"marks":false}"#;
        let mut job = LabelPdf::new();
        assert!(job.add(2, 1, &[0; 4], 1).is_err());
        job.add(2, 1, &[255; 8], 3).unwrap();
        let out = job.finish(l).unwrap();
        let pdf = String::from_utf8_lossy(&out);
        assert!(pdf.contains("/Count 2"));
        assert_eq!(pdf.matches("/Subtype /Image").count(), 1);
        assert_eq!(pdf.matches(" Do").count(), 3);
        let invalid: Layout = serde_json::from_str(&l.replace("210", "180")).unwrap();
        assert!(invalid.capacity().is_err());
    }
}
