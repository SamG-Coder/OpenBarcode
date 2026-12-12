import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { pages, origin, pathFor, guide, generatorLink } from "../web/pages.js";
import { formats, initSync } from "../dist/openbarcode.js";

const escape = (s) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
const toolsForBusiness = (key) => ["stocktake", "labels"].includes(key);
function head(key, p) {
  const url = origin + pathFor(key);
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": origin + "#website",
        name: "OpenBarcode",
        url: origin,
      },
      {
        "@type": key === "formats" ? "CollectionPage" : "WebPage",
        name: p.heading,
        description: p.description,
        url,
        isPartOf: { "@id": origin + "#website" },
        ...(key !== "formats"
          ? {
              mainEntity: {
                "@type": "WebApplication",
                name: "OpenBarcode " + p.heading,
                description: p.description,
                url,
                applicationCategory: toolsForBusiness(key)
                  ? "BusinessApplication"
                  : "UtilitiesApplication",
                operatingSystem: "Any",
                browserRequirements: "JavaScript and WebAssembly",
                isAccessibleForFree: true,
              },
            }
          : {}),
      },
      ...(key
        ? [
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                {
                  "@type": "ListItem",
                  position: 1,
                  name: "OpenBarcode",
                  item: origin,
                },
                {
                  "@type": "ListItem",
                  position: 2,
                  name: p.heading,
                  item: url,
                },
              ],
            },
          ]
        : []),
    ],
  };
  const social = {
    "og:title": p.title,
    "og:description": p.description,
    "og:url": url,
    "og:type": "website",
    "og:site_name": "OpenBarcode",
    "og:image": origin + "preview.png",
    "og:image:alt":
      "OpenBarcode barcode generator, scanner and stocktake tools",
    "og:image:width": "1200",
    "og:image:height": "630",
    "twitter:card": "summary_large_image",
    "twitter:title": p.title,
    "twitter:description": p.description,
    "twitter:image": origin + "preview.png",
  };
  return [
    '<base href="' + (key ? "../" : "./") + '">',
    "<title>" + escape(p.title) + "</title>",
    '<meta name="description" content="' + escape(p.description) + '">',
    '<link rel="canonical" href="' + url + '">',
    '<meta name="robots" content="index,follow,max-image-preview:large">',
    ...Object.entries(social).map(
      ([tag, v]) =>
        "<meta " +
        (tag.startsWith("og:") ? "property" : "name") +
        '="' +
        tag +
        '" content="' +
        escape(v) +
        '">',
    ),
    '<script type="application/ld+json">' +
      JSON.stringify(graph).replaceAll("<", "\\u003c") +
      "</script>",
  ].join("\n");
}
function catalog() {
  initSync({ module: readFileSync("dist/openbarcode_bg.wasm") });
  return JSON.parse(formats())
    .map((f) => {
      const href = generatorLink(f.id);
      return (
        '<a class="format" href="' +
        href +
        '"><strong>' +
        escape(f.name) +
        "</strong><small>" +
        escape(f.group) +
        '</small><div class="flags"><span>Generate</span><span>Read</span>' +
        (f.relief ? "<span>3D STL</span>" : "") +
        "</div></a>"
      );
    })
    .join("");
}
export function generatePages() {
  const template = readFileSync("web/index.html", "utf8");
  const tools = { stocktake: "stock", labels: "labels" };
  for (const [key, page] of Object.entries(pages)) {
    const section = ["formats", "scan", ...Object.keys(tools)].includes(key)
      ? key
      : "generate";
    let html = template
      .replace("<!-- metadata -->", head(key, page))
      .replace("<!-- guide -->", guide(key))
      .replace("<body>", '<body data-page="' + key + '">')
      .replace(
        'data-route="' + section + '"',
        'data-route="' + section + '" aria-current="page"',
      )
      .replace(
        '<h1 id="title">Barcode generator',
        '<h1 id="title">' + page.heading,
      );
    if (tools[section]) {
      const tool = tools[section];
      const stock = readFileSync("web/" + tool + "/page.html", "utf8");
      html = html
        .replace(
          /<main[\s\S]*$/u,
          stock +
            '\n<section class="wrap guide" id="guide">' +
            guide(key) +
            "</section>\n" +
            html.slice(html.indexOf("<footer"), html.indexOf("<dialog")) +
            "</body></html>",
        )
        .replace('src="./app.js"', 'src="./' + tool + '.js"')
        .replace(
          "</head>",
          '<link rel="stylesheet" href="./' + tool + '.css"></head>',
        );
    } else if (section !== "generate") {
      html = html
        .replace('<section id="generate"', '<section hidden id="generate"')
        .replace(
          new RegExp('(<section id="' + section + '"[^>]*?) hidden>'),
          "$1>",
        );
      if (key === "formats")
        html = html.replace(
          '<div id="library"></div>',
          '<div id="library">' + catalog() + "</div>",
        );
    }
    const dir = "dist/" + pathFor(key);
    mkdirSync(dir, { recursive: true });
    writeFileSync(dir + "index.html", html);
  }
  const urls = Object.keys(pages).map(
    (k) => "  <url><loc>" + origin + pathFor(k) + "</loc></url>",
  );
  writeFileSync(
    "dist/sitemap.xml",
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...urls,
      "</urlset>",
    ].join("\n"),
  );
  writeFileSync(
    "dist/robots.txt",
    "User-agent: *\nAllow: /OpenBarcode/\nSitemap: " + origin + "sitemap.xml\n",
  );
}
