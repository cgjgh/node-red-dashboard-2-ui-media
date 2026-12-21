import { resolve } from 'path'

import vue from '@vitejs/plugin-vue'
import { defineConfig, normalizePath } from 'vite'
import cssInjectedByJsPlugin from 'vite-plugin-css-injected-by-js'
import { viteStaticCopy } from 'vite-plugin-static-copy'

// Must match node-red-dashboard-2.widgets[libraryName] in package.json
const LIBRARY_NAME = 'ui-media'

export default defineConfig({
    plugins: [
        vue(),
        cssInjectedByJsPlugin(),
        viteStaticCopy({
            targets: [
                {
                    // Copy the build output into Node-RED's /resources folder
                    src: normalizePath(resolve(import.meta.dirname, `./ui/dist/${LIBRARY_NAME}.umd.js`)),
                    dest: normalizePath(resolve(import.meta.dirname, 'resources')),
                    // v2+ preserves the src directory path by default; flatten it back
                    rename: { stripBase: true }
                }
            ]
        })
    ],
    build: {
        sourcemap: process.env.NODE_ENV === 'development',
        lib: {
            entry: resolve(import.meta.dirname, 'ui/index.js'),
            name: LIBRARY_NAME,
            formats: ['umd'],
            fileName: (format) => `${LIBRARY_NAME}.${format}.js`
        },
        outDir: './ui/dist',
        rollupOptions: {
            external: ['vue', 'vuex'],
            output: {
                globals: {
                    vue: 'Vue',
                    vuex: 'vuex'
                }
            }
        }
    }
})
