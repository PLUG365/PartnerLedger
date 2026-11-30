import {Archive, Building2, CircleHelp, ClipboardCheck, FilePlus2, Home, Image as ImageIcon, Menu, Settings2, Users, type LucideIcon} from 'lucide-react'

export type NavIconName = 'home' | 'add' | 'building' | 'approvals' | 'users' | 'archive' | 'image' | 'settings' | 'help' | 'panel-close' | 'panel-open'

export function NavIcon({name}: {name: NavIconName}) {
  const icons: Record<NavIconName, LucideIcon> = {
    home: Home,
    add: FilePlus2,
    building: Building2,
    approvals: ClipboardCheck,
    users: Users,
    archive: Archive,
    image: ImageIcon,
    settings: Settings2,
    help: CircleHelp,
    // メニューの開閉は、詳細パネルを開くボタン（パネル形）と見分けられるよう三本線にする。
    'panel-close': Menu,
    'panel-open': Menu,
  }
  const Icon = icons[name]
  return <Icon className="nav-icon" aria-hidden="true" focusable="false" strokeWidth={1.8} />
}
