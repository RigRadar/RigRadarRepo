# What the first version should recommend

[SCRUM-35](https://rigradar.atlassian.net/browse/SCRUM-35) · Adam O’Neill

I’d start with one part at a time. I checked the catalogue and found 94 listings for 77 distinct parts. These are the five categories we have and the specs I’d use for each one.

| Part | What someone can ask for |
| --- | --- |
| CPU | A processor with a particular socket, like AM5 |
| GPU | A graphics card with at least 12 GB of VRAM |
| Motherboard | A board with a particular socket, like LGA 1700 |
| RAM | A kit with at least 32 GB in total |
| PSU | A power supply rated for at least 750 W |

Every listing has the relevant spec in its description. If a future listing is missing that detail, we can’t say it meets the requirement. If someone just says “memory” and it’s unclear what they mean, ask them. For things like SSDs or full builds, explain which parts we cover.

## How I’d handle requests

- **Budget.** “Up to €400” includes €400. “Under €400” means it has to be cheaper. If someone says “around €400” and we need a firm limit, ask what they’re willing to spend.
- **Requirements and preferences.** “At least 12 GB” rules out anything below that or with unknown VRAM. “I’d prefer 12 GB” puts those cards first, with other eligible cards still available. Within each group, show the cheapest first. If there’s no preference, sort by price.
- **Prices.** Use the cheapest eligible saved EUR offer for each part and show its source and recorded date where available. DAT-03 calls eligible offers `live`, but the import time alone can’t tell us when a retailer’s price was checked. Keep old, research-only and missing prices out of budget checks and sorting.
- **Ratings and performance.** The spreadsheet has ratings, but the newer DAT-03 tables don’t store them. If someone asks for “best rated,” explain that and offer price or a supported spec instead. For “good for gaming,” ask what part they need or what spec they’re looking for. We don’t have benchmark, stock or shipping data to back up those claims.

If a request is unclear or contradicts itself, ask a follow-up. If the request is clear and nothing fits, say which requirement ruled out the options. Let the user decide whether to relax it.
