# Architecture

Tablet Wall runs one Python process on a laptop. Tablets open a plain web page and hold one WebSocket each. The operator controls the wall from a React app in a second browser. This page explains how the pieces fit and why they are shaped this way. For commands, see the [README](../README.md). For a source walkthrough, read the [field guide](field-guide/GUIDE.md).

## System overview

```mermaid
flowchart LR
    subgraph Laptop
        Controller["Controller app<br/>React and TypeScript"]
        Caddy["Caddy<br/>tablet-only listener"]
        App["FastAPI process<br/>wall state, media, WebSockets"]
        Store[("SQLite file<br/>and image files")]
    end
    Tablets["Tablet browsers<br/>plain HTML, CSS, JavaScript"]

    Controller <-->|"HTTP and controller socket<br/>loopback"| App
    Tablets <-->|"HTTPS and device socket<br/>hotspot"| Caddy
    Caddy <-->|"allowed tablet routes"| App
    App --- Store
```

| Part | Where it lives | Job |
| --- | --- | --- |
| Server | `main.py`, `tabletwall/` | Owns the wall, the roster, geometry, media, and persistence. |
| Tablet client | `frontend/client/` | Registers, draws its slice of the image, and reports what it drew. |
| Controller app | `frontend/controller-app/` | Edits layouts and content, measures tablets, and shows status. |
| Hotspot launcher | `deploy/` | Starts the server and a tablet-only HTTPS listener on the laptop's hotspot. |

The tablet page uses no framework because the tablets are old. A browser on an older iPad, such as one running iOS 12, cannot be expected to run a modern bundle. The controller runs on the laptop in a current browser, so it uses React and TypeScript. The server serves the committed controller build at `/controller/app/`.

## Four terms

The code and the docs use these words with one meaning each.

| Term | Meaning |
| --- | --- |
| Wall | The whole presentation: a layout, a scene, a revision, and a generation. |
| Layout | Where the tablets are. A logical layout uses abstract wall units. A physical layout uses millimetres and measured screen profiles. |
| Scene | What to show: a color, a calibration pattern, or an image. |
| Slot | One tablet's place in a physical layout. |

Layout and scene change independently. You can show a new image on the same arrangement, or rearrange the tablets under the same image. The controller reflects this with two layers, **Tablets** and **Content**, and two actions, **Apply layout** and **Show on wall**.

## How a change reaches the screens

```mermaid
sequenceDiagram
    participant C as Controller
    participant S as Server
    participant D as SQLite
    participant T as Tablet

    C->>S: PUT /api/v3/scene (If-Match)
    S->>D: Commit the new scene
    S->>S: Replace the live wall
    S-->>C: Updated config and ETag
    S->>T: render frame (image URL, slice, token)
    T->>S: GET the image over HTTP(S)
    T->>T: Draw the slice, then confirm a paint
    T->>S: render_ack (token, status)
    S-->>C: Device status update
```

Three rules shape this path.

- **The server commits before it notifies.** The server writes the change to SQLite, then replaces the live wall, then broadcasts. A failed write leaves the live wall unchanged, and a failed broadcast cannot undo a committed change.
- **Writes carry an ETag.** The v3 layout and scene routes require `If-Match`. A missing header returns 428 and a stale one returns 412. The controller keeps its draft after a conflict, so a second operator cannot silently overwrite it.
- **The server confirms nothing the tablet has not proved.** Each render frame carries a token. A tablet reports `displayed` only after it draws the image and a following animation frame still owns that token. An open socket is not a ready tablet, and a sent frame is not a painted one.

## Geometry

One calculation places the image on the whole wall, and each tablet draws only the part behind its screen.

```mermaid
flowchart TD
    Image["Source image"] --> Fit["Fit or Fill<br/>once, against the wall bounds"]
    Fit --> Logical{"Layout kind"}
    Logical -->|"Logical"| Clip["Each tablet clips its own rectangle"]
    Logical -->|"Physical"| Plan["Server builds a render plan per slot"]
    Profile["Screen profile<br/>lit area, bezels, scale"] --> Plan
    Slot["Slot<br/>position and mounting angle"] --> Plan
    Viewport["Browser viewport<br/>size and orientation"] --> Plan
    Plan --> Client["Tablet composes its CSS-to-panel transform<br/>and draws"]
    Clip --> Client
```

- **Fit and Fill.** Fit keeps the whole image inside the wall bounds. Fill covers the bounds and crops the excess. Anything outside a lit screen stays hidden, so a bezel hides part of the picture and the wall does not stretch the image across it.
- **Logical and physical walls.** A logical wall needs no measurements and suits development and quick demos. A physical wall uses millimetres. The server never converts one to the other, because a logical unit has no physical size to recover.
- **Profiles and calibration.** A profile holds a screen's lit area and bezels. A calibration holds the scale from CSS pixels to millimetres for one viewport. Built-in profiles exist for the iPad Air 2, the iPad Pro 9.7-inch, and the Pixel C, and they are approximate. The ruler flow in the controller measures a real tablet.
- **Two angles.** The mounting angle of a slot orients the screen on the wall. The browser's own orientation says how the viewport sits inside the screen. The server uses both and does not merge them.

See [Physical calibration](PHYSICAL-CALIBRATION.md) and [Wall sizing](WALL-SIZING.md) for the operator procedures.

## Where state lives

| State | Memory | SQLite | Reason |
| --- | --- | --- | --- |
| Connected tablets and sockets | Yes | No | Presence expires in seconds, so a restart starts empty. |
| Active wall | Yes | Yes | Every frame reads memory. The database row is the committed copy. |
| Saved layouts and scenes | No | Yes | An operator recalls them deliberately. |
| Screen profiles and calibrations | On demand | Yes | Each is an immutable revision. |
| Image bytes | No | Files on disk | Files are content-addressed, so a URL names exact bytes. |

After a restart, saved placements come back as reserved spots with no tablet. Each tablet reconnects on its own and reclaims its spot. The server mints a new generation on every start, so a tablet that holds a higher revision from the previous run still accepts the restored wall.

## Design decisions

- **One process and one SQLite file.** The target is one laptop, one wall, and 15 to 20 tablets. A single process keeps the roster, the sockets, and the wall in one place, and nothing else has to run. The cost is that two workers cannot share a database. Run one process per wall.
- **Commands over HTTP, events over WebSocket.** HTTP gives each change a clear success or failure and an ETag. The sockets only push state, so a reconnecting tablet rebuilds from one full snapshot instead of replaying deltas.
- **Bounded writers.** Each socket has a queue of at most 64 frames and 1 MiB, and a send times out after 5 seconds. The server closes a slow tablet instead of growing memory.
- **Versioned protocol.** A tablet that is already mounted keeps working while the contract changes. Protocols 1, 2, and 3 run side by side, and the server never sends a newer frame to an older client. See the [realtime protocol](../PROTOCOL.md).
- **Content-addressed images.** Uploads are validated, normalized, and stored under their SHA-256 hash, so caches are safe and a saved scene keeps pointing at the same bytes. Limits are 10 MiB and 12 megapixels for curated files.
- **Draft, then apply.** The controller edits a local draft in Preview. Nothing reaches the wall until you choose **Apply layout** or **Show on wall**.
- **Split origins on the hotspot.** The tablet listener exposes only the client assets, device registration, and the device socket. Operator routes stay on loopback. See [authentication](AUTH.md) and [hotspot deployment](../deploy/README.md).

## Limits

- Still images are the supported workflow. Timed playlists and H.264 MP4 playback are experimental.
- Built-in screen profiles are approximate, and seam accuracy on a mixed-model wall is not yet measured on hardware.
- Some older tablets freeze in an old browser and need a page refresh. A permanent fix is not verified.
- There is no per-tablet approval or revocation. See [project status](PROJECT-STATUS.md) for the open work.

## Go deeper

- [Field guide](field-guide/GUIDE.md) walks the source chapter by chapter.
- [Realtime protocol](../PROTOCOL.md) and [operator API](OPERATOR-PROTOCOL.md) define the contracts.
- [Controller architecture](frontend-redesign/ARCHITECTURE.md) covers the React app.
- [Image-wall design record](tablet-wall-readiness/ARCHITECTURE.md) holds the detailed contracts, with alternatives that were considered.
