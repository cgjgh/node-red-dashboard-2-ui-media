const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { describe, it } = require('node:test')

function createMockRed (userDir) {
    const adminRoutes = {}
    const nodeRoutes = {}
    const registeredTypes = {}
    const savedData = []
    const savedState = []
    const emitted = []
    let registeredEvts = null

    const base = {
        stores: {
            data: {
                save: (_b, _n, msg) => savedData.push(msg)
            },
            state: {
                set: (_b, _n, _m, key, val) => savedState.push({ key, val })
            }
        },
        emit: (event, payload) => emitted.push({ event, payload })
    }

    const group = {
        getBase: () => base,
        register: (_node, _config, evts) => {
            registeredEvts = evts
        }
    }

    const RED = {
        settings: { userDir, httpNodeRoot: '/' },
        auth: {
            needsPermission: () => (_req, _res, next) => next && next()
        },
        httpAdmin: {
            get: (r, ...h) => { adminRoutes[`GET ${r}`] = h[h.length - 1] },
            post: (r, ...h) => { adminRoutes[`POST ${r}`] = h[h.length - 1] },
            delete: (r, ...h) => { adminRoutes[`DELETE ${r}`] = h[h.length - 1] }
        },
        httpNode: {
            get: (r, ...h) => { nodeRoutes[`GET ${r}`] = h[h.length - 1] }
        },
        nodes: {
            createNode: (instance) => {
                instance.warnings = []
                instance.errors = []
                instance.warn = (m) => instance.warnings.push(m)
                instance.error = (m) => instance.errors.push(m)
            },
            registerType: (name, ctor) => { registeredTypes[name] = ctor },
            getNode: (id) => (id === 'grp-1' ? group : null)
        }
    }

    return {
        RED,
        adminRoutes,
        nodeRoutes,
        registeredTypes,
        savedData,
        savedState,
        emitted,
        getRegisteredEvts: () => registeredEvts
    }
}

describe('ui-media node registration and Dashboard 2.0 hooks', () => {
    it('registers routes and node type, handles Buffer input and ui_update', () => {
        const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-media-nr-'))
        try {
            const ctx = createMockRed(userDir)
            require('../nodes/ui-media.js')(ctx.RED)

            assert.equal(typeof ctx.registeredTypes['ui-media'], 'function')
            assert.equal(typeof ctx.adminRoutes['GET /ui-media/library'], 'function')
            assert.equal(typeof ctx.adminRoutes['POST /ui-media/library/category'], 'function')
            assert.equal(typeof ctx.adminRoutes['POST /ui-media/library/upload'], 'function')
            assert.equal(typeof ctx.nodeRoutes['GET /ui-media/files/:category/:filename'], 'function')

            const instance = { id: 'node-1' }
            ctx.registeredTypes['ui-media'].call(instance, {
                id: 'node-1',
                group: 'grp-1',
                sourceMode: 'dynamic'
            })

            const evts = ctx.getRegisteredEvts()
            assert.ok(evts)
            assert.equal(evts.onAction, true)

            const pngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
            const outMsg = evts.beforeSend({
                payload: pngBuf,
                title: 'Snap',
                ui_update: { minConfidence: 0.7 }
            })

            assert.ok(outMsg._uiMedia)
            assert.equal(outMsg._uiMedia.items.length, 1)
            assert.ok(outMsg._uiMedia.items[0].src.startsWith('data:image/png;base64,'))
            assert.deepEqual(ctx.savedState, [{ key: 'minConfidence', val: 0.7 }])

            evts.onInput(outMsg, () => {})
            assert.equal(ctx.savedData.length, 1)

            // Test ui-media:slide custom socket event updates activeIndex & emits widget-sync
            evts.beforeSend({
                payload: ['https://x/1.jpg', 'https://x/2.jpg']
            })
            evts.onSocket['ui-media:slide'](null, 'node-1', { index: 1 })
            assert.equal(ctx.emitted.length, 1)
            assert.equal(ctx.emitted[0].event, 'widget-sync:node-1')
            assert.deepEqual(ctx.emitted[0].payload, { payload: { activeIndex: 1 } })
        } finally {
            fs.rmSync(userDir, { recursive: true, force: true })
        }
    })
})
