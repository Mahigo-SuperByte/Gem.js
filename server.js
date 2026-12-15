import express from "express";
import cors from "cors";
import * as cheerio from "cheerio";

const app = express();
app.use(cors());

const cache = new Map();

const FETCH_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9"
};

app.get("/", (req, res) => {
  res.json({
    status: "online",
    usage: {
      json: "/api/gemstone/:gemstone_value",
      csv: "/api/gemstone/:gemstone_value?format=csv"
    },
    examples: [
      "/api/gemstone/ruby",
      "/api/gemstones/ruby",
      "/api/gemstone/emerald?format=csv"
    ]
  });
});

app.get(["/api/gemstone/:gemstone_value", "/api/gemstones/:gemstone_value"], async (req, res) => {
  const slug = req.params.gemstone_value.toLowerCase().trim();
  const format = (req.query.format || "json").toLowerCase();
  const encodedSlug = encodeURIComponent(slug);

  const candidateUrls = [
    "https://www.gemsociety.org/article/" + encodedSlug + "-jewelry-and-gemstone-information/",
    "https://www.gemsociety.org/article/" + encodedSlug + "/"
  ];

  try {
    let gemData = cache.get(slug);

    if (!gemData) {
      let html = null;
      let usedUrl = null;
      let lastStatus = 404;

      for (const url of candidateUrls) {
        const response = await fetch(url, { headers: FETCH_HEADERS });
        lastStatus = response.status;
        if (response.ok) {
          html = await response.text();
          usedUrl = url;
          break;
        }
      }

      if (!html) {
        return res.status(lastStatus).json({
          error: `Could not fetch gemstone '${slug}'`,
          attemptedUrls: candidateUrls
        });
      }

      const $ = cheerio.load(html);

      gemData = {
        slug,
        name: $("h1").first().text().trim() || slug,
        sourceUrl: usedUrl
      };

      // 1. Parse HTML tables (Gemology specs)
      $("table tr").each((_, row) => {
        const cells = $(row).find("th, td");
        if (cells.length >= 2) {
          const key = $(cells[0]).text().replace(/\s+/g, " ").trim().replace(/:$/, "");
          const val = $(cells[1]).text().replace(/\s+/g, " ").trim();
          if (key && val) gemData[key] = val;
        }
      });

      // 2. Fallback: Parse bold/strong key-value paragraphs or lists
      $("p, li").each((_, el) => {
        const strong = $(el).find("strong, b").first();
        if (strong.length) {
          const rawKey = strong.text().trim();
          if (rawKey.endsWith(":")) {
            const key = rawKey.slice(0, -1).trim();
            const fullText = $(el).text().replace(/\s+/g, " ").trim();
            const val = fullText.slice(rawKey.length).trim();
            if (key && val && !gemData[key]) {
              gemData[key] = val;
            }
          }
        }
      });

      cache.set(slug, gemData);
    }

    if (format === "csv") {
      const keys = Object.keys(gemData);
      const headerRow = keys.map(k => `"${k.replace(/"/g, '""')}"`).join(",");
      const valueRow = keys.map(k => `"${String(gemData[k]).replace(/"/g, '""')}"`).join(",");

      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `inline; filename="${slug}.csv"`);
      return res.send(`${headerRow}\n${valueRow}`);
    }

    return res.json(gemData);
  } catch (err) {
    return res.status(500).json({
      error: "Failed to parse gemstone data",
      details: err.cause?.message || err.message
    });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Gemstone API live on port ${PORT}`));
