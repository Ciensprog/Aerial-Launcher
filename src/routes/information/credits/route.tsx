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
                <div>Contributed to v1.14.0 (December 2026):</div>
                <ul className="list-disc mt-1 pl-5 text-sm">
                  <li>Dec 7: fixes and new features</li>
                  <li>Dec 8: auto-kick fix</li>
                  <li>Dec 8: Automation and STW Shop improvements</li>
                  <li>Dec 9: auto daily quests fix</li>
                  <li>Dec 9: taxi service fixes and taxi reminder</li>
                </ul>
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
