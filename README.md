# Tablet Wall

Build one display wall from tablets you already have. Open the tablet page on
each device, arrange the screens in the controller, and show one image across
the whole wall. The repository name, `tablet-wall-ai`, is historical. The app
uses no AI.

![The controller with four simulated tablets in Preview, showing one image across the wall](docs/images/controller-tablets.png)

A single FastAPI process on a laptop holds the wall. Tablets are plain browser
pages that connect over Wi-Fi, so an old iPad or Android tablet can join
without installing an app. The controller is a React app in a second browser
on the laptop. The server works out which part of the image each screen shows,
including the gaps left by bezels. See the [architecture](docs/ARCHITECTURE.md)
for how the pieces fit.

| Area | Status |
| --- | --- |
| Join tablets from a browser page, reconnect, and recover | Working |
| Arrange tablets with grid presets or by hand, then apply the layout | Working |
| Show one still image across the wall with Fit, Fill, position, scale, and rotation | Working |
| Save layouts and scenes, and manage an image library with uploads | Working |
| Measured layouts with model profiles, ruler calibration, bezels, and rotation | Working in software. Seam accuracy on a mixed-model wall is not yet measured on hardware. |
| Timed still playlists and H.264 video | Experimental |
| Approved joining and per-tablet revocation | Planned |

Still-image walls have run on physical iPads and Pixel C tablets. Some older
tablets freeze in an old browser and need a page refresh. Mixed-model seams,
video on the intended tablets, and unattended operation still need recorded
hardware trials. See the [project status](docs/PROJECT-STATUS.md).

## Run on this laptop

Install Python 3.13 or later and [uv](https://docs.astral.sh/uv/), then run:

```sh
uv sync
make dev
```

Open the [wall workspace](http://127.0.0.1:8000/controller/app/) and the
[tablet page](http://127.0.0.1:8000/client/) in separate tabs on the laptop.
The tablet page joins and appears in **Devices**. Use a separate browser profile
or private session to simulate a second tablet. Tabs on the same origin and
profile share one device identity. The [OpenAPI reference](http://127.0.0.1:8000/docs)
is available while the server runs.

## Connect real tablets

On Linux with NetworkManager, firewalld, and Caddy, enable the laptop's Wi-Fi
hotspot and connect the tablets to it. Stop the development server, then run:

```sh
make hotspot ARGS='--https'
```

The launcher prints the tablet URL, the public CA certificate location, and
its SHA-256 fingerprint. Install and fully trust the certificate on each
tablet, then open the printed URL. For a hotspot at `10.42.0.1`, the tablet
URL is typically `https://10.42.0.1:8080/client/`. The controller stays at
`http://127.0.0.1:8000/controller/app/` on the laptop. **Server → Joining**
shows the tablet URL and its QR code.

```mermaid
flowchart TD
    Operator["Controller<br/>Laptop browser"]
    Tablets["Tablet browsers<br/>One slice per screen"]
    Proxy["Caddy<br/>Hotspot listener"]
    App["FastAPI<br/>Wall state and media"]
    Data[("SQLite + image files")]

    Operator <-->|"Loopback HTTP"| App
    Tablets <-->|"Hotspot HTTPS"| Proxy
    Proxy <-->|"Tablet routes"| App
    App --- Data
```

The launcher stores wall data under `~/.local/share/tablet-wall-ai/` and launch
settings under `~/.config/tablet-wall-ai/`, or their XDG equivalents. A
change to the scheme, host, or port creates a new browser origin. Tablets on
the new origin register as new devices until you rebind their saved spots.

HTTPS enables requests for a screen wake lock and, where the browser supports
it, battery status. The trusted-hotspot profile exposes tablet routes on the
LAN and keeps operator routes on loopback. The QR code shares an address.
The deployment guide covers CA trust, the legacy HTTP option, origin changes,
and the authenticated two-origin setup. [Hotspot deployment](deploy/README.md)

## Arrange the wall and show an image

1. Switch Preview to **Tablets** and choose **New grid…**. Set **Tablet sizing**
   and tablet order, then select **Preview grid**. Check the preview and
   select **Apply layout**.
2. Switch Preview to **Content**. In **Images**, choose an image. Open
   **Fit and crop** to pick **Fill** or **Fit** and set the background. Use
   **Position image** in Preview to move, scale, or rotate a still image.
3. Select **Show on wall** when the preview is ready. Check **On wall** for
   the applied image and each tablet's current report.

```mermaid
flowchart TD
    LayoutDraft["Tablets layer<br/>Preview tablet positions"]
    ContentDraft["Content layer<br/>Preview the image"]
    LayoutDraft -->|"Apply layout"| Current["On wall<br/>Applied layout and content"]
    ContentDraft -->|"Show on wall"| Current
    Current --> Tablets["Tablets paint their slices"]
    Tablets -->|"Current paint reports"| Monitor["On wall status"]
```

Save arrangements in **Layouts** and content in **Saved**. A saved scene carries
the image settings. Recalling it keeps the current tablet arrangement.
Select a tablet on the **Tablets** board to rename, identify, measure, or
recover it. Open **Devices** in the header to review the fleet and assign models.
A browser can confirm a paint. Check the physical wall for alignment, brightness,
and visible seams. [Image-wall runbook](deploy/IMAGE-WALL-RUNBOOK.md) ·
[Wall sizing](docs/WALL-SIZING.md) · [Physical calibration](docs/PHYSICAL-CALIBRATION.md)

## Add and back up images

Create an `assets/` directory at the repository root and add top-level JPEG
or PNG files. Select **Refresh images** in the Library to find them.
Curated files have a 10 MiB and 12 megapixel limit. Use the same image bytes
to preserve references when moving or restoring the files.

To enable uploads for a hotspot session, run
`make hotspot ARGS='--https --operator-uploads'`. Upload through the Library
on the laptop. Outside the launcher, configure the admission mode and managed
media directory as described in the deployment guide. **Remove from library**
hides a still image from selection while retaining bytes for existing scenes,
playlists, and backups. [Media admission and storage](deploy/README.md) ·
[Backups and restore](deploy/OPERATIONS.md#backups)

## Develop and test

| Command | What it checks |
| --- | --- |
| `make test` | Python HTTP, WebSocket, and persistence tests, then tablet JavaScript tests |
| `make lint typecheck` | Ruff and mypy across production Python |
| `make coverage` | Python line and branch coverage with an 80% minimum |
| `make app-check` | Controller types, unit tests, and the committed frontend build |
| `make app-e2e` | Chromium phone, tablet, and desktop tests against the FastAPI-served app |
| `make sim` | An isolated 18-client simulation and simulator tests |

For frontend work, use the Node version pinned in
[.nvmrc](frontend/controller-app/.nvmrc). Install frontend dependencies and
Playwright's Chromium before running the browser suite:

```sh
cd frontend/controller-app
npm ci
npx playwright install chromium
```

Run `make app-e2e` from the repository root. For desktop WebKit, install
`webkit` with Playwright, then run `npx playwright test --project=webkit-desktop`
from `frontend/controller-app/` after building both frontend variants.
Browser tests use temporary data. For a manual test with existing data nearby,
set `TABLET_WALL_DB`, `TABLET_WALL_ASSET_DIR`, and `TABLET_WALL_MEDIA_DIR` to
disposable paths before starting the server. Run one worker per wall database.

| Where | What lives there |
| --- | --- |
| `main.py`, `tabletwall/` | API, persistence, geometry, media processing, and realtime state |
| `frontend/client/` | Tablet browser code |
| `frontend/controller-app/` | React controller source and browser tests |
| `frontend/controller/app/` | Committed controller build served by FastAPI |
| `deploy/` | Hotspot launcher, operations, kiosk, and backup tools |
| `tests/`, `simulator/` | Contract tests and simulated fleets |

## Screenshots

![The Devices page lists four simulated tablets and the three built-in model profiles](docs/images/controller-devices.png)

![The ruler check for a simulated Pixel C asks for two measured lengths](docs/images/controller-ruler.png)

These captures use simulated tablets and a sample image.

## Documentation

The [documentation index](docs/README.md) groups every guide by task. Start with
the [architecture overview](docs/ARCHITECTURE.md) and the
[field guide](docs/field-guide/GUIDE.md) for a source walkthrough. Use the
[realtime protocol](PROTOCOL.md) and [operator API](docs/OPERATOR-PROTOCOL.md)
for contracts, [authentication](docs/AUTH.md) for shared-network deployment,
and the [hardware validation kit](docs/validation/HARDWARE-VALIDATION.md) for
physical trials.
