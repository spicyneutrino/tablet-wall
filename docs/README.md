# Documentation

Start with the page that matches what you want to do. The sections run from the pages you read first to the project's working record.

## Start here

| Page | Read it to |
| --- | --- |
| [README](../README.md) | Run the app, connect tablets, and show an image. |
| [Architecture](ARCHITECTURE.md) | Understand how the server, controller, and tablets fit together, and why. |
| [Project status](PROJECT-STATUS.md) | See what works, what is experimental, and what is still open. |
| [Field guide](field-guide/GUIDE.md) | Walk through the source chapter by chapter. |

## Set up and operate

| Page | Read it to |
| --- | --- |
| [Hotspot deployment](../deploy/README.md) | Run tablets on the laptop's Wi-Fi hotspot with local HTTPS. |
| [Image-wall runbook](../deploy/IMAGE-WALL-RUNBOOK.md) | Run a supervised still-image session. |
| [Operations](../deploy/OPERATIONS.md) | Back up, restore, and monitor the wall. |
| [Kiosk setup](../deploy/KIOSK.md) | Keep a tablet in fullscreen. |
| [Wall sizing](WALL-SIZING.md) | Choose fixed bounds or fit-to-tablets sizing. |
| [Physical calibration](PHYSICAL-CALIBRATION.md) | Measure a tablet with a ruler and set its model profile. |
| [Authentication](AUTH.md) | Protect a shared-network deployment. |

## Reference

| Page | Read it to |
| --- | --- |
| [Realtime protocol](../PROTOCOL.md) | Look up the WebSocket frames and versions. |
| [Operator API](OPERATOR-PROTOCOL.md) | Look up the HTTP routes the controller uses. |
| [Codebase guide](CODEBASE_GUIDE.md) | Find the file that owns a responsibility. |
| [Runtime robustness](ROBUSTNESS.md) | Learn what survives a restart and what does not. |

## Test and validate

| Page | Read it to |
| --- | --- |
| [Real-tablet acceptance checklist](tablet-wall-readiness/HARDWARE-ACCEPTANCE.md) | Record a trial on the intended tablets. |
| [Hardware validation kit](validation/HARDWARE-VALIDATION.md) | Run the evidence procedures for video, trust, and soak tests. |
| [Verification record](tablet-wall-readiness/VERIFICATION.md) | See the software test results. |
| [Simulator](../simulator/README.md) | Run an 18-client simulated fleet. |

## Project history

These files record how the project was planned, built, and audited. They are kept for context. Read them after the pages above.

- [Delivery roadmap](tablet-wall-readiness/ROADMAP.md) and [tracking record](tablet-wall-readiness/TRACKING.md) for the still-image workflow.
- [Image-wall design record](tablet-wall-readiness/ARCHITECTURE.md) for the detailed contracts and the alternatives that were weighed.
- [Controller redesign](frontend-redesign/PLAN.md) and the [earlier controller design](design/controller-v2/README.md).
- [Audit decisions](../DECISIONS.md), [audit rounds](../AUDIT_ROUNDS.md), [audit report](../REPORT.md), and the [backlog](../BACKLOG.md).
- [October roadmap and planning notes](planning/tablet-wall-roadmap-2026-10-23/ROADMAP.md).
