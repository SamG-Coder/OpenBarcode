//! Inventory and label file tools, loaded separately from the barcode engine.
mod labels;
pub use labels::{LabelPdf, label_data};
use rust_xlsxwriter::{Format, FormatAlign, Workbook, XlsxError};
use serde::Deserialize;
use std::borrow::Cow;
#[cfg(target_arch = "wasm32")]
use wasm_bindgen::prelude::*;

#[derive(Deserialize)]
#[serde(untagged)]
enum Cell {
    Text(String),
    Integer(i64),
}
#[derive(Deserialize)]
struct Sheet {
    name: String,
    columns: Vec<String>,
    rows: Vec<Vec<Cell>>,
}

// A scanner can supply arbitrary text. Only computed quantities are numbers.
fn safe_text(s: &str) -> Cow<'_, str> {
    if s.starts_with(['\t', '\n', '\r'])
        || s.trim_start()
            .starts_with(['=', '+', '-', '@', '＝', '＋', '－', '＠'])
    {
        Cow::Owned(format!("'{s}"))
    } else {
        Cow::Borrowed(s)
    }
}

fn delimited(sheet: &Sheet, separator: u8) -> Result<Vec<u8>, String> {
    let mut out = csv::WriterBuilder::new()
        .delimiter(separator)
        .terminator(csv::Terminator::CRLF)
        .quote_style(csv::QuoteStyle::Always)
        .from_writer(vec![0xef, 0xbb, 0xbf]);
    out.write_record(sheet.columns.iter().map(|v| safe_text(v).into_owned()))
        .map_err(|e| e.to_string())?;
    for row in &sheet.rows {
        out.write_record(row.iter().map(|cell| match cell {
            Cell::Text(s) => safe_text(s).into_owned(),
            Cell::Integer(n) => n.to_string(),
        }))
        .map_err(|e| e.to_string())?;
    }
    out.into_inner().map_err(|e| e.to_string())
}

fn excel(sheets: &[Sheet]) -> Result<Vec<u8>, XlsxError> {
    let mut book = Workbook::new();
    let header = Format::new()
        .set_bold()
        .set_font_color("#FFFFFF")
        .set_background_color("#5142D3")
        .set_align(FormatAlign::VerticalCenter);
    let band = Format::new().set_background_color("#F2F3FC");
    let plain = Format::new();
    let alert = Format::new()
        .set_bold()
        .set_font_color("#9A3412")
        .set_background_color("#FFF1DD");
    for data in sheets {
        let sheet = book.add_worksheet();
        sheet
            .set_name(&data.name)?
            .set_tab_color("#5946ED")
            .set_screen_gridlines(false);
        sheet.set_freeze_panes(1, 1)?.set_row_height(0, 26)?;
        let mut widths = Vec::new();
        for (col, name) in data.columns.iter().enumerate() {
            sheet.write_string_with_format(0, col as u16, name, &header)?;
            widths.push((name.chars().count() + 6).max(14));
        }
        for (index, row) in data.rows.iter().enumerate() {
            let r = index as u32 + 1;
            let style = if index % 2 == 1 { &band } else { &plain };
            for (col, value) in row.iter().enumerate() {
                let c = col as u16;
                match value {
                    Cell::Text(s) => {
                        widths[col] = widths[col].max(s.chars().count() + 3);
                        sheet.write_string_with_format(r, c, s, style)?;
                    }
                    Cell::Integer(n) => {
                        let fmt = if data.columns[col] == "Variance" && *n != 0 {
                            &alert
                        } else {
                            style
                        };
                        sheet.write_number_with_format(r, c, *n as f64, fmt)?;
                    }
                }
            }
        }
        for (i, width) in widths.iter().enumerate() {
            sheet.set_column_width(i as u16, (*width).min(56) as f64)?;
        }
        if !data.rows.is_empty() && data.name != "Summary" {
            sheet.autofilter(
                0,
                0,
                data.rows.len() as u32,
                (data.columns.len() - 1) as u16,
            )?;
        }
    }
    book.save_to_buffer()
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen)]
pub fn export_tables(json: &str, kind: &str) -> Result<Vec<u8>, String> {
    let sheets: Vec<Sheet> = serde_json::from_str(json).map_err(|e| e.to_string())?;
    if sheets.is_empty()
        || sheets.iter().any(|s| {
            s.columns.is_empty()
                || s.columns.len() > 64
                || s.rows.len() > 1_048_575
                || s.rows.iter().any(|r| r.len() != s.columns.len())
        })
    {
        return Err("Invalid table size or inconsistent column count.".into());
    }
    match kind {
        "xlsx" => excel(&sheets).map_err(|e| e.to_string()),
        "csv" => delimited(&sheets[0], b','),
        "tsv" => delimited(&sheets[0], b'\t'),
        _ => Err("Unknown table format.".into()),
    }
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen)]
pub fn read_csv(text: &str) -> Result<String, String> {
    let mut reader = csv::ReaderBuilder::new()
        .has_headers(false)
        .from_reader(text.as_bytes());
    let mut rows = Vec::new();
    for rec in reader.records() {
        let rec = rec.map_err(|e| e.to_string())?;
        if rows.len() > 100_000 || rec.len() > 64 {
            return Err("Import up to 100,000 rows and 64 columns.".into());
        }
        rows.push(rec.iter().map(str::to_owned).collect::<Vec<_>>());
    }
    serde_json::to_string(&rows).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    const SAMPLE: &str = r#"[{"name":"Counts","columns":["Barcode","Note","Quantity"],"rows":[["000123","=1+2",5],["abc","A, \"B\"\nC",2]]}]"#;
    #[test]
    fn quotes_cells_and_neutralizes_formulas() {
        let bytes = export_tables(SAMPLE, "csv").unwrap();
        let rows = read_csv(std::str::from_utf8(&bytes).unwrap()).unwrap();
        assert_eq!(
            serde_json::from_str::<Vec<Vec<String>>>(&rows).unwrap(),
            [
                ["Barcode", "Note", "Quantity"],
                ["000123", "'=1+2", "5"],
                ["abc", "A, \"B\"\nC", "2"]
            ]
        );
        assert_eq!(safe_text(" +123"), "' +123");
        assert!(read_csv("x,y\n1").is_err());
    }
    #[test]
    fn builds_xlsx_and_rejects_malformed_rows() {
        assert!(export_tables(SAMPLE, "xlsx").unwrap().starts_with(b"PK"));
        assert!(export_tables(&SAMPLE.replace(",5]", "]"), "xlsx").is_err());
        assert!(export_tables("[]", "csv").is_err());
    }
}
