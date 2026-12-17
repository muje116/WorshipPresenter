const fs = require('node:fs')
const path = require('node:path')
const JSZip = require('jszip')
const root = path.resolve(__dirname, '../dist/streamdeck')
const directory = 'com.worshippresenter.control.sdPlugin'
const output = path.join(root, 'com.worshippresenter.control.streamDeckPlugin')
const zip = new JSZip()
function add(folder, relative = directory) {
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const source = path.join(folder, entry.name), target = `${relative}/${entry.name}`
    if (entry.isDirectory()) add(source, target)
    else if (entry.isFile()) zip.file(target, fs.readFileSync(source))
  }
}
add(path.join(root, directory))
zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 9 } }).then((data) => { fs.writeFileSync(output, data); console.log(`Stream Deck package: ${output}`) }).catch((error) => { console.error(error); process.exitCode = 1 })
