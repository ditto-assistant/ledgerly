# Simulator repair

## Attempt 1

The coverage gate's draft-send flow timed out after 30 seconds waiting for the former `Send invoice` button. The timeout left the invoice-send and manual-payment routes unexercised.

The coverage flow now opens `Actions` and selects `Email to client`. The targeted rerun exercised both routes with zero unhandled requests, blocked requests, or outbound connections. All seven simulator drift gates passed on the subsequent full rerun.
