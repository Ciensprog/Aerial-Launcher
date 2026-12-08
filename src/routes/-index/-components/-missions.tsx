import type { CSSProperties, PropsWithChildren } from 'react'
import type { WorldInfoMission } from '../../../types/data/advanced-mode/world-info'

import { UpdateIcon } from '@radix-ui/react-icons'
import { Image, SquareCheckBigIcon, SquareIcon } from 'lucide-react'
import { domToBlob } from 'modern-screenshot'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { rarities } from '../../../config/constants/resources'

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '../../../components/ui/accordion'
import { Button } from '../../../components/ui/button'

import { useAlertsDoneMarkedActions } from '../../../hooks/alerts/alerts-done'

import { useAccountListStore } from '../../../state/accounts/list'

import { numberWithCommaSeparator } from '../../../lib/parsers/numbers'
import { toast } from '../../../lib/notifications'
import { assets } from '../../../lib/repository'
import { cn } from '../../../lib/utils'

export function MissionsContainer({
  children,
  className,
}: PropsWithChildren<{
  className?: string
}>) {
  return (
    <Accordion
      className={cn(
        'missions-grid gap-0.5 grid grid-cols-1',
        '[&_.item]:border-b-0',
        '[&_.img-rarity]:flex-shrink-0 [&_.img-rarity:not(.img-small)]:size-4 [&_.img-rarity]:size-3',
        '[&_.img-type]:flex-shrink-0 [&_.img-type]:size-6',
        '[&_.img-modifier]:flex-shrink-0 [&_.img-modifier]:size-6',
        '[&_.img-alert]:flex-shrink-0 [&_.img-alert]:size-4',
        '[&_.power]:border [&_.power]:flex-shrink-0 [&_.power]:pl-0.5 [&_.power]:pr-2 [&_.power]:py-1 [&_.power]:rounded [&_.power]:text-xs',
        className,
      )}
      type="multiple"
    >
      {children}
    </Accordion>
  )
}

export function MissionItem({
  data,
  children,
  className,
  hideCompletedCheck,
  hideScreenshotButton,
}: PropsWithChildren<{
  className?: string
  data: WorldInfoMission
  hideCompletedCheck?: boolean
  hideScreenshotButton?: boolean
}>) {
  const { t } = useTranslation(['alerts'], {
    keyPrefix: 'information',
  })

  const {
    raw: {
      mission: { missionGuid },
    },
    ui: { alert, mission, powerLevel },
  } = data

  const selected = useAccountListStore((state) => state.selected)
  const { isCompleted, toggleCompleted } = useAlertsDoneMarkedActions({
    accountId: selected,
    missionGuid,
  })

  return (
    <div className="flex gap-1.5 items-start min-w-0">
      <div
        className={cn('flex gap-1 items-start rounded w-full min-w-0', {
          'bg-[rgb(52_211_117_/_10%)]': isCompleted && !hideCompletedCheck,
        })}
      >
        {selected !== null && !hideCompletedCheck && (
          <Button
            className={cn(
              'shrink-0 size-7 text-muted-foreground/60 hover:!bg-transparent',
              {
                '!text-[var(--zone-color-stonewood)]': isCompleted,
              },
            )}
            size="icon"
            variant="ghost"
            onClick={toggleCompleted}
          >
            {isCompleted ? (
              <SquareCheckBigIcon size={14} />
            ) : (
              <SquareIcon size={14} />
            )}
          </Button>
        )}

        <AccordionItem
          className={cn('item w-full min-w-0', className)}
          id={`mission-${missionGuid}`}
          value={missionGuid}
        >
          <AccordionTrigger className="trigger bg-muted-foreground/5 pr-2 py-0 rounded hover:bg-muted-foreground/15 hover:no-underline min-w-0">
            <span className="mission-preview flex flex-1 gap-1 items-center min-w-0 overflow-hidden px-2 py-0.5">
              {!mission.zone.iconUrl ? (
                <span
                  className={cn(
                    'border border-opacity-40 flex flex-shrink-0 font-bold items-center justify-center relative rounded size-5 text-xs uppercase',
                    'border-[color:var(--zone-color)] text-[color:var(--zone-color)]',
                  )}
                  style={
                    {
                      '--zone-color': mission.zone.color,
                    } as CSSProperties
                  }
                >
                  {mission.zone.letter}
                </span>
              ) : (
                <img
                  src={mission.zone.iconUrl}
                  className="img-type"
                />
              )}
              <img
                src={mission.zone.type.imageUrl}
                className="img-type"
              />
              <span className="power">⚡{powerLevel}</span>
              {children}
            </span>
          </AccordionTrigger>

          <AccordionContent className="px-4 py-2">
            <div className="border-l-8 border-l-muted-foreground/10 pl-2 text-sm">
              <div className="inline-flex gap-1">
                <span className="flex-shrink-0 text-muted-foreground">
                  {t('tile-index')}
                </span>
                {data.raw.mission.tileIndex}
              </div>
              <div className="flex flex-col">
                <div className="inline-flex gap-1">
                  <span className="flex-shrink-0 text-muted-foreground">
                    {t('alert-guid')}
                  </span>
                  {alert.rewards.length > 0
                    ? data.raw.alert?.missionAlertGuid ?? 'N/A'
                    : 'N/A'}
                </div>
                <div className="inline-flex gap-1">
                  <span className="flex-shrink-0 text-muted-foreground">
                    {t('mission-guid')}
                  </span>
                  {data.raw.mission.missionGuid ?? 'N/A'}
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 items-start my-2">
              {alert.rewards.length > 0 && (
                <section>
                  <h2>{t('alert-rewards')}</h2>
                  <div className="flex flex-col mt-1">
                    {alert.rewards.map((reward) => (
                      <div
                        className="flex gap-1 items-center"
                        key={reward.itemId}
                      >
                        <img
                          src={assets('alert')}
                          className="img-alert"
                        />
                        <div className="flex gap-1 items-center">
                          <img
                            src={reward.imageUrl}
                            className="img-type"
                          />
                          {reward.quantity <= 1
                            ? ''
                            : numberWithCommaSeparator(reward.quantity)}
                          <SchematicRarity reward={reward} />
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <div className="gap-2 grid grid-cols-1">
                {mission.rewards.length > 0 && (
                  <section>
                    <h2>{t('base-rewards')}</h2>
                    <div className="flex flex-wrap gap-x-1 gap-y-1 mt-1">
                      {mission.rewards.map((reward) => (
                        <div
                          className="flex gap-1 items-center"
                          key={reward.itemId}
                        >
                          <img
                            src={reward.imageUrl}
                            className="img-type"
                          />
                          {reward.quantity > 1
                            ? `${reward.quantity}x`
                            : ''}
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {mission.modifiers.length > 0 && (
                  <section>
                    <h2>{t('modifiers')}</h2>
                    <div className="flex flex-wrap gap-x-1 gap-y-1 mt-1">
                      {mission.modifiers.map((modifier) => (
                        <div
                          className="flex gap-1 items-center"
                          key={modifier.id}
                        >
                          <img
                            src={modifier.imageUrl}
                            className="img-modifier"
                          />
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            </div>
          </AccordionContent>
        </AccordionItem>
      </div>

      {!hideScreenshotButton && (
        <ScreenshotButton id={`mission-${missionGuid}`} />
      )}
    </div>
  )
}

function ScreenshotButton({ id }: { id: string }) {
  const { t } = useTranslation(['general'])

  const [isLoading, setIsLoading] = useState(false)

  const handleGeneration = async () => {
    if (isLoading) {
      return
    }

    let $element = document.getElementById(id)

    if ($element?.getAttribute('data-state') === 'closed') {
      $element = document.querySelector(`#${id} .mission-preview`)
    }

    if (!$element) {
      return
    }

    setIsLoading(true)

    try {
      const data = await domToBlob($element, {
        backgroundColor: 'hsl(240 3% 6%)',
        type: 'image/png',
      })

      await window.navigator.clipboard.write([
        new ClipboardItem({
          'image/png': data,
        }),
      ])

      toast(t('validations.screenshot.success'))

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      toast(t('validations.screenshot.error'))
    }

    setIsLoading(false)
  }

  return (
    <div className="flex-shrink-0">
      <Button
        className="p-0 size-7"
        variant="ghost"
        onClick={handleGeneration}
      >
        {isLoading ? (
          <UpdateIcon className="animate-spin h-4" />
        ) : (
          <Image className="size-5 text-muted-foreground" />
        )}
      </Button>
    </div>
  )
}

export function SchematicRarity({
  preview,
  reward,
}: {
  preview?: boolean
  reward: WorldInfoMission['ui']['alert']['rewards'][number]
}) {
  return (
    reward.type === 'trap' &&
    rarities[reward.rarity] && (
      <span className="flex flex-shrink-0 items-center text-center text-muted-foreground">
        {!preview && '('}
        <img
          src={assets(reward.rarity)}
          className={cn('img-rarity', {
            'img-small': preview,
          })}
        />
        {!preview && ')'}
      </span>
    )
  )
}

export function Modifiers({
  data,
}: {
  data: WorldInfoMission['ui']['mission']['modifiers']
}) {
  return (
    data.length > 0 && (
      <>
        {' '}
        •
        <span className="flex flex-shrink-0 gap-0.5">
          {data.slice(0, 5).map((modifier) => (
            <img
              src={modifier.imageUrl}
              className="img-modifier"
              key={modifier.id}
            />
          ))}
        </span>
      </>
    )
  )
}