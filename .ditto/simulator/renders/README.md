# renders/ (vendored)

These files are `@heyditto/sim-renders` (`packages/sim-renders/src` in
ditto-app), copied as they are: static, fictional-data renders of
third-party pages (here, the hosted card checkout) that the simulator serves
at `/__ditto_sim/render/<kind>` instead of a hand-made stand-in.

Renders use neutral styling (no third-party names or marks), carry an
"Illustration" label, and load nothing from the network. See the package
README for parameters and brand rules.

To upgrade, replace this folder with the package's `src/` (minus tests). Do
not edit these files by hand; app-specific wiring lives in
`routes/payments.ts`.
