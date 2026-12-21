import assert from 'node:assert/strict'

import { mountD2Widget } from '@cgjgh/node-red-dashboard-2-test-kit/vue'
import { afterEach, describe, it } from 'vitest'
import { createStore } from 'vuex'

import UIMedia from '../ui/components/UIMedia.vue'

function makeMockStore () {
    return createStore({
        modules: {
            data: {
                namespaced: true,
                state: () => ({ messages: {} })
            }
        }
    })
}

let activeHandle = null
afterEach(() => {
    if (activeHandle) {
        activeHandle.unmount()
        activeHandle = null
    }
})

describe('UIMedia.vue via mountD2Widget', () => {
    it('renders label and placeholder when empty, then switches to gallery on msg input', async () => {
        activeHandle = mountD2Widget(UIMedia, {
            id: 'media-ui-1',
            props: {
                label: 'Inspection Feed',
                placeholder: 'No image yet'
            },
            global: {
                plugins: [makeMockStore()]
            }
        })
        await activeHandle.wrapper.vm.$nextTick()

        assert.equal(activeHandle.wrapper.find('.ui-media-label').text(), 'Inspection Feed')
        assert.ok(activeHandle.wrapper.find('.ui-media-placeholder').text().includes('No image yet'))

        activeHandle.pushMsg({
            _uiMedia: {
                items: [
                    { id: '1', src: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', mediaType: 'image', title: 'Frame 1' },
                    { id: '2', src: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', mediaType: 'image', title: 'Frame 2' }
                ],
                activeIndex: 0
            }
        })
        await activeHandle.wrapper.vm.$nextTick()

        assert.equal(activeHandle.wrapper.find('.ui-media-counter').text(), '1 / 2')
        assert.ok(activeHandle.wrapper.find('.ui-media-nav-next').exists())
    })
})
