import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
    clampNormalizedBbox,
    clientPointToImageCoords,
    computeRenderedRect,
    resolveCoordinateSpace,
    toImagePixels
} from '../ui/utils/overlay-geometry.js'

describe('overlay-geometry', () => {
    it('computes rendered rect for contain, cover, fill, scale-down, and none', () => {
        // 16:9 image inside 400x400 container with contain -> 400x225 centered vertically
        const contain = computeRenderedRect(400, 400, 1600, 900, 'contain')
        assert.equal(contain.x, 0)
        assert.equal(contain.width, 400)
        assert.equal(contain.height, 225)
        assert.equal(contain.y, 87.5)

        // Cover -> fills height 400, width > 400 centered horizontally
        const cover = computeRenderedRect(400, 400, 1600, 900, 'cover')
        assert.equal(cover.height, 400)
        assert.ok(cover.width > 700)
        assert.ok(cover.x < 0)

        // Fill -> matches container
        assert.deepEqual(computeRenderedRect(400, 300, 1600, 900, 'fill'), {
            x: 0, y: 0, width: 400, height: 300
        })

        // Scale-down smaller image stays natural size
        const sd = computeRenderedRect(400, 400, 100, 50, 'scale-down')
        assert.deepEqual(sd, { x: 150, y: 175, width: 100, height: 50 })

        // None keeps natural size
        assert.deepEqual(computeRenderedRect(400, 400, 800, 600, 'none'), {
            x: -200, y: -100, width: 800, height: 600
        })
    })

    it('resolves coordinate spaces and converts to image pixels', () => {
        const normBox = { type: 'bbox', x: 0.1, y: 0.2, width: 0.5, height: 0.4 }
        assert.equal(resolveCoordinateSpace(normBox, 'auto', 1000, 500), 'normalized')
        const normPx = toImagePixels(normBox, 1000, 500, 'auto')
        assert.deepEqual(normPx._px, { x: 100, y: 100, width: 500, height: 200 })

        const absBox = { type: 'bbox', x: 100, y: 50, width: 200, height: 150 }
        assert.equal(resolveCoordinateSpace(absBox, 'auto', 1000, 500), 'pixel')
        const absPx = toImagePixels(absBox, 1000, 500, 'auto')
        assert.deepEqual(absPx._px, { x: 100, y: 50, width: 200, height: 150 })

        const forcedPx = toImagePixels({ ...normBox, normalized: false }, 1000, 500, 'normalized')
        assert.deepEqual(forcedPx._px, { x: 0.1, y: 0.2, width: 0.5, height: 0.4 })
    })

    it('maps client points to normalized and pixel coordinates', () => {
        const rect = { left: 100, top: 50, width: 400, height: 200 }
        const pt = clientPointToImageCoords(300, 150, rect, 1600, 800)
        assert.deepEqual(pt, { x: 0.5, y: 0.5, px: 800, py: 400, inBounds: true })

        const out = clientPointToImageCoords(50, 50, rect, 1600, 800)
        assert.equal(out.x, 0)
        assert.equal(out.inBounds, false)
    })

    it('clamps normalized drawn ROI bbox cleanly', () => {
        assert.deepEqual(clampNormalizedBbox(0.8, 0.7, 0.2, 0.1), {
            x: 0.2, y: 0.1, width: 0.6, height: 0.6
        })
    })
})
