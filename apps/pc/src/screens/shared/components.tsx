import {RefreshButton} from '../../TableControls'
import {PanelRightOpen} from 'lucide-react'

export function Info({label, value}: {label: string; value: string}) {return <div><dt>{label}</dt><dd>{value}</dd></div>}

export function LoadError({message, onRetry}: {message: string; onRetry?: () => void}) {
  return <section className="panel directory-live-state" role="alert"><b>{message}</b>{onRetry && <RefreshButton onClick={onRetry}/>}</section>
}

export function Loading({label = '読み込み中…'}: {label?: string}) {
  return <section className="panel directory-live-state" role="status"><b>{label}</b></section>
}

export function RowOpenButton({label, onClick}: {label: string; onClick: () => void}) {
  return <button className="row-open-button" type="button" aria-label={label} title="詳細を開く" onClick={onClick}><PanelRightOpen className="row-action-icon" aria-hidden="true" strokeWidth={1.8}/></button>
}
