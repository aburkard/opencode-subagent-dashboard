import { For, Show, batch, createEffect, createMemo, createSignal, onCleanup, untrack } from "solid-js"
import { createKeyed, usePlugin, type MountedSession } from "@opencode/plugin/gui"
import {
  buildFamilyRows,
  filterTreeRows,
  formatCost,
  formatTokens,
  resolveRootID,
  visibleForest,
  type Row,
  type TreeScope,
} from "./model.js"
import type { definition } from "./definition.js"
import { OutputBlock, message, type OutputTab } from "./output.js"
import { rowLine, rowView, type RowUi } from "./row.js"
import { panelState } from "./panel-state.js"

/** Rows rendered before the list asks whether to show the rest. */
const ROW_LIMIT = 200
/** Max root chats to proactively sync children for on mount in "All chats" mode. */
const AUTO_SYNC_ROOTS = 15

function nonEllipsisCount(rows: readonly Row[]): number {
  let count = 0
  for (const row of rows) if (!row.ellipsis) count++
  return count
}

export function DashboardView(props: { session: MountedSession; onOpenChat?: (id: string) => void }) {
  const ctx = usePlugin<typeof definition>()
  const [loading, setLoading] = createSignal(true)
  const [now, setNow] = createSignal(Date.now())
  const initial = panelState(props.session.key)
  const [expanded, setExpanded] = createSignal(initial.expanded)
  const [openOutput, setOpenOutput] = createSignal<string | undefined>(initial.openOutput)
  const [outputTab, setOutputTab] = createSignal<OutputTab>("output")
  const [pendingOutputs, setPendingOutputs] = createSignal<ReadonlySet<string>>(new Set<string>())
  const [collapsed, setCollapsed] = createSignal<Map<string, boolean>>(new Map(initial.collapsed))

  const scope = (): TreeScope => ctx.stores.prefs.value.scope
  const activeOnly = (): boolean => ctx.stores.prefs.value.activeOnly
  const setScope = (next: TreeScope) => {
    ctx.stores.prefs.set({ ...ctx.stores.prefs.value, scope: next })
    setOpenOutput(undefined)
  }
  const setActiveOnly = (next: boolean) => {
    ctx.stores.prefs.set({ ...ctx.stores.prefs.value, activeOnly: next })
  }

  const outputRequests = new Set<string>()
  const syncedRoots = new Set<string>()

  let listScroll: HTMLDivElement | undefined
  let detailRow: HTMLButtonElement | undefined
  const listRows = new Map<string, HTMLButtonElement>()
  let boundKey: string | undefined

  // Persist per-session ephemeral UI state (scroll, detail peek, collapse overrides).
  let persistedKey: string | undefined
  createEffect(() => {
    const values = {
      expanded: expanded(),
      openOutput: openOutput(),
      collapsed: collapsed(),
    }
    const key = props.session.key
    if (key !== persistedKey) {
      persistedKey = key
      return
    }
    const target = panelState(key)
    target.expanded = values.expanded
    target.openOutput = values.openOutput
    target.collapsed = new Map(values.collapsed)
  })

  createKeyed(
    () => props.session.key,
    (key) => {
      const state = panelState(key)
      if (boundKey !== undefined && boundKey !== key) {
        listScroll = undefined
        detailRow = undefined
        listRows.clear()
      }
      boundKey = key
      batch(() => {
        setExpanded(state.expanded)
        setOpenOutput(state.openOutput)
        setCollapsed(new Map(state.collapsed))
        setOutputTab("output")
        setPendingOutputs(new Set<string>())
        outputRequests.clear()
      })
      queueMicrotask(() => {
        if (listScroll) listScroll.scrollTop = state.scrollTop
      })
    },
  )

  // Always sync the current session's root family so navigating into a subagent keeps the full tree intact.
  let syncSeq = 0
  createKeyed(
    () => props.session,
    (session) => {
      setLoading(true)
      const id = ++syncSeq
      const rootID = resolveRootID(session.server.data.session.list(), session.id)
      syncedRoots.add(rootID)
      void session.server.data.session
        .sync(rootID, { children: true })
        .catch((error: unknown) => {
          if (id !== syncSeq) return
          ctx.toast.show({ variant: "error", title: ctx.t("state.error", { message: message(error) }) })
        })
        .finally(() => {
          if (id === syncSeq) setLoading(false)
        })
    },
  )

  // In "All chats" mode, gently hydrate children of the most recent active root chats once per server session.
  createEffect(() => {
    if (scope() !== "all") return
    const session = props.session
    const infos = session.server.data.session.list()
    const recentRoots = infos
      .filter((i) => !i.time.archived && !i.parentID && !i.fork?.sessionID)
      .sort((a, b) => (b.time.updated || b.time.created) - (a.time.updated || a.time.created))
      .slice(0, AUTO_SYNC_ROOTS)

    for (const root of recentRoots) {
      if (syncedRoots.has(root.id)) continue
      syncedRoots.add(root.id)
      void session.server.data.session.sync(root.id, { children: true }).catch(() => {})
    }
  })

  const currentRootID = createMemo(() =>
    resolveRootID(props.session.server.data.session.list(), props.session.id),
  )

  const familyData = createMemo(() => buildFamilyRows(props.session.server.data.session, props.session))
  const forestRows = createMemo(() => visibleForest(props.session.server.data.session, props.session))

  const rawRows = createMemo<Row[]>(() => (scope() === "all" ? forestRows() : familyData().rows))

  // Auto-expand roots in "All chats" mode that contain the current session or any running/waiting activity.
  const autoExpandedRoots = createMemo(() => {
    const set = new Set<string>([currentRootID()])
    for (const r of forestRows()) {
      if (r.depth === 0 && (r.status === "running" || r.needsAttention || (r.runningChildren ?? 0) > 0 || r.attentionChildren)) {
        set.add(r.id)
      }
    }
    return set
  })

  const visible = createMemo(() =>
    filterTreeRows(rawRows(), {
      activeOnly: activeOnly(),
      collapsed: collapsed(),
      autoExpandedRoots: autoExpandedRoots(),
      defaultCollapseRoots: scope() === "all",
    }),
  )

  const shown = createMemo(() => {
    const all = visible()
    return expanded() || all.length <= ROW_LIMIT ? all : all.slice(0, ROW_LIMIT)
  })
  const more = createMemo(() => nonEllipsisCount(visible()) - nonEllipsisCount(shown()))

  const byId = createMemo(() => new Map(rawRows().map((row) => [row.id, row])))
  const shownById = createMemo(() => new Map(shown().map((row) => [row.id, row])))
  const shownIds = createMemo(() => shown().map((row) => row.id))

  const anyRunning = createMemo(() =>
    rawRows().some((row) => !row.ellipsis && row.status === "running"),
  )

  const liveCount = createMemo(() => {
    let n = 0
    for (const r of rawRows()) {
      if (!r.ellipsis && (r.status === "running" || r.needsAttention)) n++
    }
    return n
  })

  createEffect(() => {
    if (!anyRunning()) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    onCleanup(() => clearInterval(timer))
  })

  const footer = createMemo(() => {
    const list = rawRows()
    let subagents = 0
    let roots = 0
    let running = 0
    let input = 0
    let output = 0
    let read = 0
    let write = 0
    let cost = 0

    for (const r of list) {
      if (r.ellipsis) continue
      if (r.isRoot) roots++
      else subagents++
      if (r.status === "running") running++
      if (!r.isRoot) {
        input += r.tokens.input
        output += r.tokens.output
        read += r.tokens.cacheRead
        write += r.tokens.cacheWrite
        cost += r.cost
      }
    }

    const total = input + output + read + write
    return {
      roots,
      subagents,
      running,
      total: formatTokens(total),
      cost: formatCost(cost),
    }
  })

  const detail = createMemo(() => {
    const id = openOutput()
    return id === undefined ? undefined : byId().get(id)
  })

  createEffect(() => {
    if (rawRows().length === 0) return
    const id = openOutput()
    if (id !== undefined && !byId().has(id)) {
      setOpenOutput(undefined)
      setOutputTab("output")
    }
  })

  const requestOutput = (id: string) => {
    const messages = props.session.server.data.session.message
    if (messages.list(id).length > 0 || messages.loading(id) || outputRequests.has(id)) return
    outputRequests.add(id)
    setPendingOutputs(new Set(pendingOutputs()).add(id))
    void messages
      .sync(id)
      .catch((error: unknown) => {
        outputRequests.delete(id)
        ctx.toast.show({ variant: "error", title: ctx.t("output.error", { message: message(error) }) })
      })
      .finally(() => {
        const next = new Set(pendingOutputs())
        next.delete(id)
        setPendingOutputs(next)
      })
  }

  let requestedDetail: string | undefined
  createEffect(() => {
    const id = detail()?.id
    if (id === undefined) {
      requestedDetail = undefined
      return
    }
    if (id === requestedDetail) return
    requestedDetail = id
    untrack(() => requestOutput(id))
  })

  const toggleOutput = (id: string) => {
    if (openOutput() === id) {
      setOpenOutput(undefined)
      setOutputTab("output")
      queueMicrotask(() => {
        if (listScroll) listScroll.scrollTop = panelState(props.session.key).scrollTop
        listRows.get(id)?.focus({ preventScroll: true })
      })
      return
    }
    panelState(props.session.key).scrollTop = listScroll?.scrollTop ?? 0
    setOpenOutput(id)
    setOutputTab("output")
    requestOutput(id)
    queueMicrotask(() => detailRow?.focus())
  }

  const toggleCollapse = (id: string, currentlyCollapsed: boolean) => {
    const next = new Map(collapsed())
    next.set(id, !currentlyCollapsed)
    setCollapsed(next)
    // Expanding a branch lazily syncs its children in case it's an older chat.
    if (currentlyCollapsed && !syncedRoots.has(id)) {
      syncedRoots.add(id)
      void props.session.server.data.session.sync(id, { children: true }).catch(() => {})
    }
  }

  const openChat = (id: string) => {
    props.onOpenChat?.(id)
    ctx.tabs.open({ server: props.session.server.id, id }, { focus: true })
  }

  const trackRow = (el: HTMLButtonElement, id: string, where: "list" | "detail") => {
    if (where === "detail") {
      detailRow = el
      onCleanup(() => {
        if (detailRow === el) detailRow = undefined
      })
      return
    }
    listRows.set(id, el)
    onCleanup(() => {
      if (listRows.get(id) === el) listRows.delete(id)
    })
  }

  const rowUi: RowUi = {
    ctx,
    get session() {
      return props.session
    },
    scope,
    now,
    trackRow,
    toggleOutput,
    toggleCollapse,
    openChat,
  }

  return (
    <div class="sd-root">
      <Show
        when={detail()}
        fallback={
          <>
            <div class="sd-head">
              <div class="sd-seg" role="tablist" aria-label="Scope">
                <button
                  type="button"
                  role="tab"
                  class="sd-seg-btn"
                  classList={{ "sd-seg-active": scope() === "all" }}
                  aria-selected={scope() === "all"}
                  onClick={() => setScope("all")}
                >
                  {ctx.t("scope.all")}
                </button>
                <button
                  type="button"
                  role="tab"
                  class="sd-seg-btn"
                  classList={{ "sd-seg-active": scope() === "chat" }}
                  aria-selected={scope() === "chat"}
                  onClick={() => setScope("chat")}
                >
                  {ctx.t("scope.chat")}
                </button>
              </div>
              <button
                type="button"
                class="sd-filter-pill"
                classList={{ "sd-filter-on": activeOnly() }}
                aria-pressed={activeOnly()}
                onClick={() => setActiveOnly(!activeOnly())}
              >
                <Show when={liveCount() > 0}>
                  <span class="sd-dot sd-dot-running" />
                </Show>
                <span>{ctx.t("filter.active")}</span>
                <Show when={liveCount() > 0}>
                  <span class="sd-filter-count">{liveCount()}</span>
                </Show>
              </button>
            </div>

            <div
              class="sd-scroll"
              ref={(el) => (listScroll = el)}
              onScroll={(event) => {
                panelState(props.session.key).scrollTop = event.currentTarget.scrollTop
              }}
            >
              <Show
                when={rawRows().length > 0}
                fallback={
                  <div class="sd-empty">
                    {ctx.t(
                      loading()
                        ? "state.loading"
                        : scope() === "all"
                          ? "state.emptyAll"
                          : "state.empty",
                    )}
                  </div>
                }
              >
                <Show
                  when={shown().length > 0}
                  fallback={<div class="sd-empty">{ctx.t("filter.empty")}</div>}
                >
                  <div class="sd-list">
                    <For each={shownIds()}>
                      {(id) => rowView(rowUi, () => shownById().get(id)!)}
                    </For>
                    <Show when={more() > 0}>
                      <button type="button" class="sd-more" onClick={() => setExpanded(true)}>
                        {ctx.t("state.more", { count: more() })}
                      </button>
                    </Show>
                  </div>
                </Show>
              </Show>
            </div>
          </>
        }
      >
        {(row) => (
          <div class="sd-detail">
            {rowLine(rowUi, row, "detail")}
            <OutputBlock
              data={props.session.server.data.session}
              id={row().id}
              depth={0}
              pending={pendingOutputs().has(row().id)}
              tab={outputTab()}
              onTab={setOutputTab}
            />
          </div>
        )}
      </Show>

      <Show when={rawRows().length > 0}>
        <div class="sd-footer">
          <Show
            when={scope() === "all"}
            fallback={
              <>
                <span>{ctx.t("footer.agents", { count: footer().subagents })}</span>
                <Show when={footer().subagents > 0}>
                  <span class="sd-footer-sep" aria-hidden="true">·</span>
                  <span class="sd-num">{footer().total}</span>
                  <span class="sd-footer-sep" aria-hidden="true">·</span>
                  <span class="sd-num">{footer().cost}</span>
                </Show>
              </>
            }
          >
            <Show when={footer().running > 0}>
              <span class="sd-footer-live">{ctx.t("footer.running", { count: footer().running })}</span>
              <span class="sd-footer-sep" aria-hidden="true">·</span>
            </Show>
            <span>{ctx.t("footer.chats", { count: footer().roots })}</span>
            <Show when={footer().subagents > 0}>
              <span class="sd-footer-sep" aria-hidden="true">·</span>
              <span>{ctx.t("footer.agents", { count: footer().subagents })}</span>
            </Show>
          </Show>
        </div>
      </Show>
    </div>
  )
}
