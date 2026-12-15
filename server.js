import express from "express";
import cors from "cors";
import * as cheerio from "cheerio";

const app = express();
app.use(cors()); // Allows browser fetch() from any domain

const cache = new Map();

app.get("/api/gemstone/:gemstone_value", async (req, res) => {
  const slug = req.params.gemstone_value.toLowerCase().trim();
  const format = (req.query.format || "json").toLowerCase();
  const targetUrl = `https://gemsociety.org{encodeURIComponent(slug)}-jewelry-and-gemstone-information/`;

  try {
    let gemData = cache.get(slug);

    if (!gemData) {
      const response = await fetch(targetUrl, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; GemstoneAPI/1.0)" }
      });

      if (!response.ok) {
        return res.status(response.status).json({
          error: `Could not fetch gemstone '${slug}'`,
          attemptedUrl: targetUrl
        });
      }

      const html = await response.text();
      const $ = cheerio.load(html);

      gemData = {
        slug,
        name: $("h1").first().text().trim() || slug,
        sourceUrl: targetUrl
      };

      // 1. Parse standard HTML tables (Gemology specs)
      $("table tr").each((_, row) => {
        const cells = $(row).find("th, td");
        if (cells.length >= 2) {
          const key = $(cells[0]).text().replace(/\s+/g, " ").trim().replace(/:$/, "");
          const val = $(cells[1]).text().replace(/\s+/g, " ").trim();
          if (key && val) gemData[key] = val;
        }
      });

      // 2. Fallback: Parse bold/strong key-value paragraphs or lists if no table exists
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

    // Return as CSV if ?format=csv is requested
    if (format === "csv") {
      const keys = Object.keys(gemData);
      const headerRow = keys.map(k => `"${k.replace(/"/g, '""')}"`).join(",");
      const valueRow = keys.map(k => `"${String(gemData[k]).replace(/"/g, '""')}"`).join(",");

      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `inline; filename="${slug}.csv"`);
      return res.send(`${headerRow}\n${valueRow}`);
    }

    // Default: Return as JSON
    return res.json(gemData);
  } catch (err) {
    return res.status(500).json({ error: "Failed to parse gemstone data", details: err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Gemstone API live at http://localhost:${PORT}`));

