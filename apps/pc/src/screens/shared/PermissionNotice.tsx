import {Banner} from '@astryxdesign/core/Banner'
import {Button} from '@astryxdesign/core/Button'
import {VStack} from '@astryxdesign/core/VStack'

export function PermissionNotice({message, onRetry}: {message?: string; onRetry?: () => void}) {
  if (!message) return null
  return <VStack gap={2} hAlign="start">
    <Banner status="info" role="status" title={message}/>
    {onRetry && <Button type="button" label="権限を再確認" size="sm" variant="secondary" onClick={onRetry}/>}
  </VStack>
}
