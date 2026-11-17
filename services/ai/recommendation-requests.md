# Example recommendation requests

[SCRUM-36](https://rigradar.atlassian.net/browse/SCRUM-36) · Adam O’Neill

I’ve picked a mix of things people might actually type. The first few cover the parts in our [scope](recommendation-scope.md). The rest cover requests that are vague or that we can’t answer from the catalogue.

| ID | What someone might type | What it covers |
| --- | --- | --- |
| R01 | “I already have an AM5 motherboard. What’s the cheapest processor I can get for it?” | CPU socket and cheapest option |
| R02 | “I’m looking for a graphics card with at least 12 GB of VRAM for under €500.” | GPU memory requirement and a price strictly below the budget |
| R03 | “Can you find me an AM5 motherboard for up to €180?” | Motherboard socket and a budget that includes €180 |
| R04 | “I need a 32 GB RAM kit and I’d like to stay under €120.” | Total kit capacity and budget |
| R05 | “I need a power supply under €100. I’d prefer 750 W or more if there’s one in budget.” | Budget and a wattage preference |
| R06 | “I need more memory for my PC. What should I buy?” | Unclear what kind of memory they mean |
| R07 | “I want something fast for video editing. What would you get?” | Unclear which part or spec matters |
| R08 | “What’s the best-rated CPU I can get for under €200?” | Ratings request |
| R09 | “Can you find me a graphics card for €150 or less?” | Inclusive budget and catalogue-dependent matches or no-match |
| R10 | “I need a 1 TB SSD for under €80.” | A part we don’t cover |

The original R09 expectation used a spreadsheet where the cheapest GPU was €209. The expanded catalogue has lower saved offers, and eligibility also depends on their status and check date. Use the current catalogue to determine the result and a controlled test dataset for a guaranteed no-match case.
