import type {
  BrowserId,
  ExplorerBrowser,
  ExplorerProfile,
  ExplorerProfilesConfig,
} from '../../kernel/core/explorer-profiles'

import { createRoute } from '@tanstack/react-router'
import { UpdateIcon } from '@radix-ui/react-icons'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Route as RootRoute } from '../__root'

import { HomeBreadcrumb } from '../../components/navigations/breadcrumb/home'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '../../components/ui/breadcrumb'
import { Button } from '../../components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../components/ui/card'
import { XboxIcon } from '../../components/icons/xbox'
import { Checkbox } from '../../components/ui/checkbox'
import { Input } from '../../components/ui/input'
import { Switch } from '../../components/ui/switch'

import { useGetAccounts } from '../../hooks/accounts'
import { useGetGroups } from '../../hooks/groups'

import { cn, parseCustomDisplayName } from '../../lib/utils'

export const Route = createRoute({
  getParentRoute: () => RootRoute,
  path: '/explorer-profiles',
  component: () => {
    const { t } = useTranslation(['sidebar'])

    return (
      <>
        <Breadcrumb>
          <BreadcrumbList>
            <HomeBreadcrumb />
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>{t('explorer-profiles.title')}</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        <ExplorerProfilesPage />
      </>
    )
  },
})

const BROWSER_SHORT: Record<BrowserId, string> = {
  chrome: 'Chrome',
  edge: 'Edge',
  brave: 'Brave',
}

function ExplorerProfilesPage() {
  const { accountsArray, accountList } = useGetAccounts()
  const { getGroupTagsByAccountId } = useGetGroups()

  const [loading, setLoading] = useState(true)
  const [browsers, setBrowsers] = useState<Array<ExplorerBrowser>>([])
  const [profiles, setProfiles] = useState<Array<ExplorerProfile>>([])
  const [config, setConfig] = useState<ExplorerProfilesConfig | null>(null)
  const [urlDraft, setUrlDraft] = useState('')
  const [selected, setSelected] = useState<Array<string>>([])
  const [opening, setOpening] = useState(false)
  const [newName, setNewName] = useState('')
  const [newBrowser, setNewBrowser] = useState<BrowserId | ''>('')
  const [deleteArmed, setDeleteArmed] = useState<string | null>(null)

  const refresh = async () => {
    setLoading(true)

    try {
      const data = await window.electronAPI.explorerProfilesList()

      setBrowsers(data.browsers)
      setProfiles(data.profiles)
      setConfig(data.config)
      setUrlDraft(data.config.url)
      setSelected((prev) =>
        prev.filter((key) => data.profiles.some((item) => item.key === key)),
      )
      setNewBrowser(
        (prev) =>
          prev || data.browsers.find((item) => item.installed)?.id || '',
      )
    } catch (error) {
      toast.error((error as Error)?.message ?? 'Could not read the profiles.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    refresh()
  }, [])

  useEffect(() => {
    if (!deleteArmed) return
    const timeout = setTimeout(() => setDeleteArmed(null), 5_000)
    return () => clearTimeout(timeout)
  }, [deleteArmed])

  const saveConfig = async (
    patch: Parameters<typeof window.electronAPI.explorerProfilesSaveConfig>[0],
  ) => {
    try {
      setConfig(await window.electronAPI.explorerProfilesSaveConfig(patch))
    } catch {
      toast.error('Could not save.')
    }
  }

  const installedBrowsers = browsers.filter((item) => item.installed)

  const groups = useMemo(() => {
    const aerial = profiles.filter((item) => item.kind === 'aerial')
    const byBrowser = installedBrowsers.map((browser) => ({
      id: browser.id as string,
      title: browser.name,
      items: profiles.filter(
        (item) => item.kind === 'browser' && item.browser === browser.id,
      ),
    }))

    return [
      { id: 'aerial', title: 'Aerial profiles', items: aerial },
      ...byBrowser,
    ]
  }, [profiles, browsers])

  const linkedAccountId = (key: string) => config?.links[key] ?? ''

  const allTags = useMemo(() => {
    const tags = new Set<string>()

    Object.values(config?.links ?? {}).forEach((accountId) => {
      getGroupTagsByAccountId(accountId).forEach((tag) => tags.add(tag))
    })

    return [...tags].sort((a, b) => a.localeCompare(b))
  }, [config, getGroupTagsByAccountId])

  const toggle = (key: string) => (checked: boolean) => {
    setSelected((prev) =>
      checked ? [...new Set([...prev, key])] : prev.filter((item) => item !== key),
    )
  }

  const selectByTag = (tag: string) => {
    if (!tag) return

    const keys = profiles
      .filter((item) => {
        const accountId = linkedAccountId(item.key)
        return accountId && getGroupTagsByAccountId(accountId).includes(tag)
      })
      .map((item) => item.key)

    setSelected(keys)

    if (keys.length === 0) {
      toast.info(`No profile is linked to an account with the tag "${tag}".`)
    }
  }

  const handleLink = (key: string) => (accountId: string) => {
    const links = { ...(config?.links ?? {}) }

    if (accountId) {
      links[key] = accountId
    } else {
      delete links[key]
    }

    saveConfig({ links })
  }

  const handleOpen = async (keys: Array<string>) => {
    if (keys.length === 0 || opening) return

    setOpening(true)

    try {
      const result = await window.electronAPI.explorerProfilesOpen(keys)

      if (result.failed.length === 0) {
        toast.success(
          result.opened === 1
            ? 'Profile opened.'
            : `${result.opened} profiles opened.`,
        )
      } else {
        toast.warning(
          `${result.opened} opened, ${result.failed.length} failed: ${result.failed[0]?.error}`,
        )
      }
    } catch (error) {
      toast.error((error as Error)?.message ?? 'Could not open the profiles.')
    } finally {
      setOpening(false)
    }
  }

  const handleCreate = async () => {
    if (!newName.trim() || !newBrowser) return

    const result = await window.electronAPI.explorerProfilesCreate(
      newName,
      newBrowser,
    )

    if (result.ok) {
      toast.success(
        `Profile "${newName.trim()}" created. Open it once and sign in to your Microsoft account; it stays signed in.`,
      )
      setNewName('')
      refresh()
    } else {
      toast.error(result.error ?? 'Could not create the profile.')
    }
  }

  const handleDelete = (profile: ExplorerProfile) => async () => {
    if (deleteArmed !== profile.key) {
      setDeleteArmed(profile.key)
      return
    }

    setDeleteArmed(null)

    const result = await window.electronAPI.explorerProfilesDelete(
      profile.key.slice('aerial:'.length),
    )

    if (result.ok) {
      toast.success(`Profile "${profile.name}" deleted.`)
      refresh()
    } else {
      toast.error(result.error ?? 'Could not delete the profile.')
    }
  }

  return (
    <div className="flex flex-grow">
      <div className="flex flex-col gap-5 items-center mb-14 w-full">
        <Card className="max-w-3xl w-full">
          <CardHeader className="pb-4">
            <div className="flex flex-wrap gap-3 items-start justify-between">
              <div>
                <CardTitle className="flex gap-2 items-center">
                  Explorer Profiles
                  <XboxIcon className="shrink-0 size-6" />
                </CardTitle>
                <CardDescription>
                  Open several browser profiles at once, each one with its own
                  Microsoft account, e.g. to play Fortnite on Xbox Cloud
                  Gaming with many accounts.
                </CardDescription>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={refresh}
                disabled={loading}
              >
                {loading ? <UpdateIcon className="animate-spin size-4" /> : 'Refresh'}
              </Button>
            </div>
          </CardHeader>

          <CardContent className="space-y-5">
            {/* Settings */}
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label
                  className="font-medium text-sm"
                  htmlFor="explorer-url"
                >
                  Page to open
                </label>
                <div className="flex gap-2">
                  <Input
                    id="explorer-url"
                    value={urlDraft}
                    onChange={(event) => setUrlDraft(event.target.value)}
                    onBlur={() => {
                      if (config && urlDraft.trim() !== config.url) {
                        saveConfig({ url: urlDraft })
                      }
                    }}
                    placeholder="https://play.xbox.com/..."
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    className="h-10 shrink-0"
                    onClick={() => {
                      setUrlDraft('')
                      saveConfig({ url: '' })
                    }}
                    title="Back to Fortnite on Xbox Cloud Gaming"
                  >
                    Reset
                  </Button>
                </div>
              </div>
              <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                <label className="flex gap-2 items-center">
                  <Switch
                    checked={config?.tile ?? true}
                    onCheckedChange={(tile) => saveConfig({ tile })}
                  />
                  Tile the windows on screen
                </label>
                <label className="flex gap-2 items-center">
                  <Switch
                    checked={config?.appMode ?? false}
                    onCheckedChange={(appMode) => saveConfig({ appMode })}
                  />
                  Clean window (no tabs, address bar or extension icons)
                </label>
              </div>
            </div>

            {/* Toolbar */}
            <div className="border-t flex flex-wrap gap-2 items-center pt-4">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setSelected(profiles.map((item) => item.key))}
                disabled={profiles.length === 0}
              >
                Select all
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setSelected([])}
                disabled={selected.length === 0}
              >
                Select none
              </Button>
              {allTags.length > 0 && (
                <select
                  className="bg-background border border-input h-9 px-2 rounded-md text-sm"
                  value=""
                  onChange={(event) => selectByTag(event.target.value)}
                >
                  <option value="">Select by tag...</option>
                  {allTags.map((tag) => (
                    <option
                      key={tag}
                      value={tag}
                    >
                      {tag}
                    </option>
                  ))}
                </select>
              )}
              <Button
                size="sm"
                className="gap-1.5 ml-auto"
                onClick={() => handleOpen(selected)}
                disabled={selected.length === 0 || opening}
              >
                {opening && <UpdateIcon className="animate-spin size-4" />}
                Open selected ({selected.length})
              </Button>
            </div>

            {!loading && installedBrowsers.length === 0 && (
              <p className="text-muted-foreground text-sm">
                No Chrome, Edge or Brave found on this PC.
              </p>
            )}

            {/* Profiles */}
            {groups.map((group) => (
              <section
                key={group.id}
                className="space-y-2"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-sm">{group.title}</h3>
                  <span className="text-muted-foreground text-xs">
                    {group.items.length}
                  </span>
                </div>

                {group.items.length === 0 && group.id === 'aerial' && (
                  <p className="border p-3 rounded-md text-muted-foreground text-xs">
                    Profiles that Aerial keeps apart from your own browser.
                    Create one below, open it once and sign in to its
                    Microsoft account.
                  </p>
                )}

                {group.items.map((profile) => {
                  const isSelected = selected.includes(profile.key)
                  const accountId = linkedAccountId(profile.key)

                  return (
                    <div
                      key={profile.key}
                      className={cn(
                        'border flex flex-wrap gap-3 items-center p-2.5 rounded-md',
                        isSelected && 'border-primary/60 bg-primary/5',
                      )}
                    >
                      <Checkbox
                        checked={isSelected}
                        onCheckedChange={(value) => toggle(profile.key)(value === true)}
                      />
                      <Avatar profile={profile} />
                      <div className="flex-1 min-w-32">
                        <p className="font-medium text-sm truncate">
                          {profile.name}
                        </p>
                        <p className="text-muted-foreground text-xs truncate">
                          {profile.kind === 'aerial'
                            ? `Aerial · ${BROWSER_SHORT[profile.browser]}`
                            : (profile.email ?? profile.directory)}
                        </p>
                      </div>
                      <select
                        className="bg-background border border-input h-8 max-w-44 px-2 rounded-md text-xs"
                        value={accountId}
                        onChange={(event) =>
                          handleLink(profile.key)(event.target.value)
                        }
                        title="Aerial account used in this profile"
                      >
                        <option value="">No account linked</option>
                        {accountsArray.map((account) => (
                          <option
                            key={account.accountId}
                            value={account.accountId}
                          >
                            {parseCustomDisplayName(account)}
                          </option>
                        ))}
                        {accountId && !accountList[accountId] && (
                          <option value={accountId}>(removed account)</option>
                        )}
                      </select>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="h-8"
                        onClick={() => handleOpen([profile.key])}
                        disabled={opening}
                      >
                        Open
                      </Button>
                      {profile.kind === 'aerial' && (
                        <Button
                          size="sm"
                          variant={
                            deleteArmed === profile.key ? 'destructive' : 'ghost'
                          }
                          className="h-8"
                          onClick={handleDelete(profile)}
                          title="Delete this profile and everything saved in it"
                        >
                          {deleteArmed === profile.key ? 'Confirm delete' : 'Delete'}
                        </Button>
                      )}
                    </div>
                  )
                })}
              </section>
            ))}

            {/* New Aerial profile */}
            {installedBrowsers.length > 0 && (
              <div className="border-t pt-4 space-y-2">
                <p className="font-semibold text-sm">New Aerial profile</p>
                <form
                  className="flex flex-wrap gap-2"
                  onSubmit={(event) => {
                    event.preventDefault()
                    handleCreate()
                  }}
                >
                  <Input
                    className="flex-1 min-w-40"
                    value={newName}
                    maxLength={40}
                    onChange={(event) => setNewName(event.target.value)}
                    placeholder="Name, e.g. the account it is for"
                  />
                  <select
                    className="bg-background border border-input h-10 px-2 rounded-md text-sm"
                    value={newBrowser}
                    onChange={(event) =>
                      setNewBrowser(event.target.value as BrowserId)
                    }
                  >
                    {installedBrowsers.map((browser) => (
                      <option
                        key={browser.id}
                        value={browser.id}
                      >
                        {browser.name}
                      </option>
                    ))}
                  </select>
                  <Button
                    type="submit"
                    className="h-10"
                    disabled={!newName.trim() || !newBrowser}
                  >
                    Create
                  </Button>
                </form>
                <p className="text-muted-foreground text-xs">
                  Each one is a separate browser data folder inside Aerial
                  (about 100–300 MB once used). Deleting it removes everything
                  saved in it, including the sign-in.
                </p>
              </div>
            )}

            <p className="text-muted-foreground text-xs">
              Xbox Cloud Gaming allows one stream per Microsoft account, so
              each profile needs a different one. If a profile already has a
              window open, the browser may ignore the tile position for it.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function Avatar({ profile }: { profile: ExplorerProfile }) {
  if (profile.picture) {
    return (
      <img
        src={profile.picture}
        alt=""
        className="rounded-full shrink-0 size-8"
      />
    )
  }

  return (
    <div
      className="flex font-bold items-center justify-center rounded-full shrink-0 size-8 text-sm text-white"
      style={{ backgroundColor: profile.color ?? '#555' }}
    >
      {profile.name.trim().charAt(0).toUpperCase() || '?'}
    </div>
  )
}
