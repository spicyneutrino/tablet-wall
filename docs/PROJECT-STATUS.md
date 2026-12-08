# Project status

Tablet Wall's still-image workflow is ready for a supervised trial. You can
join tablets, build a logical or measured arrangement, position one image
across the wall, and recover saved content and layouts. The operator has
reported image demonstrations in 2 × 2 and 1 × 4 arrangements.

## What works in software

| Area | Current behavior |
| --- | --- |
| Arrange tablets | Preview grids and manual positions, then apply the layout. Measured slots pin the display profile and calibration they use. |
| Show a still image | Pick Fill or Fit, or enter a position and rotation. The Content layer previews against the applied wall. Publish the image separately from tablet positions. |
| Diagnose a display | Review connection, calibration, and current paint reports. Send Identify, Retry image, or Reconnect when the tablet supports the action. |
| Manage the fleet | View online and offline tablets, browser battery readings, and supported model profiles. Save an explicit model choice or choose manual measurements. |
| Manage content | Save scenes and arrangements independently. Hide an image from the Library while keeping its bytes for existing references. Reupload a managed image to return it to the Library. |
| Deploy and recover | Start the tablet-only HTTPS listener with the laptop hotspot. Back up and restore the wall using a separate data directory and verify the restore before cutover. |
| Try playlists | The experimental playback path supports stills and H.264 MP4 with hard cuts, pause and resume, and recovery reports. |

## Work still open

| Priority | What remains |
| --- | --- |
| Next field test | Run the supervised still-image trial on the intended tablets. Record CA installation and origin rebinding, 2 × 2 and 1 × 4 recovery, rotation and mixed-model seams, Wi-Fi loss, sleep and return, and powered soak. [Real-tablet checklist](tablet-wall-readiness/HARDWARE-ACCEPTANCE.md) · [Tracking issue](https://github.com/spicyneutrino/tablet-wall-ai/issues/19) |
| Older tablet freezes | On some older tablets, the old operating system and browser freeze and the page needs a refresh. No permanent fix is verified. Record which model and browser version freeze during the supervised trial. |
| Video and unattended operation | Collect the signed evidence for tablet video decode and suspend, Safari, optical timing, kiosk operation, and sustained soak. The validation kit lists the remaining hardware and deployment gates. [Hardware validation](validation/HARDWARE-VALIDATION.md) |
| Enrollment | Decide how the operator approves, replaces, and revokes a tablet. The trusted-hotspot QR supplies the join address. [Approved joining and revocation](https://github.com/spicyneutrino/tablet-wall-ai/issues/16) |
| Development dependencies | Recheck the Windows `cross-spawn` and lint-tool advisories once patched releases meet the repository's 14-day minimum release age. The production npm audit reported zero advisories. [Verification record](tablet-wall-readiness/TRACKING.md#layout-and-image-placement-preflight) |
| Optional operator features | Roster search, layout comparison, event history, and scheduled scenes are backlog items. [Audit backlog](../BACKLOG.md#optional-polish) |

Built-in model profiles are approximate. Verify the tablet model and use the
ruler and calibration procedures before measuring physical seams. A current
paint report confirms a browser draw. Camera and ruler evidence establish
what is visible on the assembled wall. [Physical calibration](PHYSICAL-CALIBRATION.md)

## Verification records

Use the [developer checks](../README.md#develop-and-test) to retest the current
checkout. The [delivery tracking record](tablet-wall-readiness/TRACKING.md)
lists the software test results and the artifact used in each preflight.
