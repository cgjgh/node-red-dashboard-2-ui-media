const COLOR_PALETTE = [
    '#22c55e',
    '#3b82f6',
    '#f59e0b',
    '#ef4444',
    '#a855f7',
    '#06b6d4',
    '#ec4899',
    '#84cc16',
    '#f97316',
    '#14b8a6',
    '#6366f1',
    '#eab308'
]

/**
 * Deterministic high-contrast color for a label string.
 * @param {string} label
 * @returns {string}
 */
export function colorForLabel (label) {
    if (!label || typeof label !== 'string') {
        return COLOR_PALETTE[0]
    }
    let hash = 0
    for (let i = 0; i < label.length; i++) {
        hash = ((hash << 5) - hash) + label.charCodeAt(i)
        hash |= 0
    }
    return COLOR_PALETTE[Math.abs(hash) % COLOR_PALETTE.length]
}

/**
 * Compute the rendered rectangle of media inside a container for CSS object-fit values.
 * Coordinates are relative to the container's top-left corner.
 * @param {number} containerW
 * @param {number} containerH
 * @param {number} naturalW
 * @param {number} naturalH
 * @param {string} [fit='contain']
 * @returns {{ x: number, y: number, width: number, height: number }}
 */
export function computeRenderedRect (containerW, containerH, naturalW, naturalH, fit = 'contain') {
    if (!containerW || !containerH || !naturalW || !naturalH) {
        return { x: 0, y: 0, width: containerW || 0, height: containerH || 0 }
    }

    const mode = String(fit || 'contain').toLowerCase()
    if (mode === 'fill') {
        return { x: 0, y: 0, width: containerW, height: containerH }
    }
    if (mode === 'none') {
        return {
            x: (containerW - naturalW) / 2,
            y: (containerH - naturalH) / 2,
            width: naturalW,
            height: naturalH
        }
    }

    const natRatio = naturalW / naturalH
    const boxRatio = containerW / containerH

    let width = containerW
    let height = containerH

    if (mode === 'cover') {
        if (natRatio > boxRatio) {
            height = containerH
            width = containerH * natRatio
        } else {
            width = containerW
            height = containerW / natRatio
        }
    } else if (mode === 'scale-down') {
        if (naturalW <= containerW && naturalH <= containerH) {
            width = naturalW
            height = naturalH
        } else if (natRatio > boxRatio) {
            width = containerW
            height = containerW / natRatio
        } else {
            height = containerH
            width = containerH * natRatio
        }
    } else {
        // contain (default)
        if (natRatio > boxRatio) {
            width = containerW
            height = containerW / natRatio
        } else {
            height = containerH
            width = containerH * natRatio
        }
    }

    return {
        x: (containerW - width) / 2,
        y: (containerH - height) / 2,
        width,
        height
    }
}

/**
 * Determine whether an overlay uses normalized [0..1] coordinates or absolute image pixels.
 * @param {object} overlay
 * @param {'auto'|'normalized'|'pixel'} coordinateSpace
 * @param {number} naturalW
 * @param {number} naturalH
 * @returns {'normalized'|'pixel'}
 */
export function resolveCoordinateSpace (overlay, coordinateSpace = 'auto', naturalW = 1, naturalH = 1) {
    if (overlay && typeof overlay.normalized === 'boolean') {
        return overlay.normalized ? 'normalized' : 'pixel'
    }
    if (coordinateSpace === 'normalized' || coordinateSpace === 'pixel') {
        return coordinateSpace
    }

    // Auto-detect based on max coordinate value
    if (!overlay || typeof overlay !== 'object') return 'pixel'
    const coords = []
    if (overlay.type === 'bbox') {
        coords.push(overlay.x, overlay.y, overlay.width, overlay.height, overlay.x + overlay.width, overlay.y + overlay.height)
    } else if ((overlay.type === 'polygon' || overlay.type === 'polyline') && Array.isArray(overlay.points)) {
        for (const p of overlay.points) {
            coords.push(p.x, p.y)
        }
    } else if (overlay.type === 'circle') {
        coords.push(overlay.cx, overlay.cy, overlay.r)
    } else if (overlay.type === 'point' || overlay.type === 'text') {
        coords.push(overlay.x, overlay.y)
    }

    const numeric = coords.filter(n => Number.isFinite(n))
    if (!numeric.length) return 'pixel'
    const maxVal = Math.max(...numeric.map(Math.abs))
    if (maxVal <= 1.001 && naturalW > 1 && naturalH > 1) {
        return 'normalized'
    }
    return 'pixel'
}

/**
 * Convert an overlay's coordinates into natural image pixel coordinates for SVG viewBox rendering.
 * @param {object} overlay
 * @param {number} naturalW
 * @param {number} naturalH
 * @param {'auto'|'normalized'|'pixel'} [coordinateSpace='auto']
 * @returns {object}
 */
export function toImagePixels (overlay, naturalW, naturalH, coordinateSpace = 'auto') {
    const space = resolveCoordinateSpace(overlay, coordinateSpace, naturalW, naturalH)
    const sx = space === 'normalized' ? naturalW : 1
    const sy = space === 'normalized' ? naturalH : 1
    const sr = space === 'normalized' ? Math.min(naturalW, naturalH) : 1

    if (overlay.type === 'bbox') {
        return {
            ...overlay,
            _px: {
                x: overlay.x * sx,
                y: overlay.y * sy,
                width: overlay.width * sx,
                height: overlay.height * sy
            }
        }
    }

    if (overlay.type === 'polygon' || overlay.type === 'polyline') {
        const pts = (overlay.points || []).map(p => ({ x: p.x * sx, y: p.y * sy }))
        return {
            ...overlay,
            _px: {
                points: pts,
                pointsAttr: pts.map(p => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ')
            }
        }
    }

    if (overlay.type === 'circle') {
        return {
            ...overlay,
            _px: {
                cx: overlay.cx * sx,
                cy: overlay.cy * sy,
                r: overlay.r * sr
            }
        }
    }

    if (overlay.type === 'point' || overlay.type === 'text') {
        return {
            ...overlay,
            _px: {
                x: overlay.x * sx,
                y: overlay.y * sy
            }
        }
    }

    return { ...overlay, _px: {} }
}

/**
 * Map a client pointer position to normalized [0..1] and pixel coordinates on the media.
 * Works accurately even when the media stage is zoomed or panned.
 * @param {number} clientX
 * @param {number} clientY
 * @param {{ left: number, top: number, width: number, height: number }} mediaRect
 * @param {number} naturalW
 * @param {number} naturalH
 * @returns {{ x: number, y: number, px: number, py: number, inBounds: boolean }}
 */
export function clientPointToImageCoords (clientX, clientY, mediaRect, naturalW, naturalH) {
    if (!mediaRect || !mediaRect.width || !mediaRect.height) {
        return { x: 0, y: 0, px: 0, py: 0, inBounds: false }
    }
    const rawX = (clientX - mediaRect.left) / mediaRect.width
    const rawY = (clientY - mediaRect.top) / mediaRect.height
    const inBounds = rawX >= 0 && rawX <= 1 && rawY >= 0 && rawY <= 1
    const x = Math.max(0, Math.min(1, rawX))
    const y = Math.max(0, Math.min(1, rawY))
    return {
        x: Number(x.toFixed(4)),
        y: Number(y.toFixed(4)),
        px: Math.round(x * (naturalW || mediaRect.width)),
        py: Math.round(y * (naturalH || mediaRect.height)),
        inBounds
    }
}

/**
 * Clamp a normalized bounding box to [0..1] bounds.
 * @param {number} x1
 * @param {number} y1
 * @param {number} x2
 * @param {number} y2
 * @returns {{ x: number, y: number, width: number, height: number }}
 */
export function clampNormalizedBbox (x1, y1, x2, y2) {
    const cx1 = Math.max(0, Math.min(1, x1))
    const cy1 = Math.max(0, Math.min(1, y1))
    const cx2 = Math.max(0, Math.min(1, x2))
    const cy2 = Math.max(0, Math.min(1, y2))
    return {
        x: Number(Math.min(cx1, cx2).toFixed(4)),
        y: Number(Math.min(cy1, cy2).toFixed(4)),
        width: Number(Math.abs(cx2 - cx1).toFixed(4)),
        height: Number(Math.abs(cy2 - cy1).toFixed(4))
    }
}
