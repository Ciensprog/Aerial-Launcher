import { createRoute } from '@tanstack/react-router'
import { Info } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Route as RootRoute } from '../../__root'

import { HomeBreadcrumb } from '../../../components/navigations/breadcrumb/home'
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '../../../components/ui/alert'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '../../../components/ui/breadcrumb'
// import { Button } from '../../../components/ui/button'

import { InviteCard } from './-invite'
import { PartyActionsGrid } from './-party-actions'

import { useClaimedRewardsNotifications } from './-hooks'

export const Route = createRoute({
  getParentRoute: () => RootRoute,
  path: '/stw-operations/party',
  component: RouteComponent,
})

export function RouteComponent() {
  const { t } = useTranslation(['sidebar', 'stw-operations'])

  useClaimedRewardsNotifications()

  return (
    <>
      <Breadcrumb>
        <BreadcrumbList>
          <HomeBreadcrumb />
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>{t('stw-operations.title')}</BreadcrumbPage>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>
              {t('stw-operations.options.party')}
            </BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <div className="flex flex-grow">
        <div className="flex items-start justify-center w-full">
          <div className="flex flex-col items-center max-w-4xl space-y-5 w-full">
            <PartyActionsGrid />

            <InviteCard />

            <Alert className="border-0 border-l-4 max-w-lg rounded-none w-full">
              <Info className="h-4 w-4" />
              <AlertTitle>{t('party.note.title', { ns: 'stw-operations' })}</AlertTitle>
              <AlertDescription>
                {t('party.note.description', { ns: 'stw-operations' })}
              </AlertDescription>
            </Alert>
          </div>
        </div>
      </div>
    </>
  )
}
