// Simple esbuild-based renderer bundler for WorshipPresenter
const esbuild = require('esbuild')
const path = require('path')
const fs = require('fs')

async function build() {
  const isWatch = process.argv.includes('--watch')
  try {
    const outDir = path.resolve(__dirname, '../dist/renderer/app')
    fs.mkdirSync(outDir, { recursive: true })

    const buildOpts = {
      entryPoints: {
        'bundle': path.resolve(__dirname, '../src/renderer/app/index.tsx'),
        'bundle-output': path.resolve(__dirname, '../src/renderer/app/output.tsx'),
        'bundle-print': path.resolve(__dirname, '../src/renderer/app/print.tsx'),
        'bundle-browser-output': path.resolve(__dirname, '../src/renderer/app/browser-output.tsx')
      },
      bundle: true,
      outdir: outDir,
      platform: 'browser',
      target: ['es2020'],
      jsx: 'automatic',
      sourcemap: true,
      logLevel: 'info',
      define: { 'process.env.NODE_ENV': isWatch ? '"development"' : '"production"' },
    }

    if (isWatch) {
      const ctx = await esbuild.context(buildOpts)
      await ctx.watch()
      console.log('esbuild: watching renderer files for changes...')
    } else {
      await esbuild.build(buildOpts)
      // Dependency license banners may contain trailing spaces; preserve the comments without introducing whitespace errors.
      for (const name of Object.keys(buildOpts.entryPoints)) {
        const file = path.join(outDir, `${name}.js`)
        fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/[ \t]+$/gm, ''))
      }
    }

    fs.copyFileSync(path.resolve(__dirname, '../node_modules/pdfjs-dist/build/pdf.worker.min.mjs'), path.join(outDir, 'pdf.worker.min.mjs'))
    for (const folder of ['standard_fonts', 'cmaps']) fs.cpSync(path.resolve(__dirname, '../node_modules/pdfjs-dist', folder), path.join(outDir, 'pdf-assets', folder), { recursive: true })

    // Process index.html
    const sourceHtmlPath = path.resolve(__dirname, '../src/renderer/app/index.html')
    const targetHtmlPath = path.resolve(__dirname, '../dist/renderer/app/index.html')
    let html = fs.readFileSync(sourceHtmlPath, 'utf8')
    html = html.replace('../bundle.js', './bundle.js')
    if (!html.includes('./bundle.css')) {
      html = html.replace('</head>', '    <link rel="stylesheet" href="./bundle.css" />\n  </head>')
    }
    fs.writeFileSync(targetHtmlPath, html, 'utf8')

    // Process output.html
    const sourceOutputHtmlPath = path.resolve(__dirname, '../src/renderer/app/output.html')
    const targetOutputHtmlPath = path.resolve(__dirname, '../dist/renderer/app/output.html')
    let outputHtml = fs.readFileSync(sourceOutputHtmlPath, 'utf8')
    if (!outputHtml.includes('./bundle-output.css')) {
      outputHtml = outputHtml.replace('</head>', '    <link rel="stylesheet" href="./bundle-output.css" />\n  </head>')
    }
    fs.writeFileSync(targetOutputHtmlPath, outputHtml, 'utf8')

    // Process print.html
    const sourcePrintHtmlPath = path.resolve(__dirname, '../src/renderer/app/print.html')
    const targetPrintHtmlPath = path.resolve(__dirname, '../dist/renderer/app/print.html')
    fs.copyFileSync(sourcePrintHtmlPath, targetPrintHtmlPath)

    // Process browser-output.html
    const sourceBrowserOutputHtmlPath = path.resolve(__dirname, '../src/renderer/app/browser-output.html')
    const targetBrowserOutputHtmlPath = path.resolve(outDir, 'browser-output.html')
    fs.copyFileSync(sourceBrowserOutputHtmlPath, targetBrowserOutputHtmlPath)

    console.log('Renderer bundles processed successfully.')
  } catch (e) {
    console.error('Failed to build renderer bundle', e)
    process.exit(1)
  }
}

build()
