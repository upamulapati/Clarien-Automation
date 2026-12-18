# Clarien-Automation — Project Notes

## Conventions

- **Suite runs**: always use `node scripts/runOrchestrator.js <suite>` for test-suite execution.
- **Report naming**: Allure PDF/HTML reports must be module-scoped only — `<suite>_report.pdf` / `.html`. Never derive report file names (or inject into report content) from runtime test data such as CIF IDs, account IDs, or transaction IDs.
- **Data**: specs must be Excel-data-driven (`data/test-data.xlsx` per-product sheets); no hardcoded input values in specs. Multi-instance steps select rows via FlowConfig `dataRowId`; per-instance outputs chain through `state[<suite>].instances[<id>]` in `data/shared-state.json`.
- **Evidence**: every screen gets before/after `captureEvidence` screenshots attached to the Allure result so the PDF shows all screens.
