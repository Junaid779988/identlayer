# Screens without a 1440 file of their own

Every screen here is saved at 390 and 1440 (device scale factor 2), except two that show a phone-only layout. Their desktop counterpart is another file in this folder: `decision-1440.png` is shot by `e2e/console-views.spec.ts` (`CONSOLE_VIEWS_SHOTS=1`), in the same run as both phone screens; `queue-dense-1440.png` by `e2e/console-dense.spec.ts` (`CONSOLE_SHOTS=1`), on the same page, `/console/queue` in dense mode, signed in as the same officer.

| Phone screen | What it shows | The 1440 counterpart |
|---|---|---|
| `decision-parties-390.png` | The officer's deal page scrolled to the party cards, which stack one under the other on a phone. | `decision-1440.png`: the same page as a full-page shot, where the party cards sit in the main column with the file record beside them, both in the first screen. |
| `dense-more-columns-390.png` | The queue in dense mode on a phone, with "Scroll sideways for more columns" under a table that is wider than the screen. | `queue-dense-1440.png`: the same table at 1440, where every column fits, so there is no hint to show. |
