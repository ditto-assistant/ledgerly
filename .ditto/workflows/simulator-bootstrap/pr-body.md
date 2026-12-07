<!-- Filled in by step 8 of the simulator-bootstrap plan. -->
Adds a deterministic Ditto simulator under `.ditto/simulator/`: the app runs on
fictional fixtures behind its own API seam, with no backend, database,
accounts or network.

## Run it

```bash
{{build_command}}
{{serve_command}}
```

Ready at `{{ready_url}}`. Scenarios: {{scenarios}}.

## Screenshots

{{screenshot_grid}}

## Coverage

{{coverage_table}}

### Allow-listed operations

{{allowlist}}

## Seams

{{seam_table}}

## Gates

| Gate | Result |
|---|---|
{{gate_rows}}

## Flags

{{flag_table}}
