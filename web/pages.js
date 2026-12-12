// Only publish pages with their own tool state and purpose-specific guidance.
export const origin = "https://samg-coder.github.io/OpenBarcode/";
export const pages = {
  "": {
    heading: "Barcode generator",
    title: "Free Barcode Generator & QR Code Maker | OpenBarcode",
    description:
      "Create barcodes and QR codes in your browser. Choose from 160 formats and profiles, adjust colours and margins, then download PNG, SVG or printable STL files.",
    guide: "Choosing a barcode for your project",
    body: "Use QR Code for a web address or contact text, Code 128 for an internal stock label, or EAN-13 for an assigned retail number. Choose SVG to resize a label cleanly in a print design, or PNG for an image you can drop into a document.",
    tip: "Leave a clear margin around the code. Scan a test print at its intended size before printing a whole batch.",
  },
  scan: {
    heading: "Barcode scanner",
    title: "Online Barcode Scanner for Camera & Images | OpenBarcode",
    description:
      "Read QR codes, EAN, Code 128 and other barcodes with a camera, uploaded image or pasted screenshot. Decode locally in your browser and copy the results.",
    guide: "How to read a barcode from a photo",
    body: "Drop an image onto the scanner, paste a screenshot or start the camera. Centre one label with a little clear space around it. If the result is empty, crop away other labels, avoid glare and try the original image.",
    tip: "For repeated inventory scans, open Stocktake. It keeps a running total and lets you export an Excel workbook.",
  },
  formats: {
    heading: "Barcode formats",
    title: "Barcode Formats & Supported Types | OpenBarcode",
    description:
      "Compare 160 barcode formats, variants and profiles. Browse linear, matrix, postal, GS1 and colour codes and see which ones support 3D printing.",
    guide: "How to use the format directory",
    body: "Search by format name or filter by category. Open a format to see example data. A profile can share its printed pattern with another format, so scanners may return the underlying code or multiple possible readings.",
    tip: "Image reading is tested with clean examples. A camera may need a closer crop for dense, stacked or postal codes.",
  },
  stocktake: {
    heading: "Stocktake",
    title: "Barcode Stocktake Scanner & Excel Inventory Export | OpenBarcode",
    description:
      "Count stock with a camera or USB barcode scanner. Save scan layouts, group items by location or batch, compare expected stock and export Excel, CSV, TSV or JSON.",
    guide: "How to run a barcode stocktake",
    body: "Choose a layout before scanning. For bins, scan the location once, then scan each item in that bin. Matching fields are counted together. Switch to the scan log to review individual entries or correct a quantity.",
    tip: "Import expected quantities to find differences. Use Labels to print by item or quantity. Download Excel for a count sheet, CSV or TSV for another inventory system, or a JSON backup to reopen the count on a different device.",
  },
  labels: {
    heading: "Label designer",
    title: "Free Barcode Label Designer & PDF Label Printing | OpenBarcode",
    description:
      "Design barcode and QR labels, merge Excel or CSV data, and print stocktake labels on A4, US Letter or thermal rolls. Save templates locally.",
    guide: "How to print barcode labels from a spreadsheet or stocktake",
    body: "Choose a label size and orientation. Use Data to enter records, connect a stocktake, or load CSV or Excel data. Each column becomes a field. Add fields to text or a barcode and step through the records before printing.",
    tip: "Use one label per page for a roll printer. For A4 or Letter sheets, check the margins, gaps and first unused position. Print the PDF at actual size (100%) and check one sheet before running the batch.",
  },
  "qr-code": {
    id: "qrcode",
    heading: "QR code generator",
    title: "Free QR Code Generator for URLs & Text | OpenBarcode",
    description:
      "Turn a URL or text into a QR code, set error correction, choose colours and export PNG, SVG or a raised 3D-printable STL in your browser.",
    guide: "Create a QR code that stays readable",
    body: "Enter a complete URL including https:// for a web link. The destination is encoded directly in the symbol. Changing the destination requires generating a new code unless you control a redirect at that address.",
    tip: "Start with medium error correction and a four-module quiet zone. Higher correction adds redundancy and may make the symbol denser.",
  },
  "code-128": {
    id: "code128",
    heading: "Code 128 generator",
    title: "Code 128 Barcode Generator for Stock Labels | OpenBarcode",
    description:
      "Make Code 128 barcodes for SKU, shelf and asset labels. Adjust bar height, margins and module size, then download PNG, SVG or raised STL files.",
    guide: "Print an internal stock label",
    body: "Enter your SKU exactly as it appears in your records, including leading zeroes. Shorter identifiers make narrower labels. Increase the physical width if the bars run together in print.",
    tip: "For a GS1 label with application identifiers, select GS1-128 in the format directory.",
  },
  "ean-13": {
    id: "ean13",
    heading: "EAN-13 barcode generator",
    title: "EAN-13 Barcode Generator for Retail Labels | OpenBarcode",
    description:
      "Generate a retail EAN-13 barcode from a product number, adjust the bar height and quiet zone, and download the label as a PNG or scalable SVG.",
    guide: "Using a retail product number",
    body: "Use the digits assigned to the product. The final digit checks the preceding digits. Keep the whole number as text when importing inventory data so that a leading zero survives.",
    tip: "Creating the symbol does not assign or register a new product number. For a private identifier containing letters, try Code 128.",
  },
  "data-matrix": {
    id: "datamatrix",
    heading: "Data Matrix generator",
    title: "Data Matrix Barcode Generator | OpenBarcode",
    description:
      "Make a compact Data Matrix code for part numbers and small labels. Preview the symbol and save it as PNG, SVG or an STL relief.",
    guide: "Choose a compact label",
    body: "Data Matrix uses a solid L-shaped border and alternating marks on the opposite sides. Keep those features unobstructed and leave a clear margin around them when fitting the code to a small part.",
    tip: "For structured trade item, lot or expiry data, look for GS1 Data Matrix in the format directory.",
  },
  pdf417: {
    id: "pdf417",
    heading: "PDF417 generator",
    title: "PDF417 Stacked Barcode Generator | OpenBarcode",
    description:
      "Generate PDF417 stacked barcodes for documents, inventory and shipping labels. Preview a custom message and export a PNG, SVG or STL file.",
    guide: "Fit a PDF417 barcode on a document",
    body: "PDF417 arranges data in stacked rows. Enter your text and check the preview against the space available. Keep the original aspect ratio when resizing the exported image.",
    tip: "For shorter messages on a narrow label, compare the MicroPDF417 and compact PDF417 options in Formats.",
  },
  "aztec-code": {
    id: "azteccode",
    heading: "Aztec code generator",
    title: "Aztec Code Generator for PNG & SVG | OpenBarcode",
    description:
      "Encode a message as an Aztec barcode, preview its central finder pattern and export a PNG, vector SVG or printable STL.",
    guide: "Test an Aztec label",
    body: "Aztec symbols have a square finder pattern in the centre. Keep this area clear and test the finished label with a reader that supports Aztec codes. For a smaller payload try Aztec Compact.",
    tip: "The generator encodes the message you supply. It cannot issue a valid transport ticket or credential.",
  },
  "3d-barcodes": {
    id: "qrcode",
    output: "STL",
    heading: "3D barcode generator",
    title: "3D Printable Barcode & QR Code STL Generator | OpenBarcode",
    description:
      "Create a raised QR code and download the binary STL for 3D printing. Rotate the model and explore 157 printable barcode formats and profiles.",
    guide: "Prepare a raised barcode for printing",
    body: "Rotate the model to inspect the relief. Import the STL into your slicer in millimetres. The base is 1.6 mm tall and the raised features add 0.8 mm. Use a contrasting colour for the raised faces to help optical readers.",
    tip: "Keep an original copy of the STL. The scanner reads its upright geometry. Check a physical print before making more copies.",
  },
  "layered-rgb-qr": {
    id: "rgbqr",
    heading: "Layered RGB QR generator",
    title: "Layered Colour QR Code Generator | OpenBarcode",
    description:
      "Combine three independent QR messages in one RGB barcode. Download a lossless image and read the red, green and blue layers with OpenBarcode.",
    guide: "Write and read three colour layers",
    body: "Enter three non-empty lines. The first message goes into the red channel, the second into green and the third into blue. The generator aligns the QR grids so each channel can be read separately.",
    tip: "Use PNG or SVG and preserve the original colours. This experimental OpenBarcode layout needs a compatible reader. It is separate from JAB Code.",
  },
};
export const pathFor = (key) => (key ? key + "/" : "");
export function generatorLink(id, print = false) {
  const slug = Object.keys(pages).find(
    (k) => pages[k].id === id && (pages[k].output === "STL") === print,
  );
  return slug
    ? "./" + pathFor(slug)
    : "./#generate/" + id + (print ? "/stl" : "");
}
export function guide(key) {
  const p = pages[key];
  return (
    "<h2>" +
    p.guide +
    "</h2><p>" +
    p.body +
    "</p><p>" +
    p.tip +
    '</p><div class="related">' +
    Object.entries(pages)
      .filter(([slug]) => slug !== key)
      .map(
        ([slug, page]) =>
          '<a href="./' + pathFor(slug) + '">' + page.heading + "</a>",
      )
      .join("") +
    "</div>"
  );
}
