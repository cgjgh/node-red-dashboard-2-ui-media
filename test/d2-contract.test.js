'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { describe, it } = require('node:test')

const { assertValidD2Package } = require('@cgjgh/node-red-dashboard-2-test-kit/bundle')
const { createWidgetHarness } = require('@cgjgh/node-red-dashboard-2-test-kit/server')

const registerNode = require('../nodes/ui-media.js')

describe('ui-media Dashboard 2.0 contract', () => {
    it('handles media URL input, ui_update overrides, gallery slide socket, and redeploy', () => {
        const h1 = createWidgetHarness(registerNode, 'ui-media', {
            id: 'media-1',
            label: 'Camera 1',
            passthru: true
        })

        // Dispatch gallery through default onAction/beforeSend path
        const alice = h1.connectClient({ id: 'sock-A', user: { username: 'alice' } })
        alice.action([
            'https://example.com/a.jpg',
            'https://example.com/b.jpg'
        ], {
            ui_update: { fit: 'cover' }
        })
        assert.equal(h1.sent.length, 1)
        assert.ok(h1.sent[0]._uiMedia)
        assert.equal(h1.base.stores.state.getProperty('media-1', 'fit'), 'cover')

        // Persist via onInput
        h1.input({
            payload: 'https://example.com/a.jpg',
            _uiMedia: h1.sent[0]._uiMedia
        })
        assert.ok(h1.datastore.get('media-1'))

        // Slide change socket syncs activeIndex (ui-media reads payload.index directly on socket arg)
        alice.emitSocket('ui-media:slide', {}, { index: 1 })
        assert.equal(h1.datastore.get('media-1').payload.activeIndex, 1)

        const h2 = h1.redeploy()
        assert.equal(h2.datastore.get('media-1').payload.activeIndex, 1)
        h2.close()
    })

    it('passes assertValidD2Package()', () => {
        const summary = assertValidD2Package(path.resolve(__dirname, '..'))
        assert.equal(summary.valid, true)
        assert.equal(summary.widgets[0].component, 'UIMedia')
    })
})
