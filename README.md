# @cgjgh/node-red-dashboard-2-ui-media

[![npm version](https://img.shields.io/npm/v/%40cgjgh%2Fnode-red-dashboard-2-ui-media)](https://www.npmjs.com/package/@cgjgh/node-red-dashboard-2-ui-media)
[![CI](https://github.com/cgjgh/node-red-dashboard-2-ui-media/actions/workflows/ci.yml/badge.svg)](https://github.com/cgjgh/node-red-dashboard-2-ui-media/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![Dashboard 2.0](https://img.shields.io/badge/FlowFuse-Dashboard%202.0-0ea5e9)](https://dashboard.flowfuse.com/)

A rich, native **Image, MJPEG Stream, Video, Gallery/Carousel, and Computer-Vision Overlay Viewer** widget for [Node-RED Dashboard 2.0](https://dashboard.flowfuse.com/) (`@flowfuse/node-red-dashboard`).

Built as a modern Dashboard 2.0 successor to the legacy `node-red-contrib-ui-media` node—without writing custom Vue `<v-img>` snippets inside `ui-template`.

![ui-media AI optical inspection with aligned CV bounding boxes and ROI polygon](https://raw.githubusercontent.com/cgjgh/node-red-dashboard-2-ui-media/main/assets/preview-cv-overlays.png)

## Previews

### Gallery & Carousel Mode (Light Theme)

Multi-item carousel with thumbnail strip, slide counter, navigation arrows, zoom toolbar, and caption bar:

![ui-media light theme gallery carousel preview](https://raw.githubusercontent.com/cgjgh/node-red-dashboard-2-ui-media/main/assets/preview-gallery-light.png)

### Node & Flow Overview

![ui-media Node-RED flow overview](https://raw.githubusercontent.com/cgjgh/node-red-dashboard-2-ui-media/main/assets/node-flow.png)

## Features

- **Universal Media Inputs**: Accepts HTTP(S)/relative URLs, Node.js `Buffer` / `Uint8Array` (including serialized `{ type: 'Buffer', data: [...] }`), raw Base64 strings, `data:` URIs, local Media Library references, and rich descriptor objects.
- **Automatic MIME & Type Detection**: Magic-byte sniffing for JPEG, PNG, GIF, WebP, BMP, AVIF, HEIC, ICO, SVG, MP4, WebM, and Ogg. Auto-detects `image`, `mjpeg`, and `video`.
- **MJPEG Live Streams**: `LIVE`/`PAUSED` indicator badge, pause-to-freeze-frame on `<canvas>`, configurable auto-reconnect, and clean stream teardown on unmount so browser HTTP sockets don't leak.
- **Interactive Pan, Zoom & Lightbox**: Mouse-wheel zoom (cursor-centered, 1×–8×), double-click toggle, drag pan, touch pinch-to-zoom, and a teleported fullscreen Lightbox modal with keyboard shortcuts (`Esc`, `←`, `→`, `+`, `-`, `0`).
- **Gallery / Carousel**: Pass an array of media items or manage a live rolling gallery with `append` / `prepend` / `select` / `next` / `prev` / `remove` / `clear`, thumbnail strip, counters, optional slideshow autoplay, and server-side state sync across refreshes and tabs.
- **AI / Computer-Vision Overlays**: SVG overlay layer locked in exact alignment with the rendered image (works with `contain`, `cover`, `fill`, `scale-down`, `none`, and during pan/zoom). Supports:
  - `bbox` (`[x, y, w, h]`, `xyxy: [x1, y1, x2, y2]`, or `{ x, y, width|w, height|h }`)
  - `polygon` and `polyline`
  - `circle`, `point`, and `text`
  - Normalized (`0..1`) or absolute pixel coordinates (auto-detected by default)
  - Confidence filtering (`minConfidence`), hover metadata tooltips, click events, and live overlay updates (`setOverlays`, `addOverlay`, `clearOverlays`) without re-sending the image
  - Optional interactive **ROI rectangle drawing** emitting normalized and pixel coordinates back to Node-RED
- **Local Media Library**: Built-in **Library** tab in the node editor backed by `<userDir>/lib/ui-media/<category>/<filename>` with path-traversal protection, extension allowlist, SVG sandboxing, and preview thumbnails.

## Installation

From your Node-RED user directory (usually `~/.node-red`):

```bash
npm install @cgjgh/node-red-dashboard-2-ui-media
```

Restart Node-RED. The **media** (`ui-media`) node will appear under the **Dashboard 2.0** palette category.

### Building from source

```bash
npm install
npm run build
npm run lint
npm test
```

## Input Formats

### 1. URL, Buffer, Base64, or Data URI

```js
// URL or relative path
msg.payload = 'https://example.com/camera.jpg'

// Binary Buffer (MIME auto-detected from magic bytes)
msg.payload = fs.readFileSync('/tmp/snapshot.png')
msg.title = 'Front Door'

// Raw Base64 string (auto-wrapped into data URI)
msg.payload = '/9j/4AAQSkZJRg...'

// Library asset uploaded via the editor Library tab
msg.payload = { library: 'floorplans/ground-floor.png', title: 'Ground Floor' }
```

### 2. Rich Object with AI/CV Overlays

```js
msg.payload = {
    src: imageBufferOrUrl,
    title: 'Line 4 Inspection',
    caption: 'Model v2.4',
    overlays: [
        { id: 'd1', type: 'bbox', label: 'defect', confidence: 0.94, bbox: [0.2, 0.3, 0.15, 0.25], color: '#ef4444', metadata: { code: 'E-12' } },
        { id: 'd2', type: 'bbox', label: 'part', xyxy: [0.5, 0.2, 0.8, 0.7] },
        { id: 'z1', type: 'polygon', label: 'Zone A', points: [[0.1, 0.1], [0.9, 0.1], [0.9, 0.85], [0.1, 0.85]], color: '#38bdf8' },
        { id: 'p1', type: 'point', label: 'Anchor', x: 0.5, y: 0.5 },
        { id: 't1', type: 'text', text: 'OK', x: 0.05, y: 0.08, fontSize: 18 }
    ]
}
```

### 3. Gallery Array & Actions (`msg.action`)

```js
// Replace gallery
msg.payload = [
    { id: 'cam-1', src: 'https://.../1.jpg', title: 'Gate' },
    { id: 'cam-2', src: 'https://.../2.jpg', title: 'Dock' }
]

// Actions
msg = { action: 'append', payload: { src: snapshotBuf, title: 'Alert' } }
msg = { action: 'prepend', payload: snapshotBuf }
msg = { action: 'select', index: 0 } // or { action: 'select', id: 'cam-2' }
msg = { action: 'next' } // or 'prev'
msg = { action: 'remove', id: 'cam-1' } // or index
msg = { action: 'clear' }
msg = { action: 'refresh' }

// Update overlays without re-sending the image
msg = { action: 'setOverlays', overlays: [...] }
msg = { action: 'addOverlay', overlay: { type: 'point', label: 'Hit', x: 0.4, y: 0.6 } }
msg = { action: 'clearOverlays' }
```

## Dynamic Properties (`msg.ui_update`)

Any of the following can be updated at runtime:

`label`, `fit`, `showToolbar`, `showOverlays`, `enableZoom`, `enableLightbox`, `showThumbnails`, `allowDrawRoi`, `minConfidence`, `placeholder`, `autoplay`, `muted`, `loop`, `controls`, `cacheBust`, `slideshow`, `slideshowInterval`.

Standard Dashboard 2.0 properties (`msg.visible`, `msg.enabled`, `msg.class`) are also supported.

## Output Events

Events are emitted in `msg.payload`:

- `click`: `{ event: 'click', x, y, px, py, inBounds, itemId, index, timestamp }`
- `overlay-click`: `{ event: 'overlay-click', overlay, overlayIndex, itemId, index, timestamp }`
- `roi-drawn`: `{ event: 'roi-drawn', bbox: { x, y, width, height }, pixelBbox: { x, y, width, height }, normalized: true, itemId, index, timestamp }`
- `slide-change`: `{ event: 'slide-change', index, total, id, title, itemId, timestamp }`
- `media-load` / `media-error` / `video-event` (when *Emit lifecycle events* is enabled)

## Migrating from `node-red-contrib-ui-media` (Dashboard 1.0)

- Upload static assets in the **Library** tab (stored under `<userDir>/lib/ui-media/<category>/<filename>`).
- Dynamic URLs, Buffers, and Base64 strings can be wired directly into `msg.payload` with no extra `ui-template` or `change` node needed.
- Image click events now emit both normalized (`0..1`) and natural pixel coordinates (`px`, `py`).

## Examples

Importable example flows are included in `examples/`:

- `examples/basic-image-and-buffer.json`
- `examples/ai-cv-overlays.json`
- `examples/gallery-carousel.json`

## Remote Access & Auth for Dashboard 2.0

All features in this widget work 100% standalone and offline. If you need secure remote access to your self-hosted Node-RED Editor and Dashboard 2.0 without port forwarding or `settings.js` edits—plus per-page RBAC and `msg._client.user` identity—check out **[NR Connect](https://nr-connect.com/)** (`@nr-connect/node-red`), a zero-config companion plugin I built.

## More Dashboard 2.0 Nodes

- **[ui-time-range](https://github.com/cgjgh/node-red-dashboard-2-ui-time-range)** — Grafana-style time range selector & auto-refresh toolbar
- **[ui-map](https://github.com/cgjgh/node-red-dashboard-2-ui-map)** — Native interactive Leaflet map with tracks, geofences, and heatmaps
- **[ui-svg](https://github.com/cgjgh/node-red-dashboard-2-ui-svg)** — Two-way interactive SVG & floorplan widget with declarative bindings
- **[ui-scheduler](https://github.com/cgjgh/node-red-dashboard-2-ui-scheduler)** — Multi-language Dashboard 2.0 schedule & solar/cron builder
- **[ui-state-timeline](https://github.com/cgjgh/node-red-dashboard-2-ui-state-timeline)** — State history timeline visualization
- **[ui-slide-confirm](https://github.com/cgjgh/node-red-dashboard-2-ui-slide-confirm)** — Slide-to-confirm safety control

## Support

If you find this node useful, supporting my Node-RED Dashboard 2.0 development helps fund new widgets, features, and maintenance:

[![Buy Me A Coffee](https://cdn.buymeacoffee.com/buttons/v2/arial-blue.png)](https://www.buymeacoffee.com/cgjgh)

## License

Apache-2.0
