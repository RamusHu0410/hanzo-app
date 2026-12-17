import type { RailLink } from '@hanzo/ui/chat'
import { BookOpen, CalendarClock, History, LayoutTemplate, ListChecks, Plus, Workflow } from 'lucide-react'
import { flowPath, type FlowView } from './types'

const NEW_ID = 'new'

export function flowNav(
  activeView: FlowView,
  move: (to: string) => void,
  t: (k: string) => string = (k) => k,
): { id: string; label: string; links: RailLink[] }[] {
  return [
    {
      id: 'flow',
      label: '',
      links: [
        {
          id: NEW_ID,
          label: t('New flow'),
          active: false,
          icon: <Plus size={16} aria-hidden />,
          onPress: () => move(flowPath('new')),
        },
        {
          id: 'flows',
          label: t('Active flows'),
          active: activeView === 'canvas',
          icon: <Workflow size={16} aria-hidden />,
          onPress: () => move(flowPath('')),
        },
        {
          id: 'knowledge',
          label: t('Knowledge'),
          active: activeView === 'knowledge',
          icon: <BookOpen size={16} aria-hidden />,
          onPress: () => move(flowPath('knowledge')),
        },
        {
          id: 'scheduled',
          label: t('Scheduled'),
          active: activeView === 'scheduled',
          icon: <CalendarClock size={16} aria-hidden />,
          onPress: () => move(flowPath('scheduled')),
        },
        {
          id: 'runs',
          label: t('Run history'),
          active: activeView === 'runs',
          icon: <History size={16} aria-hidden />,
          onPress: () => move(flowPath('runs')),
        },
        {
          id: 'templates',
          label: t('Templates'),
          active: activeView === 'templates',
          icon: <LayoutTemplate size={16} aria-hidden />,
          onPress: () => move(flowPath('templates')),
        },
        {
          id: 'ops',
          label: t('Operations'),
          active: activeView === 'ops',
          icon: <ListChecks size={16} aria-hidden />,
          onPress: () => move(flowPath('ops')),
        },
      ],
    },
  ]
}
