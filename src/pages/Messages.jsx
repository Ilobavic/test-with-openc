import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  ArrowLeft, Check, CornerDownRight, MessageSquare, MessagesSquare, MoreHorizontal, Plus, SearchX, Send, Trash2, UserPlus, Users, X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { useSocket, useSocketEvent } from '../context/SocketContext'
import { api } from '../lib/api'
import { addDays, cn, fmtDate, fmtTime, isSameDay, isToday, startOfDay, timeAgo } from '../lib/utils'
import { ROLE_RANK } from '../lib/constants'
import {
  Avatar, AvatarStack, Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, Input, Modal, PageHeader, SearchInput,
  Skeleton, Textarea,
} from '../components/ui'

function conversationTitle(conv, userId) {
  if (!conv) return 'Conversation'
  if (conv.isGroup) {
    if (conv.name) return conv.name
    const names = (conv.members || []).filter((m) => m.id !== userId).map((m) => m.name.split(' ')[0])
    return names.length ? names.join(', ') : 'Group chat'
  }
  const other = (conv.members || []).find((m) => m.id !== userId) || (conv.members || [])[0]
  return other?.name || 'Direct message'
}

function conversationPeer(conv, userId) {
  if (!conv || conv.isGroup) return null
  return (conv.members || []).find((m) => m.id !== userId) || (conv.members || [])[0] || null
}

function dayKey(value) {
  const d = new Date(value)
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}

function dayLabel(value) {
  const d = new Date(value)
  if (isToday(d)) return 'Today'
  const yesterday = addDays(startOfDay(new Date()), -1)
  if (isSameDay(d, yesterday)) return 'Yesterday'
  return fmtDate(d, { weekday: 'short' })
}

export default function Messages() {
  const { activeWorkspaceId, activeWorkspace, user } = useAuth()
  const { toast } = useToast()
  const socket = useSocket()
  const [params, setParams] = useSearchParams()
  const activeId = params.get('c') || ''
  const activeIdRef = useRef(activeId)
  activeIdRef.current = activeId

  const rank = ROLE_RANK[activeWorkspace?.role] || 0
  const [conversations, setConversations] = useState([])
  const [listLoading, setListLoading] = useState(true)
  const [listError, setListError] = useState('')
  const [thread, setThread] = useState(null)
  const [threadLoading, setThreadLoading] = useState(false)
  const [threadError, setThreadError] = useState('')
  const [olderLoading, setOlderLoading] = useState(false)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [typing, setTyping] = useState({}) // key `${convId}:${userId}` → name
  const typingTimers = useRef({})
  const lastTypingAt = useRef(0)
  const scrollRef = useRef(null)
  const loadingOlderRef = useRef(false)

  const [searchInput, setSearchInput] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState(null)
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState('')

  const [newOpen, setNewOpen] = useState(false)
  const [team, setTeam] = useState([])
  const [teamLoading, setTeamLoading] = useState(false)
  const [selectedMembers, setSelectedMembers] = useState(() => new Set())
  const [groupName, setGroupName] = useState('')
  const [creating, setCreating] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteBusy, setDeleteBusy] = useState(false)

  const updateParams = useCallback(
    (patch) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          for (const [k, v] of Object.entries(patch)) {
            if (v === null || v === undefined || v === '') next.delete(k)
            else next.set(k, String(v))
          }
          return next
        },
        { replace: true },
      )
    },
    [setParams],
  )

  // ------------------------------------------------------------- conversation list
  const loadConversations = useCallback(
    async ({ quiet = false } = {}) => {
      if (!activeWorkspaceId) return
      if (!quiet) setListLoading(true)
      setListError('')
      try {
        const res = await api.get(`/workspaces/${activeWorkspaceId}/messages`)
        setConversations(res.items || [])
      } catch (err) {
        setListError(err.message || 'Could not load conversations')
      } finally {
        setListLoading(false)
      }
    },
    [activeWorkspaceId],
  )

  useEffect(() => {
    setConversations([])
    setThread(null)
    loadConversations()
  }, [loadConversations])

  // ---------------------------------------------------------------- load thread
  const loadThread = useCallback(
    async (id, { quiet = false } = {}) => {
      if (!activeWorkspaceId || !id) return
      if (!quiet) setThreadLoading(true)
      setThreadError('')
      try {
        const res = await api.get(`/workspaces/${activeWorkspaceId}/messages/${id}`)
        if (activeIdRef.current !== id) return
        setThread(res)
        // The GET marks the conversation as read for the current user
        setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, unreadCount: 0 } : c)))
      } catch (err) {
        if (activeIdRef.current !== id) return
        if (!quiet) {
          setThread(null)
          setThreadError(err.message || 'Could not load this conversation')
        }
      } finally {
        if (!quiet) setThreadLoading(false)
      }
    },
    [activeWorkspaceId],
  )

  useEffect(() => {
    setDraft('')
    setThread(null)
    setThreadError('')
    if (!activeId) return
    loadThread(activeId)
  }, [activeId, loadThread])

  // Poll as a fallback when realtime is unavailable (e.g. serverless deploys).
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState !== 'visible') return
      loadConversations({ quiet: true })
      if (activeId) loadThread(activeId, { quiet: true })
    }, 15000)
    return () => clearInterval(id)
  }, [loadConversations, loadThread, activeId])

  // Scroll to the newest message when a thread opens or a message arrives.
  useEffect(() => {
    if (!thread?.messages?.length) return
    if (loadingOlderRef.current) {
      loadingOlderRef.current = false
      return
    }
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [thread?.messages?.length, activeId])

  // ------------------------------------------------------------------ message search
  useEffect(() => {
    const q = searchInput.trim()
    const t = setTimeout(() => setSearchQuery(q), 300)
    return () => clearTimeout(t)
  }, [searchInput])

  useEffect(() => {
    if (!activeWorkspaceId) return undefined
    if (searchQuery.length < 2) {
      setSearchResults(null)
      setSearching(false)
      setSearchError('')
      return undefined
    }
    let alive = true
    setSearching(true)
    setSearchError('')
    api
      .get(`/workspaces/${activeWorkspaceId}/messages/search/messages?q=${encodeURIComponent(searchQuery)}`)
      .then((res) => {
        if (alive) setSearchResults(res.items || [])
      })
      .catch((err) => {
        if (alive) {
          setSearchError(err.message || 'Search failed')
          setSearchResults([])
        }
      })
      .finally(() => {
        if (alive) setSearching(false)
      })
    return () => {
      alive = false
    }
  }, [activeWorkspaceId, searchQuery])

  const clearSearch = () => {
    setSearchInput('')
    setSearchQuery('')
    setSearchResults(null)
  }

  // ------------------------------------------------------------------ realtime
  const appendIncoming = useCallback((conversationId, message) => {
    setThread((prev) => {
      if (!prev || prev.conversation.id !== conversationId) return prev
      if (prev.messages.some((m) => m.id === message.id)) return prev
      return { ...prev, messages: [...prev.messages, message] }
    })
  }, [])

  useSocketEvent('message:new', (payload) => {
    const { conversationId, message } = payload || {}
    if (!conversationId || !message) return
    const mine = message.senderId === user?.id
    const isActive = activeIdRef.current === conversationId
    setConversations((prev) => {
      const idx = prev.findIndex((c) => c.id === conversationId)
      if (idx === -1) {
        // A brand-new conversation we weren't aware of yet
        loadConversations({ quiet: true })
        return prev
      }
      const conv = prev[idx]
      const updated = {
        ...conv,
        lastMessage: message,
        updatedAt: message.createdAt || new Date().toISOString(),
        unreadCount: isActive || mine ? 0 : (conv.unreadCount || 0) + 1,
      }
      return [updated, ...prev.slice(0, idx), ...prev.slice(idx + 1)]
    })
    if (isActive) {
      appendIncoming(conversationId, message)
      if (!mine && activeWorkspaceId) {
        api.patch(`/workspaces/${activeWorkspaceId}/messages/${conversationId}/read`, {}).catch(() => {})
      }
    }
    // Clear any typing indicator from that sender in this conversation
    setTyping((prev) => {
      const key = `${conversationId}:${message.senderId}`
      if (!(key in prev)) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
  })

  useSocketEvent('conversation:new', () => {
    loadConversations({ quiet: true })
  })

  useSocketEvent('conversation:updated', (payload) => {
    if (!payload?.id) return
    setConversations((prev) => prev.map((c) => (c.id === payload.id ? { ...c, name: payload.name } : c)))
    setThread((prev) => (prev && prev.conversation.id === payload.id ? { ...prev, conversation: { ...prev.conversation, name: payload.name } } : prev))
  })

  useSocketEvent('conversation:deleted', (payload) => {
    const id = payload?.id
    if (!id) return
    setConversations((prev) => prev.filter((c) => c.id !== id))
    if (activeIdRef.current === id) {
      setThread(null)
      updateParams({ c: null })
    }
  })

  useSocketEvent('typing', (payload) => {
    const { conversationId, user: who } = payload || {}
    if (!conversationId || !who?.id || who.id === user?.id) return
    const key = `${conversationId}:${who.id}`
    setTyping((prev) => ({ ...prev, [key]: who.name }))
    clearTimeout(typingTimers.current[key])
    typingTimers.current[key] = setTimeout(() => {
      setTyping((prev) => {
        if (!(key in prev)) return prev
        const next = { ...prev }
        delete next[key]
        return next
      })
    }, 3500)
  })

  useEffect(() => {
    const timers = typingTimers.current
    return () => {
      Object.values(timers).forEach((t) => clearTimeout(t))
    }
  }, [])

  const activeTypers = useMemo(
    () =>
      Object.entries(typing)
        .filter(([key]) => activeId && key.startsWith(`${activeId}:`))
        .map(([, name]) => name),
    [typing, activeId],
  )

  // ------------------------------------------------------------------- actions
  const selectConversation = (id) => {
    clearSearch()
    updateParams({ c: id })
  }

  const loadOlder = async () => {
    if (!activeId || !thread?.hasMore || olderLoading) return
    const oldest = thread.messages?.[0]?.createdAt
    if (!oldest) return
    setOlderLoading(true)
    loadingOlderRef.current = true
    const el = scrollRef.current
    const prevHeight = el?.scrollHeight || 0
    const prevTop = el?.scrollTop || 0
    try {
      const res = await api.get(`/workspaces/${activeWorkspaceId}/messages/${activeId}?before=${encodeURIComponent(oldest)}`)
      setThread((prev) => {
        if (!prev || prev.conversation.id !== activeId) return prev
        const have = new Set(prev.messages.map((m) => m.id))
        return { ...prev, messages: [...res.messages.filter((m) => !have.has(m.id)), ...prev.messages], hasMore: res.hasMore }
      })
      requestAnimationFrame(() => {
        if (el) el.scrollTop = el.scrollHeight - prevHeight + prevTop
      })
    } catch (err) {
      loadingOlderRef.current = false
      toast.error(err.message || 'Could not load earlier messages')
    } finally {
      setOlderLoading(false)
    }
  }

  const sendMessage = async (e) => {
    e?.preventDefault()
    const body = draft.trim()
    if (!body || !activeId || sending) return
    setSending(true)
    try {
      const res = await api.post(`/workspaces/${activeWorkspaceId}/messages/${activeId}/messages`, { body })
      setDraft('')
      appendIncoming(activeId, res.message)
      setConversations((prev) => {
        const updated = prev.map((c) =>
          c.id === activeId ? { ...c, lastMessage: res.message, updatedAt: res.message.createdAt || new Date().toISOString(), unreadCount: 0 } : c,
        )
        return [...updated].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
      })
      lastTypingAt.current = 0
    } catch (err) {
      toast.error(err.message || 'Message could not be sent')
    } finally {
      setSending(false)
    }
  }

  const onDraftChange = (value) => {
    setDraft(value)
    if (socket && activeId && activeWorkspaceId && value.trim()) {
      const now = Date.now()
      if (now - lastTypingAt.current > 1500) {
        lastTypingAt.current = now
        socket.emit('typing', { conversationId: activeId, workspaceId: activeWorkspaceId })
      }
    }
  }

  const confirmDelete = async () => {
    if (!activeId) return
    setDeleteBusy(true)
    try {
      await api.delete(`/workspaces/${activeWorkspaceId}/messages/${activeId}`)
      toast.success('Conversation deleted')
      setDeleteOpen(false)
      setConversations((prev) => prev.filter((c) => c.id !== activeId))
      setThread(null)
      updateParams({ c: null })
    } catch (err) {
      toast.error(err.message || 'Could not delete the conversation')
    } finally {
      setDeleteBusy(false)
    }
  }

  // ------------------------------------------------------------ new conversation
  const openNew = () => {
    setSelectedMembers(new Set())
    setGroupName('')
    setNewOpen(true)
    if (!team.length) {
      setTeamLoading(true)
      api
        .get(`/workspaces/${activeWorkspaceId}/team`)
        .then((res) => setTeam(res.items || []))
        .catch(() => toast.error('Could not load team members'))
        .finally(() => setTeamLoading(false))
    }
  }

  const toggleMember = (id) => {
    setSelectedMembers((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const createConversation = async () => {
    const memberIds = [...selectedMembers]
    if (!memberIds.length || creating) return
    setCreating(true)
    try {
      const isGroup = memberIds.length > 1
      const res = await api.post(`/workspaces/${activeWorkspaceId}/messages`, {
        memberIds,
        name: isGroup && groupName.trim() ? groupName.trim() : undefined,
        isGroup,
      })
      const conv = res.conversation
      setConversations((prev) => {
        if (prev.some((c) => c.id === conv.id)) return prev
        return [{ ...conv, unreadCount: 0 }, ...prev]
      })
      setNewOpen(false)
      toast.success(res.existing ? 'Opened your existing conversation' : 'Conversation started')
      clearSearch()
      updateParams({ c: conv.id })
    } catch (err) {
      toast.error(err.message || 'Could not start the conversation')
    } finally {
      setCreating(false)
    }
  }

  // --------------------------------------------------------------------- render
  const activeSummary = conversations.find((c) => c.id === activeId) || null
  const activeConv = thread?.conversation || activeSummary
  const activePeer = conversationPeer(activeConv, user?.id)
  const activeTitle = conversationTitle(activeConv, user?.id)
  const otherMembers = (activeConv?.members || []).filter((m) => m.id !== user?.id)
  const peerCandidates = team.filter((m) => m.id !== user?.id)
  const showSearchPanel = searchQuery.length >= 2

  const titleForConversationId = (id) => {
    const c = conversations.find((x) => x.id === id)
    return c ? conversationTitle(c, user?.id) : 'Conversation'
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Messages" description="Direct messages and group conversations with your workspace." />

      <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        {/* ------------------------------------------------------- conversation list */}
        <Card className={cn('flex h-[calc(100dvh-230px)] min-h-[480px] flex-col overflow-hidden', activeId && 'hidden lg:flex')}>
          <div className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-3">
            <SearchInput
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onClear={clearSearch}
              placeholder="Search messages…"
              aria-label="Search messages"
              className="min-w-0 flex-1"
            />
            <Button size="icon" icon={Plus} onClick={openNew} aria-label="New conversation" title="New conversation" />
          </div>

          <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
            {showSearchPanel ? (
              <div className="p-2">
                <div className="mb-1.5 flex items-center justify-between px-1.5">
                  <p className="text-[11.5px] font-semibold uppercase tracking-wider text-ink-faint">Message search</p>
                  <button type="button" onClick={clearSearch} className="focus-ring rounded px-1 text-[12px] font-medium text-ink-muted hover:text-ink">Back to inbox</button>
                </div>
                {searching && !searchResults ? (
                  <div className="space-y-2 p-1.5">
                    {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}
                  </div>
                ) : searchError ? (
                  <p className="px-2 py-4 text-[13px] text-rose-600 dark:text-rose-400">{searchError}</p>
                ) : searchResults && searchResults.length ? (
                  <ul className="space-y-0.5">
                    {searchResults.map((m) => (
                      <li key={m.id}>
                        <button
                          type="button"
                          onClick={() => selectConversation(m.conversation?.id)}
                          className="focus-ring flex w-full items-start gap-2.5 rounded-xl px-2 py-2 text-left transition-colors hover:bg-surface-sunken"
                        >
                          <Avatar name={m.sender?.name || 'User'} src={m.sender?.avatarUrl} size="sm" className="mt-0.5" />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-baseline justify-between gap-2">
                              <span className="truncate text-[12.5px] font-semibold text-ink">{m.sender?.name}</span>
                              <span className="shrink-0 text-[11px] text-ink-faint">{fmtDate(m.createdAt)}</span>
                            </span>
                            <span className="block truncate text-[11.5px] text-ink-faint">
                              {m.conversation?.name || titleForConversationId(m.conversation?.id)}
                            </span>
                            <span className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-ink-muted">{m.body}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : searchResults ? (
                  <EmptyState compact icon={SearchX} title="No messages found" description={`Nothing matched “${searchQuery}”. Try a different word.`} />
                ) : null}
              </div>
            ) : listLoading && !conversations.length ? (
              <div className="space-y-2 p-2">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-3 p-2">
                    <Skeleton className="h-10 w-10 rounded-full" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-3.5 w-32" />
                      <Skeleton className="h-3 w-44" />
                    </div>
                  </div>
                ))}
              </div>
            ) : listError ? (
              <div className="p-3">
                <ErrorState title="Couldn't load messages" description={listError} onRetry={() => loadConversations()} className="border-0 shadow-none" />
              </div>
            ) : conversations.length === 0 ? (
              <EmptyState
                icon={MessagesSquare}
                title="No conversations yet"
                description="Start a direct message or create a group for your project squad."
                action={<Button size="sm" icon={Plus} onClick={openNew}>New conversation</Button>}
                className="py-10"
              />
            ) : (
              <ul className="space-y-0.5 p-2" aria-label="Conversations">
                {conversations.map((c) => {
                  const peer = conversationPeer(c, user?.id)
                  const title = conversationTitle(c, user?.id)
                  const last = c.lastMessage
                  const active = c.id === activeId
                  const unread = c.unreadCount || 0
                  const preview = last
                    ? `${last.senderId === user?.id ? 'You: ' : c.isGroup && last.sender?.name ? `${last.sender.name.split(' ')[0]}: ` : ''}${last.body}`
                    : 'No messages yet'
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => selectConversation(c.id)}
                        aria-current={active ? 'true' : undefined}
                        className={cn(
                          'focus-ring flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors',
                          active ? 'bg-brand-50 dark:bg-brand-500/15' : 'hover:bg-surface-sunken',
                        )}
                      >
                        {c.isGroup ? (
                          <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', active ? 'bg-brand-600 text-white' : 'bg-ink/[0.06] text-ink-muted dark:bg-white/[0.08]')}>
                            <Users className="h-[18px] w-[18px]" aria-hidden="true" />
                          </span>
                        ) : (
                          <Avatar name={peer?.name || title} src={peer?.avatarUrl} size="lg" />
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className={cn('truncate text-[13.5px] text-ink', unread ? 'font-semibold' : 'font-medium')}>{title}</span>
                            <span className="ml-auto shrink-0 text-[11px] text-ink-faint">{timeAgo(c.updatedAt || c.lastMessage?.createdAt || c.createdAt)}</span>
                          </span>
                          <span className="mt-0.5 flex items-center gap-2">
                            <span className={cn('truncate text-[12.5px]', unread ? 'font-medium text-ink' : 'text-ink-muted')}>{preview}</span>
                            {unread > 0 ? (
                              <span className="ml-auto inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-brand-600 px-1.5 text-[11px] font-semibold text-white tabular-nums" aria-label={`${unread} unread`}>
                                {unread > 99 ? '99+' : unread}
                              </span>
                            ) : null}
                          </span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </Card>

        {/* ---------------------------------------------------------------- thread */}
        <Card className={cn('flex h-[calc(100dvh-230px)] min-h-[480px] flex-col overflow-hidden', !activeId && 'hidden lg:flex')}>
          {!activeId ? (
            <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-line bg-surface-sunken text-ink-muted">
                <MessageSquare className="h-6 w-6" aria-hidden="true" />
              </div>
              <h2 className="text-[16px] font-semibold text-ink">Pick up where you left off</h2>
              <p className="mt-1.5 max-w-sm text-[13.5px] leading-relaxed text-ink-muted">
                Select a conversation to read and reply, or start a new direct message with a teammate.
              </p>
              <Button className="mt-5" icon={Plus} onClick={openNew}>New conversation</Button>
            </div>
          ) : threadLoading && !thread ? (
            <div className="flex-1 space-y-4 p-5">
              <div className="flex items-center gap-3 border-b border-line pb-4">
                <Skeleton className="h-10 w-10 rounded-full" />
                <div className="space-y-2">
                  <Skeleton className="h-4 w-36" />
                  <Skeleton className="h-3 w-24" />
                </div>
              </div>
              <div className="flex-1 space-y-4">
                <Skeleton className="h-12 w-2/3 rounded-2xl" />
                <Skeleton className="ml-auto h-12 w-1/2 rounded-2xl" />
                <Skeleton className="h-16 w-3/4 rounded-2xl" />
              </div>
            </div>
          ) : threadError ? (
            <div className="flex flex-1 flex-col justify-center p-5">
              <ErrorState
                title="Couldn't open this conversation"
                description={threadError}
                onRetry={() => loadThread(activeId)}
                className="border-0 shadow-none"
              />
              <div className="mt-2 text-center">
                <Button variant="secondary" size="sm" onClick={() => updateParams({ c: null })}>Back to messages</Button>
              </div>
            </div>
          ) : activeConv ? (
            <>
              {/* header */}
              <header className="flex shrink-0 items-center gap-3 border-b border-line px-4 py-3">
                <button
                  type="button"
                  onClick={() => updateParams({ c: null })}
                  className="focus-ring -ml-1 rounded-lg p-1.5 text-ink-muted hover:bg-surface-sunken hover:text-ink lg:hidden"
                  aria-label="Back to conversations"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
                {activeConv.isGroup ? (
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300">
                    <Users className="h-[18px] w-[18px]" aria-hidden="true" />
                  </span>
                ) : (
                  <Avatar name={activePeer?.name || activeTitle} src={activePeer?.avatarUrl} size="lg" />
                )}
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-[14.5px] font-semibold text-ink">{activeTitle}</h2>
                  <p className="truncate text-[12px] text-ink-muted">
                    {activeTypers.length ? (
                      <span className="font-medium text-brand-600 dark:text-brand-400">
                        {activeTypers.slice(0, 2).join(', ')} {activeTypers.length > 1 ? 'are' : 'is'} typing…
                      </span>
                    ) : activeConv.isGroup ? (
                      `${(activeConv.members || []).length} members${activePeer ? '' : ''}`
                    ) : activePeer?.title ? (
                      `${activePeer.title}${activePeer.email ? ` · ${activePeer.email}` : ''}`
                    ) : (
                      'Direct message'
                    )}
                  </p>
                </div>
                {activeConv.isGroup ? (
                  <div className="hidden items-center sm:flex">
                    <AvatarStack users={otherMembers} max={3} />
                  </div>
                ) : null}
                <button
                  type="button"
                  onClick={() => setDeleteOpen(true)}
                  className="focus-ring rounded-lg p-1.5 text-ink-faint transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                  aria-label="Delete conversation"
                  title="Delete conversation"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </header>

              {/* messages */}
              <div ref={scrollRef} className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 py-4" role="log" aria-live="polite" aria-label={`Messages in ${activeTitle}`}>
                {thread?.hasMore ? (
                  <div className="mb-4 text-center">
                    <Button variant="secondary" size="xs" loading={olderLoading} onClick={loadOlder}>
                      Load earlier messages
                    </Button>
                  </div>
                ) : null}

                {!thread?.messages?.length ? (
                  <div className="flex h-full flex-col items-center justify-center py-8 text-center">
                    <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface-sunken text-ink-muted">
                      <MessageSquare className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <p className="text-[14px] font-semibold text-ink">No messages yet</p>
                    <p className="mt-1 max-w-xs text-[13px] text-ink-muted">Say hello to {activeTitle.split(' ')[0]} — messages are delivered in real time.</p>
                  </div>
                ) : (
                  <ul className="space-y-1">
                    {(thread?.messages || []).map((m, i, arr) => {
                      const mine = m.senderId === user?.id
                      const prev = arr[i - 1]
                      const next = arr[i + 1]
                      const newDay = !prev || dayKey(prev.createdAt) !== dayKey(m.createdAt)
                      const groupedWithPrev = prev && !newDay && prev.senderId === m.senderId && new Date(m.createdAt) - new Date(prev.createdAt) < 5 * 60 * 1000
                      const groupedWithNext = next && dayKey(next.createdAt) === dayKey(m.createdAt) && next.senderId === m.senderId && new Date(next.createdAt) - new Date(m.createdAt) < 5 * 60 * 1000
                      const sender = m.sender
                      return (
                        <li key={m.id}>
                          {newDay ? (
                            <div className="my-3 flex items-center gap-3" aria-hidden={false}>
                              <span className="h-px flex-1 bg-line" />
                              <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] font-medium text-ink-faint">{dayLabel(m.createdAt)}</span>
                              <span className="h-px flex-1 bg-line" />
                            </div>
                          ) : null}
                          <div className={cn('flex items-end gap-2.5', mine ? 'flex-row-reverse' : 'flex-row', groupedWithPrev ? 'mt-0.5' : 'mt-3')}>
                            {!mine ? (
                              groupedWithPrev ? (
                                <span className="h-7 w-7 shrink-0" aria-hidden="true" />
                              ) : (
                                <Avatar name={sender?.name || 'User'} src={sender?.avatarUrl} size="sm" className="mb-0.5" />
                              )
                            ) : null}
                            <div className={cn('flex max-w-[82%] flex-col sm:max-w-[68%]', mine ? 'items-end' : 'items-start')}>
                              {!mine && activeConv.isGroup && !groupedWithPrev ? (
                                <span className="mb-1 px-1 text-[11.5px] font-semibold text-ink-muted">{sender?.name || 'Member'}</span>
                              ) : null}
                              <div
                                className={cn(
                                  'whitespace-pre-wrap break-words px-3.5 py-2 text-[13.5px] leading-relaxed shadow-xs',
                                  mine
                                    ? 'rounded-2xl bg-brand-600 text-white'
                                    : 'rounded-2xl border border-line bg-surface text-ink',
                                  mine ? (groupedWithNext ? 'rounded-br-md' : 'rounded-br-md') : groupedWithNext ? 'rounded-bl-md' : 'rounded-bl-md',
                                  !groupedWithPrev && (mine ? 'rounded-tr-2xl' : 'rounded-tl-2xl'),
                                )}
                              >
                                {m.body}
                              </div>
                              {!groupedWithNext ? (
                                <span className={cn('mt-1 px-1 text-[10.5px] text-ink-faint', mine ? 'text-right' : 'text-left')}>
                                  {fmtTime(m.createdAt)}
                                  {mine ? <Check className="ml-1 inline h-3 w-3" aria-label="Sent" /> : null}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>

              {/* typing row */}
              {activeTypers.length ? (
                <div className="flex shrink-0 items-center gap-2 px-4 pb-1 text-[12px] text-ink-muted">
                  <span className="flex items-center gap-1">
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-ink-faint [animation-delay:-0.2s]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-ink-faint [animation-delay:-0.1s]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-ink-faint" />
                  </span>
                  {activeTypers.slice(0, 2).join(', ')} {activeTypers.length > 1 ? 'are' : 'is'} typing…
                </div>
              ) : null}

              {/* composer */}
              <form onSubmit={sendMessage} className="flex shrink-0 items-end gap-2 border-t border-line bg-surface px-3 py-3">
                <Textarea
                  rows={1}
                  value={draft}
                  onChange={(e) => onDraftChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      sendMessage()
                    }
                  }}
                  placeholder={`Message ${activeTitle}…`}
                  aria-label="Message"
                  maxLength={4000}
                  className="max-h-32 min-h-[40px] flex-1 resize-none py-2.5 text-[13.5px]"
                />
                <Button type="submit" size="icon" loading={sending} disabled={!draft.trim()} aria-label="Send message" title="Send (Enter)">
                  {!sending ? <Send className="h-4 w-4" aria-hidden="true" /> : null}
                </Button>
              </form>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center p-6">
              <EmptyState icon={MessagesSquare} title="Conversation unavailable" description="Select another conversation from the list." action={<Button variant="secondary" size="sm" onClick={() => updateParams({ c: null })}>Back to messages</Button>} />
            </div>
          )}
        </Card>
      </div>

      {/* new conversation modal */}
      <Modal
        open={newOpen}
        onClose={() => !creating && setNewOpen(false)}
        title="New conversation"
        description="Pick one person for a direct message, or several teammates for a group."
        size="md"
        icon={UserPlus}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setNewOpen(false)} disabled={creating}>Cancel</Button>
            <Button size="sm" loading={creating} disabled={selectedMembers.size === 0} onClick={createConversation}>
              {selectedMembers.size > 1 ? `Start group (${selectedMembers.size})` : 'Start conversation'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {teamLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-11 w-full rounded-lg" />)}
            </div>
          ) : peerCandidates.length === 0 ? (
            <EmptyState compact icon={Users} title="No teammates to message" description="Invite people to this workspace from the Team page first." />
          ) : (
            <div className="scrollbar-thin max-h-[280px] space-y-1 overflow-y-auto rounded-xl border border-line p-1.5">
              {peerCandidates.map((m) => {
                const checked = selectedMembers.has(m.id)
                return (
                  <label
                    key={m.id}
                    className={cn(
                      'flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 transition-colors',
                      checked ? 'bg-brand-50 dark:bg-brand-500/15' : 'hover:bg-surface-sunken',
                    )}
                  >
                    <input type="checkbox" checked={checked} onChange={() => toggleMember(m.id)} className="h-4 w-4 rounded border-line" />
                    <Avatar name={m.name} src={m.avatarUrl} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium text-ink">{m.name}{m.id === user?.id ? ' (you)' : ''}</span>
                      <span className="block truncate text-[11.5px] text-ink-faint">{m.title || m.email}</span>
                    </span>
                    <Badge tone="neutral">{(m.role || 'member').toLowerCase()}</Badge>
                  </label>
                )
              })}
            </div>
          )}

          {selectedMembers.size > 1 ? (
            <div>
              <label htmlFor="group-name" className="label-base">Group name <span className="font-normal text-ink-faint">(optional)</span></label>
              <Input
                id="group-name"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="e.g. Launch squad"
                maxLength={80}
                className="mt-1"
              />
              <p className="mt-1 text-xs text-ink-faint">Without a name, the group shows everyone&apos;s first names.</p>
            </div>
          ) : selectedMembers.size === 1 ? (
            <p className="flex items-start gap-2 rounded-lg bg-surface-sunken px-3 py-2 text-[12.5px] leading-relaxed text-ink-muted">
              <CornerDownRight className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              If you already have a direct conversation with this person, we&apos;ll open it instead of creating a duplicate.
            </p>
          ) : null}
        </div>
      </Modal>

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => !deleteBusy && setDeleteOpen(false)}
        onConfirm={confirmDelete}
        loading={deleteBusy}
        title={`Delete conversation with ${activeTitle}?`}
        description="All messages in this conversation will be permanently deleted for everyone. This cannot be undone. Only the conversation creator or an admin can delete it."
        confirmLabel="Delete conversation"
      />
    </div>
  )
}
