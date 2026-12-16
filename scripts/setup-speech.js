const { spawnSync } = require('child_process')
const fs = require('fs')
const path = require('path')

const root = path.resolve(__dirname, '..')
const venv = path.join(root, '.venv')
const python = process.env.WORSHIP_SPEECH_PYTHON || (process.platform === 'win32' ? 'python' : 'python3')
const venvPython = path.join(venv, process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')
const run = (command, args) => {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status || 1)
}
if (!fs.existsSync(venvPython)) run(python, ['-m', 'venv', venv])
run(venvPython, ['-m', 'pip', 'install', '-r', path.join(root, 'scripts', 'speech-requirements.txt')])
if (!process.argv.includes('--no-model')) {
  const model = process.env.WORSHIP_WHISPER_MODEL || 'base'
  run(venvPython, ['-c', `from faster_whisper import WhisperModel; WhisperModel(${JSON.stringify(model)}, device='cpu', compute_type='int8')`])
}
console.log('Private speech setup complete. Start WorshipPresenter and choose Live Scripture > Local Whisper.')
