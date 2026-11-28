import {ArrowRight} from 'lucide-react'
import {Card} from '@astryxdesign/core/Card'
import {Heading} from '@astryxdesign/core/Heading'
import {HStack} from '@astryxdesign/core/HStack'
import {StackItem} from '@astryxdesign/core/Stack'
import {Text} from '@astryxdesign/core/Text'
import {VStack} from '@astryxdesign/core/VStack'
import {NavIcon, type NavIconName} from '../shared/NavIcon'

type RegistrationChoice = {
  icon: NavIconName
  title: string
  description: string
  onClick: () => void
}

export function NewRegistrationView({onCompany, onContact, onBusinessCard}: {onCompany: () => void; onContact: () => void; onBusinessCard: () => void}) {
  const choices: RegistrationChoice[] = [
    {
      icon: 'building',
      title: '取引先を登録',
      description: '新しい会社を取引先リストに追加します。',
      onClick: onCompany,
    },
    {
      icon: 'users',
      title: '担当者を登録',
      description: '登録済みの取引先に担当者を追加します。',
      onClick: onContact,
    },
    {
      icon: 'image',
      title: '名刺で登録',
      description: '名刺の画像を読み取り、内容を確認して登録します。1枚でも、まとめて複数枚でも選べます。',
      onClick: onBusinessCard,
    },
  ]

  return <section className="registration-choice-grid">
    {choices.map(choice => (
      <button key={choice.title} type="button" className="astryx-card-button" onClick={choice.onClick}>
        <Card padding={5} height="100%" elevation="low">
          <VStack gap={4} vAlign="between" height="100%">
            <HStack gap={3} vAlign="start">
              <StackItem size="static">
                <span className="choice-icon" aria-hidden="true"><NavIcon name={choice.icon} /></span>
              </StackItem>
              <StackItem size="fill">
                <VStack gap={2}>
                  <Heading level={3}>{choice.title}</Heading>
                  <Text type="supporting" color="secondary">{choice.description}</Text>
                </VStack>
              </StackItem>
            </HStack>
            <HStack hAlign="end" vAlign="center" gap={1}>
              <Text type="supporting" weight="semibold" color="accent">登録へ</Text>
              <Text type="supporting" color="accent" aria-hidden="true"><ArrowRight size={16} strokeWidth={1.8} /></Text>
            </HStack>
          </VStack>
        </Card>
      </button>
    ))}
  </section>
}
