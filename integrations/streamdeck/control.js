const http = require('node:http')
const https = require('node:https')

const ACTION = /^(?:cue\.(?:next|previous|live)|macro\.run:\d{1,10}|output\.(?:black|logo|clear)|timer\.stop|timer\.start:\d{1,6}|stage\.message:[\s\S]{1,500})$/

function settings(value = {}) {
  const host = String(value.host || '127.0.0.1').trim()
  const port = Number(value.port || 9090)
  const token = String(value.token || '').trim()
  if (!host || host.length > 253 || !/^[A-Za-z0-9.-]+$/.test(host)) throw new Error('Use a valid host name or IP address.')
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Port must be between 1024 and 65535.')
  if (!token || token.length > 512) throw new Error('Enter the operator token from WorshipPresenter Settings.')
  return { host, port, token }
}

function sendControl(globalSettings, action, transport = http) {
  if (!ACTION.test(String(action || '')) || String(action).length > 512) return Promise.reject(new Error('Choose a supported WorshipPresenter action.'))
  let config
  try { config = settings(globalSettings) } catch (error) { return Promise.reject(error) }
  const body = JSON.stringify({ action })
  const client = globalSettings?.secure === true ? https : transport
  return new Promise((resolve, reject) => {
    const request = client.request({ hostname: config.host, port: config.port, path: '/api/v1/control', method: 'POST', headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }, timeout: 4000 }, (response) => {
      let data = ''
      response.setEncoding('utf8')
      response.on('data', (chunk) => { if (data.length < 8192) data += chunk })
      response.on('end', () => { if (response.statusCode === 202) resolve({ accepted: true }); else reject(new Error(`WorshipPresenter returned HTTP ${response.statusCode}: ${data.slice(0, 160)}`)) })
    })
    request.on('timeout', () => request.destroy(new Error('WorshipPresenter did not respond within 4 seconds.')))
    request.on('error', reject)
    request.end(body)
  })
}

module.exports = { ACTION, settings, sendControl }
