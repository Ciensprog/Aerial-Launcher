import { UpdateIcon } from '@radix-ui/react-icons'
import {
  BellRing,
  Check,
  FileJson,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Combobox } from '../../../components/ui/extended/combobox'
import { Alert, AlertDescription } from '../../../components/ui/alert'
import { Button } from '../../../components/ui/button'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '../../../components/ui/card'

import {
  useGetAccounts,
  useGetSelectedAccount,
} from '../../../hooks/accounts'
import { useCustomizableMenuSettingsVisibility } from '../../../hooks/settings'
import { useInviteFriendsForm } from '../../../hooks/stw-operations/party'
import { useComboboxAccounts, useInviteActions } from './-hooks'
import { useGetTags } from '../../../hooks/tags'

import { cn, parseCustomDisplayName } from '../../../lib/utils'

const TAG_COLOR_PRESETS = [
  '#3b82f6',
  '#22c55e',
  '#f59e0b',
  '#ef4444',
  '#a855f7',
  '#ec4899',
  '#06b6d4',
]

const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/

export function InviteCard() {
  const { t } = useTranslation(['stw-operations', 'general'])

  const { tagList } = useGetTags()
  const { selected } = useGetSelectedAccount()
  const { accountList } = useGetAccounts()
  const { getMenuOptionVisibility } =
    useCustomizableMenuSettingsVisibility()

  const {
    inviteTags,
    launcherTags,
    sender,
    setInviteTags,
    setLauncherTags,
    setSender,
    setValue,
    value,
  } = useInviteFriendsForm()

  const { customFilter: accountFilter, options: accountOptions } =
    useComboboxAccounts({
      value: sender,
    })

  // Pre-select the top-bar account once if no sender has been chosen yet
  useEffect(() => {
    if (sender.length === 0 && selected) {
      const match = accountOptions.find(
        (option) => option.value === selected.accountId,
      )
      if (match) {
        setSender([match])
      } else {
        setSender([
          {
            label: parseCustomDisplayName(selected)!,
            value: selected.accountId,
            keywords: [selected.displayName],
          },
        ])
      }
    }
  }, [selected, sender.length])

  const senderAccount = sender[0]
    ? (accountList[sender[0].value] ?? null)
    : null

  const {
    friendMetaById,
    friendOptions,
    inputSearchValue,
    inviteTagOptions,
    inviteTagsRecord,
    isInviting,
    isSubmitting,
    launcherTagOptions,
    resolvedRecipients,

    customFilter,
    handleAddNewFriend,
    handleDeleteInviteTag,
    handleInvite,
    handleOpenInviteTagsFile,
    handleReloadInviteTags,
    handleRemoveFriend,
    handleSaveInviteTag,
    handleUpdateFriend,
    setInputSearchValue,
  } = useInviteActions({
    senderAccount,
  })

  // Inline editor state for friend nickname & invite tags
  const [editingFriendId, setEditingFriendId] = useState<string | null>(
    null,
  )
  const [editNickname, setEditNickname] = useState('')
  const [editFriendTags, setEditFriendTags] = useState<Array<string>>([])

  // Inline editor state for creating/editing independent invite tags
  const [isTagEditorOpen, setIsTagEditorOpen] = useState(false)
  const [editingTagName, setEditingTagName] = useState<string | null>(null)
  const [tagNameInput, setTagNameInput] = useState('')
  const [tagColorInput, setTagColorInput] = useState<string>(
    TAG_COLOR_PRESETS[0],
  )

  const validPickerColor = HEX_COLOR_REGEX.test(tagColorInput.trim())
    ? tagColorInput.trim()
    : TAG_COLOR_PRESETS[0]

  const openNewTagEditor = () => {
    setEditingTagName(null)
    setTagNameInput('')
    setTagColorInput(TAG_COLOR_PRESETS[0])
    setIsTagEditorOpen((prev) => (editingTagName ? true : !prev))
  }

  const openEditTagEditor = (tagName: string) => {
    const entry = inviteTagsRecord[tagName]
    setEditingTagName(tagName)
    setTagNameInput(tagName)
    setTagColorInput(entry?.color ?? TAG_COLOR_PRESETS[0])
    setIsTagEditorOpen(true)
  }

  const submitTagEditor = () => {
    if (!tagNameInput.trim()) {
      return
    }
    handleSaveInviteTag({
      name: tagNameInput,
      color: validPickerColor,
      previousName: editingTagName,
    })
    setIsTagEditorOpen(false)
    setEditingTagName(null)
    setTagNameInput('')
  }

  const startEditingFriend = (accountId: string) => {
    const meta = friendMetaById[accountId]
    if (!meta) {
      return
    }
    setEditingFriendId(accountId)
    setEditNickname(meta.nickname)
    setEditFriendTags(meta.inviteTags)
  }

  const toggleEditFriendTag = (tagName: string) => {
    setEditFriendTags((prev) =>
      prev.includes(tagName)
        ? prev.filter((item) => item !== tagName)
        : [...prev, tagName],
    )
  }

  const saveEditFriend = () => {
    if (!editingFriendId) {
      return
    }
    handleUpdateFriend({
      accountId: editingFriendId,
      nickname: editNickname,
      tags: editFriendTags,
    })
    setEditingFriendId(null)
  }

  const editingFriendMeta = editingFriendId
    ? friendMetaById[editingFriendId]
    : null
  const inviteTagNames = Object.keys(inviteTagsRecord)

  return (
    <Card className="max-w-lg w-full">
      <CardHeader className="pb-0">
        <CardTitle className="text-base">{t('party.friends.title')}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 pt-4">
        {/* 1) Independent sender account selector */}
        <div className="grid gap-1.5">
          <span className="text-muted-foreground text-xs">
            Sender account
          </span>
          <Combobox
            placeholder={t('form.accounts.select', {
              ns: 'general',
            })}
            placeholderSearch={t('form.accounts.placeholder', {
              ns: 'general',
              context: !getMenuOptionVisibility('showTotalAccounts')
                ? 'private'
                : undefined,
              total: accountOptions.length,
            })}
            emptyContent={t('form.accounts.search-empty', {
              ns: 'general',
            })}
            options={accountOptions}
            value={sender}
            customFilter={accountFilter}
            onChange={setSender}
          />
        </div>

        {/* 2) Launcher tags menu (registered accounts) */}
        <div className="grid gap-1.5">
          <span className="text-muted-foreground text-xs">
            Launcher tags (registered accounts)
          </span>
          <Combobox
            placeholder="Select launcher tags"
            placeholderSearch="Search launcher tags..."
            emptyPlaceholder="No launcher tags"
            emptyContent="No tags found"
            options={launcherTagOptions}
            value={launcherTags}
            customFilter={customFilter}
            onChange={setLauncherTags}
            customItem={({ renderItem, item }) => {
              const rawColor = tagList[item.value]
              const color =
                typeof rawColor === 'string' && rawColor.trim()
                  ? rawColor.trim()
                  : null

              return (
                <div
                  className="flex gap-1 items-center"
                  key={item.value}
                >
                  {color && (
                    <span
                      className="flex-shrink-0 ml-1.5 rounded-full size-2"
                      style={{ backgroundColor: color }}
                    />
                  )}
                  {renderItem({
                    className: 'flex-grow',
                    classNameTitle: 'max-w-[11rem]',
                  })}
                </div>
              )
            }}
            disabled={!senderAccount}
            isMulti
            showNames
          />
        </div>

        {/* 3) Independent Invite tags menu + editor + JSON file button */}
        <div className="grid gap-1.5">
          <span className="text-muted-foreground text-xs">
            Invite tags (independent)
          </span>
          <div className="flex gap-2 items-center">
            <div className="flex-1 min-w-0">
              <Combobox
                classNamePopoverContent="max-w-72"
                placeholder="Select invite tags"
                placeholderSearch="Search invite tags..."
                emptyPlaceholder="No invite tags"
                emptyContent="No tags created yet"
                options={inviteTagOptions}
                value={inviteTags}
                customFilter={customFilter}
                onChange={setInviteTags}
                customItem={({ renderItem, item }) => {
                  const color = inviteTagsRecord[item.value]?.color

                  return (
                    <div
                      className="flex gap-1 items-center"
                      key={item.value}
                    >
                      {color && (
                        <span
                          className="flex-shrink-0 ml-1.5 rounded-full size-2"
                          style={{ backgroundColor: color }}
                        />
                      )}
                      {renderItem({
                        className: 'flex-grow',
                        classNameTitle: 'max-w-[9rem]',
                      })}
                      <Button
                        className="flex-shrink-0 size-7 text-muted-foreground hover:text-foreground"
                        size="icon"
                        variant="ghost"
                        title="Edit tag"
                        onClick={(event) => {
                          event.stopPropagation()
                          openEditTagEditor(item.value)
                        }}
                      >
                        <Pencil size={12} />
                      </Button>
                      <Button
                        className="flex-shrink-0 size-7 text-[#ff6868]/60 hover:!text-[#ff6868]"
                        size="icon"
                        variant="ghost"
                        title="Delete tag"
                        onClick={(event) => {
                          event.stopPropagation()
                          handleDeleteInviteTag(item.value)
                        }}
                      >
                        <Trash2 size={12} />
                      </Button>
                    </div>
                  )
                }}
                disabled={!senderAccount}
                doNotDisableIfThereAreNoOptions
                isMulti
                showNames
              />
            </div>

            <Button
              type="button"
              size="icon"
              variant={isTagEditorOpen ? 'secondary' : 'outline'}
              className="flex-shrink-0 size-9"
              title="Create / edit invite tag"
              onClick={openNewTagEditor}
            >
              <Plus size={15} />
            </Button>

            <Button
              type="button"
              size="icon"
              variant="outline"
              className="flex-shrink-0 size-9"
              title="Open invite-tags.json"
              onClick={handleOpenInviteTagsFile}
            >
              <FileJson size={15} />
            </Button>

            <Button
              type="button"
              size="icon"
              variant="outline"
              className="flex-shrink-0 size-9"
              title="Reload tags and friends from JSON"
              onClick={handleReloadInviteTags}
            >
              <RefreshCw size={14} />
            </Button>
          </div>
        </div>

        {/* Inline creator / editor for independent invite tags */}
        {isTagEditorOpen && (
          <div className="bg-muted/30 border grid gap-2.5 p-3 rounded-md">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium">
                {editingTagName
                  ? `Edit tag: ${editingTagName}`
                  : 'New invite tag'}
              </span>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-6"
                onClick={() => {
                  setIsTagEditorOpen(false)
                  setEditingTagName(null)
                }}
              >
                <X size={13} />
              </Button>
            </div>

            <div className="flex gap-2 items-center">
              <input
                type="text"
                value={tagNameInput}
                onChange={(event) => setTagNameInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    submitTagEditor()
                  }
                }}
                placeholder="Tag name (e.g. Squad)"
                className="bg-background border border-input flex-1 h-8 px-2.5 rounded-md text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
              <Button
                type="button"
                size="sm"
                className="h-8 px-2.5"
                onClick={submitTagEditor}
                disabled={!tagNameInput.trim()}
              >
                <Check size={14} />
              </Button>
            </div>

            {/* Quick presets + full custom color spectrum picker + hex input */}
            <div className="flex flex-wrap gap-2 items-center">
              {TAG_COLOR_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTagColorInput(preset)}
                  className={cn(
                    'rounded-full size-5 transition-transform',
                    validPickerColor.toLowerCase() === preset.toLowerCase() &&
                      'ring-2 ring-offset-2 ring-offset-background ring-foreground scale-110',
                  )}
                  style={{ backgroundColor: preset }}
                  title={preset}
                />
              ))}

              <label
                className={cn(
                  'cursor-pointer flex items-center justify-center overflow-hidden relative rounded-full size-5 transition-transform',
                  !TAG_COLOR_PRESETS.some(
                    (preset) =>
                      preset.toLowerCase() ===
                      validPickerColor.toLowerCase(),
                  ) &&
                    'ring-2 ring-offset-2 ring-offset-background ring-foreground scale-110',
                )}
                style={{
                  background:
                    'conic-gradient(#ef4444, #f59e0b, #22c55e, #06b6d4, #3b82f6, #a855f7, #ec4899, #ef4444)',
                }}
                title="Custom color spectrum"
              >
                <input
                  type="color"
                  value={validPickerColor}
                  onChange={(event) =>
                    setTagColorInput(event.target.value)
                  }
                  className="absolute cursor-pointer inset-0 opacity-0 size-full"
                />
              </label>

              <div className="flex gap-1.5 items-center ml-auto">
                <span
                  className="border border-border rounded-full size-4"
                  style={{ backgroundColor: validPickerColor }}
                />
                <input
                  type="text"
                  value={tagColorInput}
                  onChange={(event) => {
                    const next = event.target.value
                    setTagColorInput(
                      next.startsWith('#') || next === '' ? next : `#${next}`,
                    )
                  }}
                  maxLength={7}
                  placeholder="#3b82f6"
                  className="bg-background border border-input font-mono h-7 px-2 rounded-md text-xs w-20 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                />
              </div>
            </div>
          </div>
        )}

        {/* 4) Friends selector + Invite button */}
        <div className="grid gap-1.5">
          <span className="text-muted-foreground text-xs">
            Individual friends
          </span>
          <div className="flex gap-4">
            <Combobox
              classNamePopoverContent="max-w-72"
              emptyPlaceholder={t(
                'party.friends.form.select.empty.placeholder',
              )}
              emptyOptions={t('party.friends.form.select.empty.options')}
              placeholder={t('party.friends.form.select.placeholder')}
              placeholderSearch={t(
                'party.friends.form.select.search.placeholder',
              )}
              options={friendOptions}
              inputSearchValue={inputSearchValue}
              value={value}
              customFilter={customFilter}
              onInputSearchChange={setInputSearchValue}
              onChange={setValue}
              emptyContentClassname="p-1"
              emptyContent={(displayName) => (
                <div>
                  <Button
                    variant="ghost"
                    className="h-[39px] w-full"
                    onClick={handleAddNewFriend(displayName)}
                    disabled={isSubmitting}
                  >
                    {isSubmitting ? (
                      <UpdateIcon className="animate-spin" />
                    ) : (
                      <>
                        {t('actions.add', {
                          ns: 'general',
                        })}
                        <span className="max-w-32 ml-1.5 truncate">
                          {displayName.trim()}
                        </span>
                      </>
                    )}
                  </Button>
                </div>
              )}
              customItem={({ renderItem, item }) => {
                const meta = friendMetaById[item.value]

                return (
                  <div
                    className="flex gap-1 items-center"
                    key={item.value}
                    title={
                      meta?.nickname
                        ? `${meta.nickname} (${meta.displayName})`
                        : meta?.displayName
                    }
                  >
                    {renderItem({
                      className: 'flex-grow',
                      classNameTitle: 'max-w-[9.5rem]',
                    })}
                    <Button
                      className="flex-shrink-0 size-7 text-muted-foreground hover:text-foreground"
                      size="icon"
                      variant="ghost"
                      title="Edit nickname & tags"
                      onClick={(event) => {
                        event.stopPropagation()
                        startEditingFriend(item.value)
                      }}
                      disabled={isSubmitting}
                    >
                      <Pencil size={12} />
                    </Button>
                    <Button
                      className="flex-shrink-0 size-7 text-[#ff6868]/60 hover:!text-[#ff6868]"
                      size="icon"
                      variant="ghost"
                      title="Remove friend"
                      onClick={(event) => {
                        event.stopPropagation()
                        handleRemoveFriend({
                          accountId: item.value,
                          displayName: meta?.displayName ?? item.label,
                        })()
                      }}
                      disabled={isSubmitting}
                    >
                      <Trash2 size={12} />
                    </Button>
                  </div>
                )
              }}
              disabled={!senderAccount}
              disabledItem={isSubmitting}
              inputSearchIsDisabled={isSubmitting}
              doNotDisableIfThereAreNoOptions
              isMulti
              showNames
            />
            <Button
              className="flex-shrink-0 px-2 min-w-20"
              size="sm"
              onClick={handleInvite}
              disabled={
                !senderAccount ||
                resolvedRecipients.length === 0 ||
                isInviting
              }
            >
              {isInviting ? (
                <UpdateIcon className="animate-spin" />
              ) : (
                <span className="truncate">
                  {t('party.friends.form.submit-button')}
                  {resolvedRecipients.length > 0
                    ? ` (${resolvedRecipients.length})`
                    : ''}
                </span>
              )}
            </Button>
          </div>
        </div>

        {/* Inline Nickname & Independent Invite Tags editor for a friend */}
        {editingFriendMeta && (
          <div className="bg-muted/30 border grid gap-2.5 p-3 rounded-md">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium truncate">
                {editingFriendMeta.displayName}
              </span>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-6"
                onClick={() => setEditingFriendId(null)}
              >
                <X size={13} />
              </Button>
            </div>

            <div className="flex gap-2 items-center">
              <input
                type="text"
                value={editNickname}
                onChange={(event) => setEditNickname(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    saveEditFriend()
                  }
                }}
                placeholder="Nickname (e.g. EVz)"
                className="bg-background border border-input flex-1 h-8 px-2.5 rounded-md text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
              <Button
                type="button"
                size="sm"
                className="h-8 px-2.5"
                onClick={saveEditFriend}
                disabled={isSubmitting}
              >
                <Check size={14} />
              </Button>
            </div>

            {inviteTagNames.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {inviteTagNames.map((tagName) => {
                  const color = inviteTagsRecord[tagName]?.color
                  const isActive = editFriendTags.includes(tagName)

                  return (
                    <button
                      key={tagName}
                      type="button"
                      onClick={() => toggleEditFriendTag(tagName)}
                      className={cn(
                        'border flex gap-1.5 items-center px-2 py-0.5 rounded-full text-xs transition-colors',
                        isActive
                          ? 'bg-primary border-primary text-primary-foreground'
                          : 'bg-background border-border hover:bg-muted text-foreground',
                      )}
                    >
                      {color && (
                        <span
                          className="rounded-full size-2"
                          style={{ backgroundColor: color }}
                        />
                      )}
                      <span>{tagName}</span>
                    </button>
                  )
                })}
              </div>
            ) : (
              <span className="text-muted-foreground text-xs">
                Create a tag above with the + button to assign it to your
                friends.
              </span>
            )}
          </div>
        )}

        {/* Resolved recipients summary when using tags */}
        {(launcherTags.length > 0 || inviteTags.length > 0) &&
          resolvedRecipients.length > 0 && (
            <div className="bg-muted/25 border px-2.5 py-1.5 rounded-md text-muted-foreground text-xs">
              <span className="font-medium text-foreground">
                Will invite ({resolvedRecipients.length}):{' '}
              </span>
              {resolvedRecipients.map((item) => item.label).join(', ')}
            </div>
          )}

        <Alert className="border-none pb-0">
          <BellRing className="h-4 stroke-muted-foreground w-4" />
          <AlertDescription className="text-muted-foreground text-xs">
            {t('party.friends.note')}
          </AlertDescription>
        </Alert>
      </CardContent>
    </Card>
  )
}