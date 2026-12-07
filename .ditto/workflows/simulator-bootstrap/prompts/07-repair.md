# Step 7: repair loop

Read `report/gates.json` and each failing gate's output. For each failure:

1. Reproduce it with the single gate command.
2. Find the cause in the simulator: a fixture that fails a schema, a missing
   route, an unseeded source of randomness, a clock read that bypasses the
   simulator clock, an animation still running at capture, a font that loads
   late, a request to a host outside the allow-list, a flag the simulator
   does not know (`flags`: add it to `fixtures/flags.json` with its value in
   every scenario; remove extra keys), a consumed server event with no
   scripted stream or `emit` path (`streams`: add one that publishes it).
3. Fix the simulator. Never loosen the app's schemas, never edit the app's
   tests to pass, and never widen `allow_hosts` to hide a leak. Change app
   code only to fix a real bug, and call it out in the PR body.
4. Re-run the gate, then all gates.

Allow-list an operation only when it cannot be reached inside the simulator
(for example an inbound third-party webhook) and give the reason.

Stop after `[repair] max_attempts` attempts. Record each attempt (gate, cause,
fix) in `report/repairs.md`.
