import React from 'react'
import { ACTION_OPTIONS, normalizeTriggerActions, TriggerAction } from '../../../shared/actions'

export const ActionEditor: React.FC<{ value: unknown; onChange: (actions: TriggerAction[]) => void; label: string; layers?: string[]; macros?: Array<{ id: number; name: string }>; cues?: Array<{ id: number; title: string }>; disabled?: boolean }> = ({ value, onChange, label, layers = [], macros = [], cues = [], disabled = false }) => {
  const actions = normalizeTriggerActions(value)
  const update = (index: number, patch: Partial<TriggerAction>) => onChange(actions.map((action, current) => current === index ? { ...action, ...patch } : action))
  return <fieldset className="trigger-action-editor" disabled={disabled}><legend>{label}</legend>
    {actions.map((action, index) => {
      const option = ACTION_OPTIONS.find((item) => item.type === action.type)
      const field = option && 'field' in option ? option.field : undefined
      return <div className="trigger-action-row" key={index}>
        <select aria-label={`${label} action ${index + 1}`} value={action.type} onChange={(event) => update(index, { type: event.target.value, value: undefined, layer: undefined, visible: undefined })}>{!option && <option value={action.type}>{action.type} (preserved)</option>}{ACTION_OPTIONS.map((item) => <option key={item.type} value={item.type}>{item.label}</option>)}</select>
        {field === 'layer' ? <><input aria-label={`${label} layer ${index + 1}`} list={`action-layers-${label.replace(/\W/g, '-')}`} placeholder="Layer name" value={String(action.layer || '')} onChange={(event) => update(index, { layer: event.target.value })} /><datalist id={`action-layers-${label.replace(/\W/g, '-')}`}>{layers.map((layer) => <option key={layer} value={layer} />)}</datalist><select aria-label={`${label} visibility ${index + 1}`} value={action.visible === false ? 'hide' : 'show'} onChange={(event) => update(index, { visible: event.target.value === 'show' })}><option value="show">Show</option><option value="hide">Hide</option></select></>
          : action.type === 'macro.run' && macros.length ? <select aria-label={`${label} macro ${index + 1}`} value={String(action.value ?? '')} onChange={(event) => update(index, { value: Number(event.target.value) })}><option value="">Select macro</option>{macros.map((macro) => <option key={macro.id} value={macro.id}>{macro.name}</option>)}</select>
          : action.type === 'cue.select' && cues.length ? <select aria-label={`${label} cue ${index + 1}`} value={String(action.value ?? '')} onChange={(event) => update(index, { value: Number(event.target.value) })}><option value="">Select cue</option>{cues.map((cue) => <option key={cue.id} value={cue.id}>{cue.title}</option>)}</select>
          : field && <input aria-label={`${label} value ${index + 1}`} type={field === 'number' ? 'number' : 'text'} min={field === 'number' ? 0 : undefined} maxLength={500} placeholder={field === 'number' ? 'Value' : 'Message'} value={String(action.value ?? '')} onChange={(event) => update(index, { value: field === 'number' ? Number(event.target.value) : event.target.value })} />}
        <button type="button" className="text-button" aria-label={`Move ${label} action ${index + 1} up`} disabled={index === 0} onClick={() => { const next = actions.slice(); [next[index - 1], next[index]] = [next[index], next[index - 1]]; onChange(next) }}>↑</button>
        <button type="button" className="text-button danger" aria-label={`Remove ${label} action ${index + 1}`} onClick={() => onChange(actions.filter((_, current) => current !== index))}>Remove</button>
      </div>
    })}
    <button type="button" className="soft-button" disabled={actions.length >= 32} onClick={() => onChange([...actions, { type: 'stage.message', value: '' }])}>+ Add {label.toLowerCase()}</button>
  </fieldset>
}
