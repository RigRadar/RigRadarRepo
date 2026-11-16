# Expected outcomes for the recommendation requests

[SCRUM-37](https://rigradar.atlassian.net/browse/SCRUM-37) · Adam O’Neill

Here’s what I’d expect the system to pick up from each of the [10 requests](recommendation-requests.md). A requirement has to be met. A preference affects what comes first.

| Request | Category | Budget | Requirements | Preferences | What I’d expect back |
| --- | --- | --- | --- | --- | --- |
| R01 · Cheapest processor for an AM5 board | CPU | None given | AM5 socket | Cheapest | Show AM5 processors, cheapest first. The motherboard is the part the user already has. |
| R02 · Graphics card with at least 12 GB | GPU | Under €500 | At least 12 GB of VRAM | None | Show matching cards below €500. Leave out cards with unknown VRAM. |
| R03 · AM5 motherboard | Motherboard | €180 or less | AM5 socket | None | Show matching boards. A board priced at exactly €180 counts. |
| R04 · 32 GB RAM kit | RAM | Under €120 | 32 GB total kit capacity | None | Show matching kits. Two 16 GB sticks count as 32 GB total. |
| R05 · Power supply, preferably 750 W or more | PSU | Under €100 | Stay within budget | 750 W or more | Put the units rated 750 W or higher first. Lower-wattage units can still appear if they’re within budget. Sort by price within each group. |
| R06 · “I need more memory” | Unclear | None given | None given | None clear | Ask whether they mean RAM, graphics memory or storage. |
| R07 · Something fast for video editing | Unclear | None given | None given | Good for video editing | Ask what part they want to upgrade or what spec they’re looking for. |
| R08 · Best-rated CPU | CPU | Under €200 | Stay within budget | Highest rating | Explain that ratings aren’t available in the current data model. Offer to sort by price or use a supported spec while keeping the budget. |
| R09 · Graphics card for €150 or less | GPU | €150 or less | Stay within budget | None | Return eligible saved GPU offers at €150 or less, cheapest first. If none are eligible, explain the no-match without increasing the budget. |
| R10 · 1 TB SSD | SSD (outside scope) | Under €80 | 1 TB capacity | None | Explain that SSDs are outside the first version’s supported categories. |

The [first-version scope](recommendation-scope.md) covers the shared rules. Use saved prices, sort by cheapest when no other preference is given, and ask a follow-up if the request is unclear.

AI-03's [recorded evaluation](recommendation-evaluation-results.json) distinguishes the catalogue's saved snapshot from current-date eligibility. It checks price freshness again, so an imported `live` label can expire. Controlled tests cover both matches and no-match outcomes independently of the catalogue's changing prices.
