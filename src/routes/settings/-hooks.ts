import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { useShallow } from 'zustand/react/shallow'

import { useSettingsStore } from '../../state/settings/main'

import { settingsSchema } from '../../lib/validations/schemas/settings'
import { toast } from '../../lib/notifications'

export function useSetupForm() {
  const { t } = useTranslation(['settings'])

  const {
    autoDailyQuests,
    claimingRewards,
    clearBrXpRewards,
    customProcess,
    missionInterval,
    epicGamesDir,
    epicGamesExtraDirs,
    path,
    systemTray,
    userAgent,
  } = useSettingsStore(
    useShallow((state) => ({
      autoDailyQuests: state.autoDailyQuests,
      claimingRewards: state.claimingRewards,
      clearBrXpRewards: state.clearBrXpRewards,
      customProcess: state.customProcess,
      missionInterval: state.missionInterval,
      epicGamesDir: state.epicGamesDir,
      epicGamesExtraDirs: state.epicGamesExtraDirs,
      path: state.path,
      systemTray: state.systemTray,
      userAgent: state.userAgent,
    })),
  )
  const form = useForm<
    z.input<typeof settingsSchema>,
    unknown,
    z.output<typeof settingsSchema>
  >({
    resolver: zodResolver(settingsSchema),
    values: {
      // Must be included: the settings file is overwritten on save, so
      // omitting it here silently re-enabled Auto Daily Quests on restart
      autoDailyQuests,
      claimingRewards,
      clearBrXpRewards,
      customProcess,
      missionInterval,
      epicGamesDir,
      epicGamesExtraDirs,
      path,
      systemTray,
      userAgent,
    },
  })

  const onDetectPath = async () => {
    const result = await window.electronAPI.detectGamePath()

    form.setValue('path', result.path, {
      shouldDirty: true,
      shouldTouch: true,
      shouldValidate: true,
    })
    onSubmit({
      ...(form.getValues() as z.output<typeof settingsSchema>),
      path: result.path,
    })
  }

  const onSubmit = (values: z.infer<typeof settingsSchema>) => {
    window.electronAPI.updateSettings({
      ...values,
    })

    toast(t('form.submit.status.success'))
  }

  return {
    form,
    onDetectPath,
    onSubmit,
  }
}
