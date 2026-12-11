import { createRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { Route as RootRoute } from '../../__root'

import { HomeBreadcrumb } from '../../../components/navigations/breadcrumb/home'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '../../../components/ui/breadcrumb'

import { ClaimRewardsCard } from './-claim-rewards'
import { InviteCard } from './-invite'
import { KickAllPartyCard } from './-kick-all-party'
import { LeaveMissionCard } from './-leave-mission'
import { LeavePartyCard } from './-leave-party'

import { useClaimedRewardsNotifications } from './-hooks'

export const Route = createRoute({
  getParentRoute: () => RootRoute,
  path: '/stw-operations/party',
  component: RouteComponent,
})

export function RouteComponent() {
  const { t } = useTranslation(['sidebar'])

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
        <div className="flex items-center justify-center w-full">
          <div className="flex flex-col items-center py-4 space-y-5 w-full">
            {/* Stacked on narrow windows, side by side when there is room */}
            <div className="grid gap-5 max-w-lg px-4 w-full xl:grid-cols-3 xl:max-w-6xl">
              <KickAllPartyCard />
              <LeaveMissionCard />
              <LeavePartyCard />
            </div>
            <ClaimRewardsCard />
            <InviteCard />
          </div>
        </div>
      </div>
    </>
  )
}