import {
  Command,
  ComposerPill,
  MenuItem,
  Panel,
  Plugin,
  Style,
  type ComposerPillRow,
  type PanelTab,
} from "@opencode/plugin/gui"
import { createEffect, createMemo, createSignal } from "solid-js"
import { definition } from "./gui/definition.js"
import { DashboardView } from "./gui/dashboard.js"
import { forgetPanelState } from "./gui/panel-state.js"
import { panelCss } from "./gui/css.js"
import { resolveRootID, visibleForest, visibleRows, type AgentStatus } from "./gui/model.js"

type Snapshot = { status: AgentStatus; title: string; agent?: string; endedAt?: number; busyAt?: number }

/** Statuses worth a notification; `idle` is a waypoint, not an end. */
const TERMINAL: ReadonlySet<AgentStatus> = new Set(["succeeded", "failed", "interrupted"])

export default Plugin.define({
  ...definition,
  setup(ctx) {
    const key = `${ctx.id}:agents`
    let pinned = false
    let keepVisible = false
    let pendingRevealId: string | undefined
    const pin = () => {
      pinned = true
      keepVisible = true
    }

    const onOpenChat = (targetId: string) => {
      pinned = true
      keepVisible = true
      pendingRevealId = targetId
    }

    let initialized = false
    createEffect(() => {
      if (initialized) return
      if (!ctx.layout.ready()) return
      const current = ctx.sessions.current()
      if (!current) return
      initialized = true
      const state = ctx.layout.state(key, current)
      pinned =
        state !== "closed" ||
        ctx.sessions.list().some((session) => ctx.layout.state(key, session) !== "closed")
      keepVisible = state === "visible"
      if (pinned && state === "closed") {
        ctx.layout.open(key, current, { tab: "append" })
      }
    })

    // Track whether the user manually hid/collapsed the side panel while staying on the same session.
    let trackedKey: string | undefined
    createEffect(() => {
      if (!ctx.layout.ready()) return
      const current = ctx.sessions.current()
      if (!current || !current.location) return
      const state = ctx.layout.state(key, current)
      const switched = current.key !== trackedKey

      if (switched) {
        trackedKey = current.key
        const wantVisible = keepVisible || pendingRevealId === current.id
        if (pendingRevealId === current.id) pendingRevealId = undefined
        if (wantVisible && state !== "visible") {
          ctx.layout.open(key, current, { tab: "select" })
          return
        }
        if (pinned && state === "closed") {
          ctx.layout.open(key, current, { tab: "append" })
        }
        return
      }

      // Same session: mirror whether the panel is currently visible (unless a navigation reveal is pending).
      if (pendingRevealId === current.id) {
        pendingRevealId = undefined
        if (state !== "visible") {
          ctx.layout.open(key, current, { tab: "select" })
          return
        }
      }
      if (state === "visible") {
        pinned = true
        keepVisible = true
      } else if (state === "active" || state === "closed") {
        keepVisible = false
      }
    })

    // Family subagents of the current chat (climbs up to root so navigating into a subagent keeps notifications working).
    const currentRows = createMemo(() => {
      const current = ctx.sessions.current()
      return current ? visibleRows(current.server.data.session, current) : undefined
    })

    // Running count shown on the tab title (all active subagents when in "all" scope, else current family).
    const [running, setRunning] = createSignal(0)
    createEffect(() => {
      const current = ctx.sessions.current()
      if (!current) {
        setRunning(0)
        return
      }
      if (ctx.stores.prefs.value.scope === "all") {
        const forest = visibleForest(current.server.data.session, current)
        setRunning(forest.filter((row) => !row.ellipsis && row.status === "running").length)
      } else {
        setRunning(currentRows()?.filter((row) => !row.ellipsis && row.status === "running").length ?? 0)
      }
    })

    let snapshot = new Map<string, Snapshot>()
    let routeRoot: string | undefined
    createEffect(() => {
      const current = ctx.sessions.current()
      const rows = currentRows()
      const next = new Map<string, Snapshot>()
      if (current && rows) {
        for (const row of rows) {
          if (row.ellipsis) continue
          next.set(row.id, {
            status: row.status,
            title: row.title,
            agent: row.agent,
            endedAt: row.endedAt,
            busyAt: row.busyAt,
          })
        }
      }
      const nextRoot = current
        ? `${current.server.id}\n${resolveRootID(current.server.data.session.list(), current.id)}`
        : undefined
      const previous = nextRoot && nextRoot === routeRoot ? snapshot : undefined
      routeRoot = nextRoot
      snapshot = next
      if (!current || !previous) return
      for (const [id, row] of next) {
        const prior = previous.get(id)
        if (!prior || prior.status === row.status || !TERMINAL.has(row.status)) continue
        void ctx.attention.notify({
          title: ctx.t("notify.done", { title: row.title }),
          message: row.agent,
          variant: row.status === "failed" ? "error" : "default",
          session: { server: current.server.id, id },
          id: `${nextRoot}:${id}:${row.status}:${row.endedAt ?? row.busyAt ?? 0}`,
        })
      }
    })

    const tab: PanelTab = {
      id: "agents",
      get title() {
        const count = running()
        return count > 0 ? `${ctx.t("panel.title")} · ${count}` : ctx.t("panel.title")
      },
      closable: "compact",
      fallback: true,
    }

    const panel: Panel = {
      id: "agents-side",
      region: "side",
      width: 340,
      mobile: {
        get title() {
          return ctx.t("panel.title")
        },
        order: 62,
        kind: "menu",
        icon: "fork",
      },
      list: (input) => (pinned || input.open.includes("agents") ? [tab] : []),
      render: (props) => <DashboardView session={props.session} onOpenChat={onOpenChat} />,
      close: (input) => {
        pinned = false
        keepVisible = false
        forgetPanelState(input.session.key)
      },
    }

    ctx.add(Panel, panel)
    ctx.add(Style, panelCss)

    // Subtle composer pill when the current chat has subagents — click to jump straight to any child or open the tree panel.
    ctx.add(ComposerPill, {
      id: "subagent-tree",
      order: 20,
      show: (input) => {
        const rows = visibleRows(input.session.server.data.session, input.session).filter((r) => !r.ellipsis)
        if (rows.length === 0) return undefined
        const active = rows.filter((r) => r.status === "running").length
        const attention = rows.some((r) => r.needsAttention)
        const failed = rows.some((r) => r.status === "failed")
        const menuRows: ComposerPillRow[] = [
          ...rows.slice(0, 12).map((r): ComposerPillRow => ({
            id: r.id,
            label: `${"  ".repeat(r.depth)}${r.title}`,
            icon:
              r.status === "running"
                ? "status"
                : r.status === "failed"
                  ? "circle-x"
                  : r.status === "succeeded"
                    ? "circle-check"
                    : "fork",
            tone: r.needsAttention
              ? "warning"
              : r.status === "failed"
                ? "danger"
                : r.status === "succeeded"
                  ? "success"
                  : undefined,
            detail: r.agent,
            run: () => ctx.tabs.open({ server: input.session.server.id, id: r.id }, { focus: true }),
          })),
          {
            id: "__open_panel",
            label: ctx.t("pill.openPanel"),
            icon: "sidebar",
            run: () => {
              pin()
              ctx.layout.open(key, input.session)
            },
          },
        ]
        return {
          icon: "fork",
          label: active > 0 ? ctx.t("pill.running", { count: active }) : ctx.t("pill.subagents", { count: rows.length }),
          tone: attention ? "warning" : failed ? "danger" : undefined,
          title: ctx.t("menu.open"),
          rows: menuRows,
        }
      },
    })

    ctx.add(
      MenuItem,
      (): MenuItem => {
        const session = ctx.sessions.current()
        return {
          menu: "session.panel",
          id: "open",
          title: ctx.t("menu.open"),
          icon: "fork",
          keybind: `${ctx.id}.open`,
          opened: !!session && ctx.layout.state(key, session) !== "closed",
          run: () => {
            const current = ctx.sessions.current()
            pin()
            if (current) ctx.layout.open(key, current)
          },
        }
      },
    )
    ctx.add(
      Command,
      (): Command => ({
        id: "open",
        title: ctx.t("command.open"),
        bind: "mod+alt+a",
        section: "navigation",
        slash: { name: "agents" },
        enabled: !!ctx.sessions.current(),
        run: () => {
          const current = ctx.sessions.current()
          pin()
          if (current) ctx.layout.open(key, current)
        },
      }),
    )
  },
})
