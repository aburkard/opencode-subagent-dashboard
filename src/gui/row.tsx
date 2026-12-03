import { Show, createEffect, createMemo } from "solid-js"
import type { MountedSession, SetupContext } from "@opencode/plugin/gui"
import { formatCost, formatElapsed, formatTokens, reasoningBlocks, type Row, type TreeScope } from "./model.js"
import type { definition } from "./definition.js"
import { ReasonBlocks, TokenChip } from "./bits.js"

/** What a row needs from the panel: context, current session, scope, clock, and handlers. */
export type RowUi = {
  ctx: SetupContext<typeof definition>
  readonly session: MountedSession
  scope: () => TreeScope
  now: () => number
  trackRow: (el: HTMLButtonElement, id: string, where: "list" | "detail") => void
  toggleOutput: (id: string) => void
  toggleCollapse: (id: string, currentlyCollapsed: boolean) => void
  openChat: (id: string) => void
}

function rowTime(row: Row, now: number): string {
  if (row.status === "running" && row.busyAt !== undefined) return formatElapsed(now - row.busyAt)
  if (row.endedAt !== undefined && row.busyAt !== undefined) return formatElapsed(row.endedAt - row.busyAt)
  return ""
}

function rowCost(row: Row): string {
  return row.status === "running" && row.cost === 0 ? "—" : formatCost(row.cost)
}

function statusKey(row: Row): string {
  if (row.needsAttention) return "attention"
  return row.status
}

function dotClass(row: Row): string {
  if (row.needsAttention) return "sd-dot sd-dot-attention"
  if (row.status === "running") return "sd-dot sd-dot-running"
  if (row.status === "failed") return "sd-dot sd-dot-failed"
  if (row.status === "interrupted") return "sd-dot sd-dot-interrupted"
  if (row.status === "succeeded" && !row.isRoot) return "sd-dot sd-dot-succeeded"
  return "sd-dot sd-dot-idle"
}

/** Token breakdown used for tooltips and the inline detail header. */
export function tokenGroups(ctx: RowUi["ctx"], row: Row) {
  const tokens = row.tokens
  const cache = tokens.cacheRead + tokens.cacheWrite
  const total = tokens.input + tokens.output + cache
  const empty = tokens.input === 0 && tokens.output === 0 && cache === 0
  const input = formatTokens(tokens.input)
  const output = formatTokens(tokens.output)
  const cacheRead = formatTokens(tokens.cacheRead)
  const cacheWrite = formatTokens(tokens.cacheWrite)
  const sum = formatTokens(total)
  return {
    dash: empty && (row.status === "running" || row.pending),
    empty,
    input,
    output,
    cacheRead,
    cacheWrite,
    total: sum,
    aria: `${ctx.t("row.breakdown", { input, output, cache: formatTokens(cache) })} · ${ctx.t("footer.total")} ${sum}`,
    inputAria: `${ctx.t("token.input")} ${input}`,
    outputAria: `${ctx.t("token.output")} ${output}`,
    cacheReadAria: `${ctx.t("token.cacheRead")} ${cacheRead}`,
    cacheWriteAria: `${ctx.t("token.cacheWrite")} ${cacheWrite}`,
    totalAria: `${ctx.t("footer.total")} ${sum}`,
  }
}

export function detailHeader(ui: RowUi, row: () => Row) {
  const { ctx } = ui
  const groups = createMemo(() => tokenGroups(ctx, row()))
  const elapsed = createMemo(() => rowTime(row(), ui.now()) || "—")

  return (
    <div class="sd-detail-head">
      <div class="sd-rowline">
        <ctx.ui.Tooltip value={ctx.t("row.back")}>
          <ctx.ui.IconButton
            class="sd-back"
            icon="arrow-left"
            size="small"
            variant="ghost-muted"
            label={ctx.t("row.back")}
            onClick={() => ui.toggleOutput(row().id)}
          />
        </ctx.ui.Tooltip>
        <button
          type="button"
          class="sd-row sd-row-detail"
          ref={(el) => ui.trackRow(el, row().id, "detail")}
          aria-expanded={true}
          onClick={() => ui.toggleOutput(row().id)}
        >
          <span class={dotClass(row())} />
          <span class="sd-title">{row().title}</span>
        </button>
        <ctx.ui.Tooltip value={ctx.t("row.openChat")}>
          <ctx.ui.IconButton
            class="sd-open"
            icon="square-arrow-top-right"
            size="small"
            variant="ghost-muted"
            label={ctx.t("row.openChat")}
            disabled={row().missing}
            onClick={(event) => {
              event.stopPropagation()
              ui.openChat(row().id)
            }}
          />
        </ctx.ui.Tooltip>
      </div>
      <div class="sd-detail-meta">
        <Show when={row().agent}>
          <span class="sd-agent">{row().agent}</span>
        </Show>
        <span class="sd-num">{elapsed()}</span>
        <Show when={!groups().empty}>
          <span class="sd-meta-sep">·</span>
          <TokenChip icon="↑" label={groups().inputAria} text={groups().input} />
          <TokenChip icon="↓" label={groups().outputAria} text={groups().output} />
          <TokenChip icon="R" label={groups().cacheReadAria} text={groups().cacheRead} />
          <TokenChip icon="W" label={groups().cacheWriteAria} text={groups().cacheWrite} />
          <span class="sd-num">{groups().total}</span>
          <span class="sd-meta-sep">·</span>
          <span class="sd-num">{rowCost(row())}</span>
        </Show>
      </div>
    </div>
  )
}

export function rowLine(ui: RowUi, row: () => Row, where: "list" | "detail") {
  if (where === "detail") return detailHeader(ui, row)

  const { ctx } = ui
  const groups = createMemo(() => tokenGroups(ctx, row()))
  const hasChildren = createMemo(() => (row().childCount ?? 0) > 0)
  const isCurrent = createMemo(() => row().id === ui.session.id)
  const elapsed = createMemo(() => rowTime(row(), ui.now()))
  const tooltipText = createMemo(() => {
    const r = row()
    const parts = [r.title]
    if (r.agent && !r.isRoot) parts.push(r.agent)
    parts.push(ctx.t(`status.${statusKey(r)}`))
    if (elapsed()) parts.push(elapsed())
    if (!groups().empty) parts.push(`${groups().total} · ${rowCost(r)}`)
    return parts.join(" · ")
  })

  const onRowClick = () => {
    const r = row()
    if (r.ellipsis) return
    if (ui.scope() === "all") {
      if (r.id === ui.session.id && !r.isRoot) {
        ui.toggleOutput(r.id)
      } else {
        ui.openChat(r.id)
      }
      return
    }
    // "This chat" mode: clicking the root jumps back to it; clicking a subagent peeks its transcript inline.
    if (r.isRoot) {
      if (r.id !== ui.session.id) ui.openChat(r.id)
      return
    }
    ui.toggleOutput(r.id)
  }

  return (
    <div
      class="sd-rowline"
      classList={{
        "sd-current": isCurrent(),
        "sd-is-root": Boolean(row().isRoot),
      }}
      style={{ "padding-left": `${6 + row().depth * 14}px` }}
    >
      <Show
        when={hasChildren() && !row().ellipsis}
        fallback={<span class="sd-chevron-spacer" aria-hidden="true" />}
      >
        <button
          type="button"
          class="sd-chevron"
          aria-label={ctx.t("row.toggleBranch")}
          aria-expanded={!row().collapsed}
          onClick={(event) => {
            event.stopPropagation()
            ui.toggleCollapse(row().id, Boolean(row().collapsed))
          }}
        >
          <ctx.ui.Icon name={row().collapsed ? "chevron-right" : "chevron-down"} size="small" />
        </button>
      </Show>

      <button
        type="button"
        class="sd-row"
        ref={(el) => ui.trackRow(el, row().id, "list")}
        title={row().ellipsis ? undefined : tooltipText()}
        classList={{
          "sd-muted": row().missing,
          "sd-pending": row().pending,
          "sd-deep": row().depth > 0,
        }}
        disabled={row().missing}
        aria-hidden={row().ellipsis ? "true" : undefined}
        aria-current={isCurrent() ? "page" : undefined}
        aria-label={row().ellipsis ? undefined : tooltipText()}
        onClick={onRowClick}
      >
        <Show when={!row().ellipsis} fallback={<span class="sd-title">…</span>}>
          <span class={dotClass(row())} />
          <span class="sd-title">{row().title}</span>
          <span class="sd-right">
            <Show when={hasChildren()}>
              <span
                class="sd-branch-badge"
                classList={{
                  "sd-branch-running": (row().runningChildren ?? 0) > 0,
                  "sd-branch-attention": Boolean(row().attentionChildren),
                }}
              >
                <ctx.ui.Icon name="fork" size="small" />
                <span>{row().childCount}</span>
              </span>
            </Show>
            <Show when={!hasChildren() && !row().isRoot}>
              <Show
                when={row().status === "running" && elapsed()}
                fallback={
                  <Show when={row().agent}>
                    <span class="sd-agent">{row().agent}</span>
                  </Show>
                }
              >
                <span class="sd-num sd-time">{elapsed()}</span>
              </Show>
            </Show>
          </span>
        </Show>
      </button>

      <Show when={!row().ellipsis && !row().missing}>
        <Show
          when={ui.scope() === "all"}
          fallback={
            <Show when={!row().isRoot || row().id !== ui.session.id}>
              <ctx.ui.Tooltip value={ctx.t("row.openChat")}>
                <ctx.ui.IconButton
                  class="sd-action"
                  icon="square-arrow-top-right"
                  size="small"
                  variant="ghost-muted"
                  label={ctx.t("row.openChat")}
                  onClick={(event) => {
                    event.stopPropagation()
                    ui.openChat(row().id)
                  }}
                />
              </ctx.ui.Tooltip>
            </Show>
          }
        >
          <Show when={!row().isRoot}>
            <ctx.ui.Tooltip value={ctx.t("row.peek")}>
              <ctx.ui.IconButton
                class="sd-action"
                icon="eye"
                size="small"
                variant="ghost-muted"
                label={ctx.t("row.peek")}
                onClick={(event) => {
                  event.stopPropagation()
                  ui.toggleOutput(row().id)
                }}
              />
            </ctx.ui.Tooltip>
          </Show>
        </Show>
      </Show>
    </div>
  )
}

export function rowView(ui: RowUi, row: () => Row) {
  const showInlineReasoning = () => ui.scope() === "chat" && !row().isRoot && row().status === "running"
  const messages = createMemo(() => (showInlineReasoning() ? ui.session.server.data.session.message.list(row().id) : []))
  const blocks = createMemo(() => (showInlineReasoning() ? reasoningBlocks(messages()).slice(-3) : []))

  let synced = false
  createEffect(() => {
    if (!showInlineReasoning() || row().pending || synced) return
    if (messages().length > 0) {
      synced = true
      return
    }
    synced = true
    void ui.session.server.data.session.message.sync(row().id).catch(() => {})
  })

  return (
    <div class="sd-item">
      {rowLine(ui, row, "list")}
      <Show when={showInlineReasoning() && blocks().length > 0}>
        <div class="sd-reason" style={{ "margin-left": `${26 + row().depth * 14}px` }}>
          <ReasonBlocks blocks={blocks} />
        </div>
      </Show>
    </div>
  )
}
