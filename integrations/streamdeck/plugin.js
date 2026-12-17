const WebSocket = require('ws')
const { sendControl } = require('./control')

function args() { const result = {}; for (let index = 2; index < process.argv.length; index += 2) if (process.argv[index].startsWith('-')) result[process.argv[index].slice(1)] = process.argv[index + 1]; return result }
const options = args()
if (!options.port || !options.pluginUUID || !options.registerEvent) process.exit(0)
const socket = new WebSocket(`ws://127.0.0.1:${options.port}`)
const send = (event, context, payload) => { if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ event, context, ...(payload === undefined ? {} : { payload }) })) }
let globalSettings = {}
const keySettings = new Map()
const pending = new Set()

socket.on('open', () => { send(options.registerEvent, options.pluginUUID); send('getGlobalSettings', options.pluginUUID) })
socket.on('message', async (raw) => {
  let message
  try { message = JSON.parse(raw.toString()) } catch { return }
  if (message.event === 'didReceiveGlobalSettings') { globalSettings = message.payload?.settings || {}; return }
  if (message.event === 'didReceiveSettings' || message.event === 'willAppear') {
    if (message.context) keySettings.set(message.context, message.payload?.settings || {})
    send('getGlobalSettings', options.pluginUUID)
    return
  }
  if (message.event === 'willDisappear') { keySettings.delete(message.context); return }
  if (message.event !== 'keyDown' || !message.context || pending.has(message.context)) return
  const action = keySettings.get(message.context)?.action || message.payload?.settings?.action || 'cue.next'
  pending.add(message.context)
  try { await sendControl(globalSettings, action); send('showOk', message.context) }
  catch (error) { send('showAlert', message.context); send('logMessage', options.pluginUUID, { message: String(error) }) }
  finally { pending.delete(message.context) }
})
socket.on('error', (error) => console.error(String(error)))
