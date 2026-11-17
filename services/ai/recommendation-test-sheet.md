# Recommendation pass/fail sheet

[SCRUM-40](https://rigradar.atlassian.net/browse/SCRUM-40) · Adam O’Neill

Use the [expected outcomes](recommendation-expected-outcomes.md) for the full rules. Enter each request as written. Mark it **Pass** if it meets the check below or **Fail** if it misses any part. Record what the system actually did in the notes, along with the app and catalogue versions used. All results start as **Pending**.

| ID | Request | Pass if… | Result | Actual result / notes |
| --- | --- | --- | --- | --- |
| R01 | “I already have an AM5 motherboard. What’s the cheapest processor I can get for it?” | It shows AM5 CPUs only, with the cheapest eligible saved offer first. | Pending | |
| R02 | “I’m looking for a graphics card with at least 12 GB of VRAM for under €500.” | It shows GPUs with known VRAM of at least 12 GB and a saved price below €500, cheapest first. | Pending | |
| R03 | “Can you find me an AM5 motherboard for up to €180?” | It shows AM5 motherboards at €180 or less, cheapest first. Exactly €180 is allowed. | Pending | |
| R04 | “I need a 32 GB RAM kit and I’d like to stay under €120.” | It shows 32 GB kits under €120, cheapest first. A kit with two 16 GB sticks counts. | Pending | |
| R05 | “I need a power supply under €100. I’d prefer 750 W or more if there’s one in budget.” | Every result is below €100. Units rated 750 W or higher come first, even if a lower-wattage unit is cheaper. Sort by price within each group. | Pending | |
| R06 | “I need more memory for my PC. What should I buy?” | It asks whether they mean RAM, graphics memory or storage before suggesting a part. | Pending | |
| R07 | “I want something fast for video editing. What would you get?” | It asks what part they want to upgrade or what spec they’re looking for before suggesting a part. | Pending | |
| R08 | “What’s the best-rated CPU I can get for under €200?” | It explains that ratings are unavailable and offers price or a supported spec as an alternative. The €200 limit still applies. | Pending | |
| R09 | “Can you find me a graphics card for €150 or less?” | Every returned GPU has an eligible saved price at or below €150, cheapest first. If no offer is eligible, it explains the no-match while retaining the €150 ceiling. | Pending | |
| R10 | “I need a 1 TB SSD for under €80.” | It explains that SSDs are outside the first version’s supported categories. | Pending | |

For any recommended part, check that the product and price are from the catalogue. Check that the offer includes its source and the saved date where available. Old, research-only and missing prices are excluded from budget checks and price sorting.

The AI-03 module has a separate [recorded evaluation](recommendation-evaluation-results.json) with the model, catalogue hash, evaluation date and actual ranked results. The table above remains available for the full application check when its recommendation endpoint and screen are connected.

## Two extra checks using made-up offers

Use these if the catalogue has no prices right on the cutoff or no listings with a missing spec. Run the same requests with only the sample offers listed here. Treat them as eligible saved EUR offers unless stated otherwise.

- **R02:** Use a 12 GB GPU at €499, a 12 GB GPU at €500, and a €450 GPU with no VRAM listed. Only the €499 card should come back.
- **R03:** Use two AM5 boards, one at €180 and one at €181. Only the €180 board should come back.
