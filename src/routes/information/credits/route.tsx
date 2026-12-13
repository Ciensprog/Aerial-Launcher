import type { MouseEvent } from 'react'

import { createRoute } from '@tanstack/react-router'
import { ExternalLink } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import packageJson from '../../../../package.json'

import { Route as RootRoute } from '../../__root'

import { HomeBreadcrumb } from '../../../components/navigations/breadcrumb/home'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '../../../components/ui/breadcrumb'

import { useFnnyHandleActions } from './-hooks'

import { whatIsThis } from '../../../lib/callbacks'
import { cn } from '../../../lib/utils'

const links = {
  kuda: 'https://www.youtube.com/@kuda9098',
  LeleDerGrasshalmi:
    'https://github.com/LeleDerGrasshalmi/FortniteEndpointsDocumentation',
  HyperionCSharp: 'https://github.com/HyperionCSharp/EpicGamesAPIDocs',
  SaseQ: 'https://github.com/SaseQ',
  PRO100KatYT: 'https://github.com/PRO100KatYT',
  Vz: 'https://github.com/AlekxanderVz',
  eric_guest1: '',
}

type HistoryGroup = {
  version: string
  items: Array<[date: string, text: string]>
}

const history: Record<'Ciensprog' | 'kuda' | 'Vz', Array<HistoryGroup>> = {
  Ciensprog: [
    {
      version: 'v1.1.0 - v1.3.0 (March - May 2024)',
      items: [
        ['Mar 30', 'First release of Aerial Launcher'],
        ['Apr 23', 'Exchange codes generated with launcherAppClient2'],
        ['Apr 29', 'Hide sensitive data'],
        ['May 3', 'Custom display names for accounts'],
      ],
    },
    {
      version: 'v1.4.0 - v1.8.0 (May - August 2024)',
      items: [
        ['May 12', 'Account groups and tags'],
        ['May 14', 'Save Quests'],
        ['Jul 1', 'Party management'],
        ['Jul 5', 'Homebase Name'],
        ['Jul 9', 'Advanced Mode (developer features)'],
        ['Jul 27', 'XP Boosts management'],
        ['Jul 28', 'Recently invited players'],
        ['Aug 12', 'Auto kick and auto claim'],
        ['Aug 25', 'Auto-pin Urns'],
        ['Aug 27', 'Device Auth management'],
      ],
    },
    {
      version: 'v1.9.0 - v1.10.1 (October 2024 - January 2025)',
      items: [
        ['Oct 7', 'Redeem Codes'],
        ['Oct 10', 'V-Bucks Information'],
        ['Nov 2', 'More app settings'],
        ['Nov 3', 'Account ordering'],
        ['Nov 17', 'Current Alerts'],
        ['Jan 6', 'Translations (internationalization)'],
      ],
    },
    {
      version: 'v1.11.0 - v1.11.1 (April 2025)',
      items: [['Apr 22', 'Auto Llamas']],
    },
    {
      version: 'v1.12.0 - v1.12.3 (May 2025 - March 2026)',
      items: [
        ['May 1', 'Kill custom processes'],
        [
          'Feb 15',
          'Taxi Service, reload service, new token generation and detect path button',
        ],
        ['Feb 16', 'Resources loaded locally, mission sync and automatic restart'],
        ['Feb 20', 'Auto kick detection fixes'],
        ['Mar 20', 'Automation fixes and new resources'],
      ],
    },
    {
      version: 'v1.14.0 (December 2026)',
      items: [['Dec 10', 'Friends Management merged']],
    },
  ],
  kuda: [
    {
      version: 'v1.13.0 (November 2026)',
      items: [
        [
          'Nov 11',
          'Epic Games Launcher v2 support, 30 s timeout on Epic requests, auto kick/claim keeps running after a failed request',
        ],
        [
          'Nov 11',
          'Fixes for exchange-code login, display names, free llamas, world info and the Auto Daily Quests setting',
        ],
        [
          'Nov 18',
          'Games Launcher improvements and Appearance settings (themes, accents, sidebar order)',
        ],
        ['Nov 19', 'Translations for all languages for the new features'],
      ],
    },
    {
      version: 'v1.14.0 - v1.14.2 (December 2026)',
      items: [
        [
          'Dec 10',
          'Release 1.14.0: EOS party fixes, STW Shop, Friends Management and updated dependencies',
        ],
        ['Dec 10', 'Friends Management made read-only (1.14.1)'],
        [
          'Dec 10',
          'Info tips above the sidebar and installer from 324 MB to 166 MB (1.14.2)',
        ],
      ],
    },
    {
      version: 'v1.14.3 (December 2026)',
      items: [
        [
          'Dec 11',
          'Party page back to the 1.13 layout with the Claim Rewards card',
        ],
        ['Dec 12', 'Auto-kick checked and fixed on real missions'],
        ['Dec 12', 'STW Shop top bar with Buy all and a cart'],
        [
          'Dec 12',
          'Friends Management: accept/decline all, Friends since, Find player, remove all, friend info panel, outgoing requests and blocklist',
        ],
        ['Dec 12', 'Launching Fortnite installed with the new Epic Games Launcher'],
        ['Dec 12', 'Explorer Profiles'],
        [
          'Dec 12',
          'Settings: remove accounts and check if their device auths still work',
        ],
        ['Dec 12', 'Home: Customize as a gear button'],
        ['Dec 12', 'Credits with change history'],
        [
          'Dec 12',
          'V-Bucks Grind: V-Bucks left today per account, grid view, Copy image, Hide names, Founders only',
        ],
        [
          'Dec 12',
          'Keyboard Binding: global shortcuts for kick, claim, invite, custom status, taxi and auto-kick, with sound',
        ],
        ['Dec 12', 'Fixes for the Alerts Overview crash and the sidebar badges'],
      ],
    },
    {
      version: 'v1.14.4 (December 2026)',
      items: [
        ['Dec 13', 'Fix for the crash when opening Filters on Alerts Overview'],
      ],
    },
  ],
  Vz: [
    {
      version: 'v1.14.0 (December 2026)',
      items: [
        ['Dec 7', 'Fixes and new features'],
        ['Dec 8', 'Auto-kick fix'],
        ['Dec 8', 'Automation and STW Shop improvements'],
        ['Dec 9', 'Auto daily quests fix'],
        ['Dec 9', 'Taxi service fixes and taxi reminder'],
      ],
    },
  ],
}

function ChangeHistory({ groups }: { groups: Array<HistoryGroup> }) {
  return (
    <details className="group mt-2 text-sm">
      <summary className="cursor-pointer select-none text-muted-foreground hover:text-foreground w-fit">
        Changes
      </summary>
      <div className="border-l mt-2 pl-3 space-y-3">
        {groups.map((group) => (
          <div key={group.version}>
            <div className="font-semibold">{group.version}</div>
            <ul className="mt-1 space-y-1">
              {group.items.map(([date, text]) => (
                <li
                  key={`${date}-${text}`}
                  className="flex gap-2"
                >
                  <span className="shrink-0 text-muted-foreground w-12">
                    {date}
                  </span>
                  <span>{text}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </details>
  )
}

export const Route = createRoute({
  getParentRoute: () => RootRoute,
  path: '/information/credits',
  component: ComponentRoute,
})

export function ComponentRoute() {
  const { t } = useTranslation(['general'])

  const { handleEricDejaDeJoder, handleFreshAttrs, handleSick } =
    useFnnyHandleActions()

  const openURL = (url: string) => (event: MouseEvent) => {
    event.preventDefault()
    window.electronAPI.openExternalURL(url)
  }

  return (
    <>
      <Breadcrumb>
        <BreadcrumbList>
          <HomeBreadcrumb />
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>{t('credits')}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <div className="flex flex-grow">
        <div className="flex w-full">
          <div
            className={cn(
              'flex flex-col max-w-md mb-5',
              '[&_.list]:space-y-5 [&_.list]:w-full',
              '[&_.link]:gap-1 [&_.link]:inline-flex [&_.link]:items-center [&_.link]:text-muted-foreground [&_.link:hover]:text-muted-foreground/80',
            )}
          >
            <h2 className="mb-5 text-3xl">Credits</h2>
            <ul className="list">
              <li className="item">
                <a
                  href={packageJson.repository.url}
                  className="link"
                  onClick={openURL(packageJson.repository.url)}
                  onAuxClick={whatIsThis()}
                >
                  Ciensprog <ExternalLink className="h-3 w-3" />
                </a>
                <div>The one and only developer of Aerial Launcher.</div>
                <ChangeHistory groups={history.Ciensprog} />
              </li>
              <li className="item">
                <a
                  href={links.kuda}
                  className="link"
                  onClick={openURL(links.kuda)}
                  onAuxClick={whatIsThis()}
                >
                  Kuda <ExternalLink className="h-3 w-3" />
                </a>
                <div>
                  Helped with the logos, design and suggested many cool
                  features along the way. Lleva meses con la misma{' '}
                  <span onClick={handleSick}>tos ☠️</span>
                </div>
                <ChangeHistory groups={history.kuda} />
              </li>
              <li className="item">
                <a
                  href={links.LeleDerGrasshalmi}
                  className="link"
                  onClick={openURL(links.LeleDerGrasshalmi)}
                  onAuxClick={whatIsThis()}
                >
                  LeleDerGrasshalmi <ExternalLink className="h-3 w-3" />
                </a>{' '}
                and{' '}
                <a
                  href={links.HyperionCSharp}
                  className="link"
                  onClick={openURL(links.HyperionCSharp)}
                  onAuxClick={whatIsThis()}
                >
                  HyperionCSharp <ExternalLink className="h-3 w-3" />
                </a>
                <div>
                  Their endpoint list helped me a lot during the
                  development.
                </div>
              </li>
              <li className="item">
                <div>
                  <span className="text-muted-foreground">
                    MyNameIsPako
                  </span>{' '}
                  and{' '}
                  <span className="text-muted-foreground">Espiroaka</span>
                </div>
                <div>
                  Both helped me to test some things, fix some features and
                  share some assets, also they have a great community{' '}
                  <a
                    href="https://discord.gg/vphWQWFNf9"
                    className="link font-bold italic text-muted-foreground underline"
                    onClick={openURL('https://discord.gg/vphWQWFNf9')}
                    onAuxClick={whatIsThis()}
                  >
                    Mia <ExternalLink className="h-3 w-3" />
                  </a>{' '}
                  a dedicated Discord bot for Fortnite with many cool
                  features.
                </div>
              </li>
              <li className="item">
                <a
                  href={links.SaseQ}
                  className="link"
                  onClick={openURL(links.SaseQ)}
                  onAuxClick={whatIsThis()}
                >
                  SaseQ <ExternalLink className="h-3 w-3" />
                </a>{' '}
                and{' '}
                <a
                  href={links.PRO100KatYT}
                  className="link"
                  onClick={openURL(links.PRO100KatYT)}
                  onAuxClick={whatIsThis()}
                >
                  PRO100KatYT <ExternalLink className="h-3 w-3" />
                </a>
                <div>
                  Daily quests were implemented by SaseQ using research
                  done by PRO100KatYT.
                </div>
              </li>
              <li className="item">
                <a
                  href={links.Vz}
                  className="link"
                  onClick={openURL(links.Vz)}
                  onAuxClick={whatIsThis()}
                >
                  Vz <ExternalLink className="h-3 w-3" />
                </a>
                <div>
                  Fixed auto-kick and the taxi service, and improved
                  Automation, the STW Shop and the automatic daily quests.
                </div>
                <ChangeHistory groups={history.Vz} />
              </li>
            </ul>
            <h2 className="mb-5 mt-5 text-3xl">Greetings</h2>
            <ul className="list">
              <li className="item">
                <span
                  className="text-muted-foreground"
                  {...handleFreshAttrs}
                >
                  Fresh
                </span>
                <div>
                  I'd like to also thank Fresh for backing me with his
                  point of view through Aerial's development. He's been a
                  day1 supporter and helped me test features anytime I
                  needed. #Fresh4President
                </div>
              </li>
              <li className="item">
                <span
                  className="text-muted-foreground"
                  onClick={handleEricDejaDeJoder}
                >
                  eric_guest1
                </span>
                <div>
                  Eric helped me test some of the first versions of Aerial,
                  aswell as being many hours in voice chat sharing his
                  opinions and ideas about the project.
                </div>
              </li>
            </ul>
            <h2 className="mb-5 mt-5 text-3xl">Translations</h2>
            <p>
              Thank you for dedicating part of your time to translate
              Aerial to different languages 💖
            </p>
            <ul className="flex flex-col gap-1- mt-2">
              <li className="flex gap-2">
                <span className="text-muted-foreground">SayaGoodBye</span>•
                <div>Chinese (Simplified)</div>
              </li>
              <li className="flex gap-2">
                <span className="text-muted-foreground">stxfano</span>•
                <div>Italian</div>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </>
  )
}
