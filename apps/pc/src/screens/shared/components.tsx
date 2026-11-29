import type {ReactNode} from 'react'
import {RefreshButton} from '../../TableControls'
import {PanelRightOpen} from 'lucide-react'
import {Banner} from '@astryxdesign/core/Banner'
import {Card} from '@astryxdesign/core/Card'
import {HStack} from '@astryxdesign/core/HStack'
import {VStack} from '@astryxdesign/core/VStack'
import {Spinner} from '@astryxdesign/core/Spinner'
import {Text} from '@astryxdesign/core/Text'

export function Info({label, value}: {label: string; value: ReactNode}) {return <div><dt>{label}</dt><dd>{value}</dd></div>}

export function LoadError({message, onRetry}: {message: string; onRetry?: () => void}) {
  return <VStack gap={3} className="directory-live-state">
    <Banner status="error" role="alert" title={message}/>
    {onRetry && <HStack hAlign="start"><RefreshButton onClick={onRetry}/></HStack>}
  </VStack>
}

export function Loading({label = '読み込み中…'}: {label?: string}) {
  return <Card padding={5} className="directory-live-state" role="status">
    <HStack gap={3} vAlign="center">
      <Spinner size="sm"/>
      <Text weight="semibold">{label}</Text>
    </HStack>
  </Card>
}

export function RowOpenButton({label, onClick}: {label: string; onClick: () => void}) {
  return <button className="row-open-button" type="button" aria-label={label} title="詳細を開く" onClick={onClick}><PanelRightOpen className="row-action-icon" aria-hidden="true" strokeWidth={1.8}/></button>
}
