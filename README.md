# RigRadarRepo

\## RigRadar - Data Ingestion \& Pipeline (Sprint 1: DAT-01)



This module handles the data ingestion pipeline for RigRadar, transforming raw multi-store PC component catalogues into a local, high-performance SQLite database (rigradar.db) to power real-time price comparisons.



\---



\## Repository Structure



\* pc\_parts\_multistore\_cork.xlsx - Master multi-store catalogue containing 94 entries (75+ unique PC components across multiple retailers like MemoryC, Amazon, and Caseking with image URLs and store links).

\* import\_catalogue.py - Automated Python ingestion script that validates records, creates the SQLite schema, and populates the database.

\* .gitignore - Ignores transient local build artifacts (such as rigradar.db and Python caches).



\---



\## Prerequisites



Ensure you have Python 3.x installed along with the required libraries for spreadsheet and database management:



```bash

pip install pandas openpyxl

