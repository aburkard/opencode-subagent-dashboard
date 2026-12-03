import type { ServerRef } from "@opencode/plugin/gui"

export type SessionInfo = ReturnType<ServerRef["data"]["session"]["list"]>[number]

export type SessionMessageInfo = ReturnType<ServerRef["data"]["session"]["message"]["list"]>[number]

export type AgentStatus = "running" | "succeeded" | "failed" | "interrupted" | "idle"

export type TreeScope = "all" | "chat"

export type Row = {
  id: string
  parentID?: string
  depth: number
  agent?: string
  title: string
  status: AgentStatus
  outcome?: "succeeded" | "failed" | "interrupted"
  tokens: { input: number; output: number; cacheRead: number; cacheWrite: number }
  cost: number
  startedAt: number
  updatedAt?: number
  endedAt?: number
  busyAt?: number
  missing: boolean
  pending: boolean
  /** A synthetic "children not shown" marker under a row at `MAX_DEPTH`. */
  ellipsis?: boolean
  /** True for top-level chats (not a subagent or fork of another unarchived session). */
  isRoot?: boolean
  /** True when attached to its parent via `fork.sessionID` instead of `parentID`. */
  isFork?: boolean
  /** True when the session has a pending permission prompt or question form. */
  needsAttention?: boolean
  /** Total non-ellipsis descendants beneath this node. */
  childCount?: number
  /** Count of running descendants beneath this node. */
  runningChildren?: number
  /** True when any descendant needs user attention. */
  attentionChildren?: boolean
  /** True when this node has children that are currently collapsed out of the visible list. */
  collapsed?: boolean
}

export type BuildDeps = {
  status(id: string): "idle" | "running"
  missing(id: string): boolean
  needsAttention?(id: string): boolean
}

export type BackgroundSubagent = {
  id: string
  type: string
  label: string
  agent?: string
}

/** Deepest row depth for `buildTree` (legacy 0-based subagent depth); forest allows one extra root level. */
const MAX_DEPTH = 3

/** Parent link unifying subagents (`parentID`) and forked sessions (`fork.sessionID`). */
export function effectiveParentID(info: SessionInfo): string | undefined {
  return info.parentID ?? info.fork?.sessionID
}

/** Walks up `parentID` / `fork.sessionID` within `infos` to find the root session ID. */
export function resolveRootID(infos: readonly SessionInfo[], sessionID: string): string {
  const byId = new Map<string, SessionInfo>()
  for (const info of infos) byId.set(info.id, info)
  let current = sessionID
  const visited = new Set<string>([current])
  while (true) {
    const item = byId.get(current)
    const parent = item ? effectiveParentID(item) : undefined
    if (!parent || visited.has(parent) || !byId.has(parent)) return current
    visited.add(parent)
    current = parent
  }
}

function toRow(info: SessionInfo, depth: number, deps: BuildDeps, isRoot = false): Row {
  const running = deps.status(info.id) === "running"
  const attention = deps.needsAttention?.(info.id) ?? false
  return {
    id: info.id,
    parentID: effectiveParentID(info),
    depth,
    agent: info.agent,
    title: info.title?.trim() || info.agent || info.id,
    status: running ? "running" : (info.outcome ?? "idle"),
    outcome: info.outcome,
    tokens: {
      input: info.tokens.input,
      output: info.tokens.output,
      cacheRead: info.tokens.cache.read,
      cacheWrite: info.tokens.cache.write,
    },
    cost: info.cost,
    startedAt: info.time.created,
    updatedAt: info.time.updated,
    endedAt: info.time.idle,
    busyAt: info.time.busy,
    missing: deps.missing(info.id),
    pending: false,
    isRoot,
    isFork: !info.parentID && Boolean(info.fork?.sessionID),
    needsAttention: attention,
    childCount: 0,
    runningChildren: 0,
    attentionChildren: false,
  }
}

/** Marker under a row at `MAX_DEPTH`, telling that its children are not expanded. */
function ellipsisRow(parent: Row): Row {
  return {
    id: `${parent.id}:ellipsis`,
    parentID: parent.id,
    depth: parent.depth + 1,
    title: "…",
    status: "idle",
    tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    cost: 0,
    startedAt: 0,
    missing: true,
    pending: false,
    ellipsis: true,
  }
}

/** Stable: running first, then newest `startedAt` first. Does not mutate `rows`. */
export function sortRows<T extends { status: AgentStatus; startedAt: number; needsAttention?: boolean }>(rows: T[]): T[] {
  const rank = (row: T) => (row.status === "running" ? 0 : row.needsAttention ? 1 : 2)
  return [...rows].sort((a, b) => rank(a) - rank(b) || b.startedAt - a.startedAt)
}

/** All descendants of `rootID` by `parentID` (or `fork.sessionID`), DFS; direct children have depth 0. */
export function buildTree(infos: SessionInfo[], rootID: string, deps: BuildDeps): Row[] {
  const children = new Map<string, SessionInfo[]>()
  for (const info of infos) {
    const parent = effectiveParentID(info)
    if (!parent) continue
    const siblings = children.get(parent)
    if (siblings) siblings.push(info)
    else children.set(parent, [info])
  }

  const rows: Row[] = []
  const seen = new Set<string>([rootID])

  const walk = (parentID: string, depth: number): { count: number; running: number; attention: boolean } => {
    if (depth > MAX_DEPTH) return { count: 0, running: 0, attention: false }
    const siblings = children.get(parentID)
    if (!siblings) return { count: 0, running: 0, attention: false }
    let count = 0
    let running = 0
    let attention = false
    for (const row of sortRows(siblings.map((info) => toRow(info, depth, deps)))) {
      if (seen.has(row.id)) continue
      seen.add(row.id)
      rows.push(row)
      if (depth === MAX_DEPTH && children.has(row.id)) {
        rows.push(ellipsisRow(row))
        const hidden = children.get(row.id) ?? []
        row.childCount = hidden.length
      } else {
        const sub = walk(row.id, depth + 1)
        row.childCount = sub.count
        row.runningChildren = sub.running
        row.attentionChildren = sub.attention
        count += sub.count
        running += sub.running
        attention ||= sub.attention
      }
      count += 1
      if (row.status === "running") running += 1
      if (row.needsAttention) attention = true
    }
    return { count, running, attention }
  }

  walk(rootID, 0)
  return rows
}

/**
 * Builds a complete multi-chat tree of all non-archived root sessions and their nested
 * subagents/forks, sorted with live/attention trees first and then most recently updated.
 */
export function buildSessionForest(
  infos: readonly SessionInfo[],
  deps: BuildDeps,
  current?: { readonly id: string; readonly background: readonly BackgroundSubagent[] },
): Row[] {
  const activeInfos = infos.filter((info) => !info.time.archived)
  const byId = new Map<string, SessionInfo>()
  const children = new Map<string, SessionInfo[]>()
  for (const info of activeInfos) byId.set(info.id, info)

  const roots: SessionInfo[] = []
  for (const info of activeInfos) {
    const parent = effectiveParentID(info)
    if (parent && byId.has(parent)) {
      const list = children.get(parent)
      if (list) list.push(info)
      else children.set(parent, [info])
    } else if (!info.parentID) {
      roots.push(info)
    }
  }

  const currentRoot = current ? resolveRootID(activeInfos, current.id) : undefined
  const seen = new Set<string>()
  const maxForestDepth = MAX_DEPTH + 1

  const buildBranch = (
    info: SessionInfo,
    depth: number,
    isRoot: boolean,
  ): { rows: Row[]; running: number; attention: boolean; latestUpdate: number } => {
    const row = toRow(info, depth, deps, isRoot)
    const branchRows: Row[] = [row]
    let totalChildren = 0
    let runningChildren = 0
    let attentionChildren = false
    let latestUpdate = info.time.updated || info.time.created

    // Inject pending background subagents not yet synced to the store under the current session.
    const extraPending: Row[] = []
    if (current && info.id === current.id) {
      const known = new Set((children.get(info.id) ?? []).map((c) => c.id))
      for (const task of current.background) {
        if (task.type !== "subagent" || known.has(task.id) || seen.has(task.id)) continue
        seen.add(task.id)
        extraPending.push({
          id: task.id,
          parentID: info.id,
          depth: depth + 1,
          agent: task.agent,
          title: task.label || task.agent || task.id,
          status: "running",
          tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
          cost: 0,
          startedAt: Date.now(),
          updatedAt: Date.now(),
          missing: false,
          pending: true,
          childCount: 0,
          runningChildren: 0,
          attentionChildren: false,
        })
      }
    }

    for (const p of extraPending) {
      branchRows.push(p)
      totalChildren += 1
      runningChildren += 1
    }

    const kids = children.get(info.id)
    if (kids && kids.length > 0) {
      if (depth >= maxForestDepth) {
        branchRows.push(ellipsisRow(row))
        totalChildren += kids.length
      } else {
        const sortedKids = sortRows(kids.map((k) => ({ info: k, row: toRow(k, depth + 1, deps) }))
          .map(({ info: k, row: r }) => ({
            info: k,
            status: r.status,
            startedAt: r.startedAt,
            needsAttention: r.needsAttention,
          })))
        for (const item of sortedKids) {
          if (seen.has(item.info.id)) continue
          seen.add(item.info.id)
          const sub = buildBranch(item.info, depth + 1, false)
          branchRows.push(...sub.rows)
          totalChildren += 1 + (sub.rows[0]?.childCount ?? 0)
          runningChildren += (sub.rows[0]?.status === "running" ? 1 : 0) + sub.running
          attentionChildren ||= Boolean(sub.rows[0]?.needsAttention) || sub.attention
          if (sub.latestUpdate > latestUpdate) latestUpdate = sub.latestUpdate
        }
      }
    }

    row.childCount = totalChildren
    row.runningChildren = runningChildren
    row.attentionChildren = attentionChildren
    return { rows: branchRows, running: runningChildren, attention: attentionChildren, latestUpdate }
  }

  const rootBranches: Array<{
    rootID: string
    rows: Row[]
    hasRunning: boolean
    hasAttention: boolean
    hasChildren: boolean
    isCurrent: boolean
    latestUpdate: number
  }> = []

  for (const rootInfo of roots) {
    if (seen.has(rootInfo.id)) continue
    seen.add(rootInfo.id)
    const built = buildBranch(rootInfo, 0, true)
    const rootRow = built.rows[0]!
    rootBranches.push({
      rootID: rootInfo.id,
      rows: built.rows,
      hasRunning: rootRow.status === "running" || built.running > 0,
      hasAttention: Boolean(rootRow.needsAttention) || built.attention,
      hasChildren: (rootRow.childCount ?? 0) > 0,
      isCurrent: rootInfo.id === currentRoot,
      latestUpdate: built.latestUpdate,
    })
  }

  rootBranches.sort((a, b) => {
    const rank = (x: (typeof rootBranches)[number]) =>
      x.hasRunning ? 0 : x.hasAttention ? 1 : 2
    const diff = rank(a) - rank(b)
    if (diff !== 0) return diff
    return b.latestUpdate - a.latestUpdate
  })

  const flat: Row[] = []
  for (const b of rootBranches) flat.push(...b.rows)
  return flat
}

/**
 * Builds the tree for the current chat's family (climbing up to its root session so navigating
 * into a subagent never blanks out the tree). Returns `[]` when the root has no subagents/forks.
 */
export function buildFamilyRows(
  data: SessionData,
  session: { readonly id: string; readonly background: readonly BackgroundSubagent[] },
): { rootID: string; rows: Row[] } {
  const infos = data.list()
  const rootID = resolveRootID(infos, session.id)
  const deps = makeDeps(data)
  const descendants = mergeBackground(buildTree(infos, rootID, deps), session.background)
  if (descendants.length === 0) return { rootID, rows: [] }

  const rootInfo = infos.find((i) => i.id === rootID)
  if (!rootInfo) return { rootID, rows: descendants }

  const rootRow = toRow(rootInfo, 0, deps, true)
  let total = 0
  let running = 0
  let attention = false
  const shifted = descendants.map((r) => {
    if (!r.ellipsis) {
      total += 1
      if (r.status === "running") running += 1
      if (r.needsAttention) attention = true
    }
    return {
      ...r,
      depth: r.depth + 1,
      parentID: r.parentID ?? rootID,
    }
  })
  rootRow.childCount = total
  rootRow.runningChildren = running
  rootRow.attentionChildren = attention
  return { rootID, rows: [rootRow, ...shifted] }
}

/**
 * Applies `activeOnly` filtering and per-node collapse state while preserving parent-child
 * hierarchy (never leaving orphaned descendants).
 */
export function filterTreeRows(
  rows: readonly Row[],
  options: {
    activeOnly: boolean
    collapsed: ReadonlyMap<string, boolean>
    autoExpandedRoots: ReadonlySet<string>
    defaultCollapseRoots: boolean
  },
): Row[] {
  // Determine which rows are active (either themselves or via any descendant).
  const activeKeep = new Set<string>()
  if (options.activeOnly) {
    const stack: Row[] = []
    for (const r of rows) {
      while (stack.length > 0 && stack[stack.length - 1]!.depth >= r.depth) stack.pop()
      const isLive = !r.ellipsis && (r.status === "running" || Boolean(r.needsAttention))
      if (isLive) {
        activeKeep.add(r.id)
        for (const ancestor of stack) activeKeep.add(ancestor.id)
      }
      stack.push(r)
    }
  }

  const out: Row[] = []
  let hiddenAboveDepth: number | undefined

  for (const r of rows) {
    if (options.activeOnly && !activeKeep.has(r.id)) continue

    if (hiddenAboveDepth !== undefined) {
      if (r.depth > hiddenAboveDepth) continue
      hiddenAboveDepth = undefined
    }

    const hasKids = (r.childCount ?? 0) > 0
    let isCollapsed = false
    if (hasKids) {
      const explicit = options.collapsed.get(r.id)
      if (explicit !== undefined) {
        isCollapsed = explicit
      } else if (options.defaultCollapseRoots && r.depth === 0) {
        isCollapsed = !options.autoExpandedRoots.has(r.id)
      }
    }

    out.push(isCollapsed ? { ...r, collapsed: true } : { ...r, collapsed: false })
    if (isCollapsed) hiddenAboveDepth = r.depth
  }

  return out
}

export type SessionData = ServerRef["data"]["session"]

function makeDeps(data: SessionData): BuildDeps {
  const permSessions = new Set(data.permission?.sessions?.() ?? [])
  const formSessions = new Set(data.form?.sessions?.() ?? [])
  return {
    status: (id) => data.status(id),
    missing: (id) => data.missing(id),
    needsAttention: (id) => permSessions.has(id) || formSessions.has(id),
  }
}

/** The session's rows as the panel shows them: the store tree plus background subagents not in the store yet. */
export function visibleRows(
  data: SessionData,
  session: { readonly id: string; readonly background: readonly BackgroundSubagent[] },
): Row[] {
  const infos = data.list()
  const rootID = resolveRootID(infos, session.id)
  return mergeBackground(buildTree(infos, rootID, makeDeps(data)), session.background)
}

/** All unarchived chats and their nested subagent/fork trees. */
export function visibleForest(
  data: SessionData,
  session?: { readonly id: string; readonly background: readonly BackgroundSubagent[] },
): Row[] {
  return buildSessionForest(data.list(), makeDeps(data), session)
}

/** Adds running `background` subagents that are not in the store yet, pending rows first. */
export function mergeBackground(rows: Row[], tasks: readonly BackgroundSubagent[]): Row[] {
  const known = new Set(rows.map((row) => row.id))
  const pending: Row[] = []
  for (const task of tasks) {
    if (task.type !== "subagent" || known.has(task.id)) continue
    known.add(task.id)
    pending.push({
      id: task.id,
      depth: 0,
      agent: task.agent,
      title: task.label || task.agent || task.id,
      status: "running",
      tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      cost: 0,
      startedAt: 0,
      missing: false,
      pending: true,
      childCount: 0,
      runningChildren: 0,
      attentionChildren: false,
    })
  }
  // Keep `rows` in `buildTree`'s DFS order: a child must stay under its parent, and each level is already sorted.
  return [...pending, ...rows]
}

/** The text of the last assistant message that has one: its `text` parts joined, reasoning and tool calls skipped. */
export function lastAssistantText(messages: readonly SessionMessageInfo[]): string | undefined {
  for (let index = messages.length - 1; index >= 0; index--) {
    const message = messages[index]
    if (!message || message.type !== "assistant") continue
    const text = message.content
      .filter((part) => part.type === "text")
      .map((part) => part.text)
      .join("\n\n")
      .trim()
    if (text) return text
  }
  return undefined
}

/** Every reasoning part of the assistant messages, in the order the model produced them. */
export function reasoningBlocks(messages: readonly SessionMessageInfo[]): string[] {
  const blocks: string[] = []
  for (const message of messages) {
    if (message.type !== "assistant") continue
    for (const part of message.content) {
      if (part.type !== "reasoning") continue
      // A part's text changes in place while it streams, so it must be read on every call, never cached by identity.
      const text = part.text.trim()
      if (text) blocks.push(text)
    }
  }
  return blocks
}

/** The task the agent was given: the first user message with text. Later steering messages are not part of it. */
export function userPromptText(messages: readonly SessionMessageInfo[]): string | undefined {
  for (const message of messages) {
    if (message.type !== "user") continue
    const text = message.text.trim()
    if (text.length > 0) return text
  }
  return undefined
}

export function formatTokens(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0"
  // Round once, then branch on the rounded value: 999.6 must get the `k` unit, not print "1000" bare.
  const rounded = Math.round(n)
  if (rounded < 1000) return String(rounded)
  const scaled = rounded < 999_950 ? rounded / 1e3 : rounded / 1e6
  const unit = rounded < 999_950 ? "k" : "M"
  const text = scaled.toFixed(1)
  return `${text.endsWith(".0") ? text.slice(0, -2) : text}${unit}`
}

export function formatCost(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "$0"
  if (n < 0.01) return "<$0.01"
  return `$${n.toFixed(2)}`
}

export function formatElapsed(ms: number): string {
  if (!Number.isFinite(ms) || ms < 1000) return "0s"
  const seconds = Math.floor(ms / 1000)
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  return `${hours}h${String(minutes % 60).padStart(2, "0")}m`
}
