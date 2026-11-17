# Fixes before merging development into main

Based on the audit of development commit `fe12ed6` on 16 November 2026.

## Victor Obiejesi

- [ ] Fix the product-details page overflowing sideways on mobile. Check the product image, specifications and saved-offers table at 375px and 600px widths, using both real images and placeholders.
- [ ] Fix the three frontend lint errors in `ProductImage.jsx` and `useFetch.js`. Both `npm run lint` and `npm run build` should pass.

## Luka Puskaric

- [ ] Make a failed import preserve the existing database. Read and validate the workbook, build a replacement database separately, then replace `rigradar.db` after the import succeeds. A failed import should return a failure exit status.
- [ ] Stop rejected spreadsheet rows from supplying specifications or images to accepted products. Select shared metadata from valid rows and test a rejected row that shares an ID with a valid product.

## Adam O'Neill

- [x] Check that extracted comparisons match the request. For example, “at least 12 GB” must become `>= 12`. The audit accepted `<= 12` and then recommended an 8 GB GPU.
- [x] Catch model responses that drop an explicit budget or supported specification before allowing the catalogue search to run.
- [x] Check mandatory requirements versus preferences, negation, the part the user wants to buy and budget units. Cover the reproduced cases where a requirement became optional, an owned motherboard became the requested product and a GB value became a euro budget.
- [x] Add regression tests through the normal recommendation flow for these failures. Include products that would incorrectly pass the faulty criteria.

## Jakub Orlowski

- [ ] After Victor fixes lint, remove `continue-on-error` from the frontend lint step and confirm that a lint failure makes CI fail.
- [ ] Run the final checks against the development commit containing the fixes. Run Core and AI tests with coverage, the data tests, common database searches, frontend lint/build and the browser checks. Confirm the mobile overflow and reproduced importer/AI failures are resolved, then attach the results and the CI run to the development-to-main pull request.
