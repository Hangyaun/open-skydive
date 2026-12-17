# Bring a failure we can replay

A good first contribution is a tiny, deterministic case where the wrong target looks current. Try replacing a window with one that has the same title, moving a label within a quantization bin, or inserting a modal between observations.

1. Describe the intended outcome and the observation that would disprove it.
2. Use invented labels, logical timestamps and synthetic frames. Keep real screenshots, client data, tokens, private URLs and personal paths out of issues and pull requests.
3. Add a test under `tests/` and run `npm test`. For native changes run `npm run check:mac` on a Mac. Neither command needs desktop permissions.
4. Report both the failure and a nearby case that should still pass. Include dropped turns and time to completion when changing the scheduler.

Please preserve cancellation, explicit approval for actions and the single-press limit. For a potentially sensitive flaw, avoid posting live reproduction details in public.
