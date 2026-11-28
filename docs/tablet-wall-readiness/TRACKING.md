# Delivery tracking

The [consolidated roadmap](ROADMAP.md) is the acceptance contract. GitHub issues
track delivery; this table links the two. An issue remains open until its
acceptance checks have evidence. A passing software test does not close a
real-tablet acceptance requirement.

[PR #21](https://github.com/spicyneutrino/tablet-wall-ai/pull/21) merged
the readiness implementation. [PR #33](https://github.com/spicyneutrino/tablet-wall-ai/pull/33)
merged the current operator workspace at `/controller/app/`. Software
acceptance passed. Real-tablet acceptance remains open.

| Issue | Work |
| --- | --- |
| [#7](https://github.com/spicyneutrino/tablet-wall-ai/issues/7) | Programme and integrated acceptance |
| [#8](https://github.com/spicyneutrino/tablet-wall-ai/issues/8) | Protocol 3 image capabilities |
| [#9](https://github.com/spicyneutrino/tablet-wall-ai/issues/9) | Diagnostics admission and tablet sign-in routes |
| [#10](https://github.com/spicyneutrino/tablet-wall-ai/issues/10) | Authoritative state and physical still-image controls |
| [#11](https://github.com/spicyneutrino/tablet-wall-ai/issues/11) | Whole-image fit and crop preview |
| [#12](https://github.com/spicyneutrino/tablet-wall-ai/issues/12) | Image render reports and recovery |
| [#13](https://github.com/spicyneutrino/tablet-wall-ai/issues/13) | Identity lifecycle and saved-layout repair |
| [#14](https://github.com/spicyneutrino/tablet-wall-ai/issues/14) | Atomic 2×2 and 1×4 arrangements |
| [#15](https://github.com/spicyneutrino/tablet-wall-ai/issues/15) | Calibration trust and diagnostic grid |
| [#16](https://github.com/spicyneutrino/tablet-wall-ai/issues/16) | Optional approved joining and revocation |
| [#17](https://github.com/spicyneutrino/tablet-wall-ai/issues/17) | Readiness and operations |
| [#18](https://github.com/spicyneutrino/tablet-wall-ai/issues/18) | Integrated desktop and mobile acceptance |
| [#19](https://github.com/spicyneutrino/tablet-wall-ai/issues/19) | Real-tablet acceptance evidence |
| [#20](https://github.com/spicyneutrino/tablet-wall-ai/issues/20) | Measured efficiency baseline |

Implementation uses isolated worker branches. The integration branch is
`work/tablet-wall-readiness`. Each accepted unit needs an inspected diff,
appropriate executable checks, and a decision-log entry. Interface changes also
need rendered desktop and mobile checks. Review snapshots preserve the original
assessments; their recommendations are proposals until the roadmap accepts them.

All runtime checks use temporary data and private browser sessions. The live wall
database, asset library, hotspot, and firewall are outside this implementation run.

See [DECISIONS.tsv](DECISIONS.tsv) for integration decisions, and
[QA-BASELINE.md](QA-BASELINE.md) for the initial rendered-app evidence.

## Preflight for the supervised tablet trial

On 2026-11-27, the working tree based on `87843d6` passed 1,874 Python tests,
303 controller unit tests, 279 Chromium end-to-end tests, and 91 WebKit
end-to-end tests. WebKit skipped touch injection and Chromium screenshot
comparisons. The extended browser runner passed 131 checks, the eight-client
120-second soak passed 22 checks, and the simulated tablet repainted in all
20 outage trials. Backup and restore replay passed 41 checks.

The controller build reproduced byte for byte. The tested entry bundle was
`index-BGF5WpMB.js` with SHA-256
`0af475a89ef068f53c97b811a047ce3f5103a6e3ae226d43a11b947196259c31`.
The tested working tree included uncommitted changes. Record the exact build
and checkout used for the trial in the
[trial record](TWR-17-TRIAL-RECORD.template.json).

The software results support a supervised trial on a restored copy.
[The real-tablet checklist](HARDWARE-ACCEPTANCE.md) begins with the previously
blank iPad. The simulated outage and soak results leave the physical criteria
open.

### Battery, recovery and origin-fence update

The uncommitted working tree based on `87843d6` then added runtime-only battery
telemetry, a session-scoped restore-previous-content action, and the optional
`TABLET_WALL_TABLET_ORIGIN` device-socket fence. On 2026-11-27 this tree passed
1,929 Python tests, 318 controller unit tests, and 282 Chromium end-to-end
tests across the phone, tablet and desktop projects. Ruff, mypy, ESLint and
`tsc` pass. The battery e2e was rerun after the final server and client fixes.
The controller build reproduced byte for byte: entry bundle
`index-ChEzrvG1.js` (SHA-256
`cb76bd3259fc683c6c4e5bef0d9157e86c2002288b3f114df2633508c3d63e50`) and
stylesheet `style-DZIJI9A6.css` (SHA-256
`2ca76d26e82e4f4aed9ab04aefea506672ab78bea2c6c525eee8495a82f2b651`).

Battery telemetry is advisory and is not a TWR-17 gate. The plain-HTTP hotspot
trial and iPad Safari are expected to show no observation; record that rather
than inventing a value. WebKit end-to-end checks were not rerun for this
update; the last WebKit result remains the 91-test preflight above.

### HTTPS ingress and recovery update

The same uncommitted tree then added the trusted-hotspot `--https` profile,
previous-content reload persistence, and header problem ranking. On
2026-11-27 it passed 1,937 Python tests, 323 controller unit tests, and 282
Chromium end-to-end tests across the phone, tablet and desktop projects. Ruff,
mypy (47 files), ESLint and `tsc` pass. The controller build reproduced byte
for byte: entry bundle `index-BQTyKeH3.js` (SHA-256
`62eb2d6dd39f230fe89faafa27f355f54065134db80410e4b9baba0e9903140a`) and
stylesheet `style-DZIJI9A6.css` (SHA-256
`2ca76d26e82e4f4aed9ab04aefea506672ab78bea2c6c525eee8495a82f2b651`).

The `--https` mode is a single tablet-only Caddy site with Caddy's local CA;
the operator stays on loopback HTTP. Startup verifies the chain and IP SAN,
every same-origin client asset parsed from `index.html`, the redirect,
registration, operator-route denial and the WebSocket upgrade, and rejects a
plaintext client response on the TLS port. The launcher copies only the public
CA to `<data-dir>/caddy-root.crt` and prints its standard DER SHA-256
fingerprint (matching OpenSSL). The real-Caddy launcher test covers first-run
CA creation, a second launch with the same CA fingerprint, a changed hotspot
IP with the same CA and a new IP SAN, a fresh Caddy data directory producing a
new visible fingerprint, strict verification, HTTPS operator uploads, the
copied certificate and firewall recovery. The previous-content conflict path
is covered from a layout-only 412 through rebuild/keep-mine to a fresh explicit
Show; remote content changes keep the point visible but mark it stale and
non-actionable, and generation changes clear it. `--http` remains the legacy
fallback, and the separate authenticated two-origin reference is unchanged.

The native WebKit launch was blocked on this Bluefin host by missing Ubuntu
24.04 sonames (`libvpx.so.9` and the WPE/GTK dependency set). A supplementary
run copied Playwright's WPE bundle to a private directory and added the
genuine Ubuntu 24.04 `libvpx9` library to `minibrowser-wpe/sys/lib`; the three
affected specs passed 3/3 (playwright WebKit/WPE 2.51.1): battery telemetry,
the Direction C shell state/a11y suite, and X4 at 200% text. This is
supplementary Linux WebKit evidence, not branded Safari, iPad, or a physical
trust/wake-lock gate. The 91-test WebKit preflight above remains the broader
suite evidence. Battery and wake lock remain advisory browser capabilities and
physical-device observations, not software acceptance claims.

## Final software acceptance

The final independent review **passed frozen `29148ec`**. TWR-01 through
TWR-14 and TWR-16 are Software complete under ROADMAP §2.2. TWR-15 is explicitly
deferred for trusted profile A. TWR-17 and programme issue #7 remain open for
real-tablet acceptance. Software delivery issues close on their own recorded
acceptance; those closures do not mean the branch is merged or hardware passed.

The full Python checkpoint passed 1,782 tests. All 18 Node suites, production
Ruff and mypy for 47 files pass. The fresh independent feature run passed
183 checks, zero failures and zero findings, plus 192 focused Python tests.
Prior desktop-led and phone-led journeys each passed 106 checks. Strict
accessibility acceptance passed 82/82; its independent review also passed
23 supplemental browser edge cases. Original failures and their corrections
remain in the records.

See [final independent review](reviews/FINAL-SOFTWARE-REVIEW.md),
[feature acceptance](FEATURE-ACCEPTANCE.md),
[accessibility acceptance](ACCESSIBILITY-ACCEPTANCE.md), and
[VERIFICATION.md](VERIFICATION.md) for commands, source identities and limits.
The efficiency baseline remains pinned to `8c3356a`; no optimisation was applied.
The restart feature runner's network filter is broad, so it is not the clean
network gate. The earlier clean browser and strict accessibility runs provide
that separate evidence.

Durable local evidence is under
`/var/home/oak/.local/share/tablet-wall-ai/readiness-program/`. The frozen final
review is copied to `final-evidence/independent-29148ec/`. The original audit
is retained in `reviews/acceptance-audit-0529eaa.md` there. Its proposed hardware
prerequisite for *software* completion is rejected under ROADMAP §2.2.

The overall milestone remains open. Follow [HARDWARE-ACCEPTANCE.md](HARDWARE-ACCEPTANCE.md)
for measured 2×2/1×4, seams, rotation, OS sleep/Wi-Fi recovery, host restart and
powered-soak evidence. No new measurement request is a prerequisite to that
trial. Pairing is not implemented; shared/untrusted-network use is unsupported.
Video remains experimental. The live wall, hotspot, firewall and service were
untouched.
