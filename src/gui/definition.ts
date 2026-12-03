import { Schema } from "effect"
import { Plugin, Store } from "@opencode/plugin/gui"
import { en, ru } from "./i18n.js"

export const definition = Plugin.define({
  i18n: { en, ru },
  stores: {
    prefs: Store.global(
      Schema.Struct({
        scope: Schema.Literals(["all", "chat"]),
        activeOnly: Schema.Boolean,
      }),
      { scope: "all", activeOnly: false },
    ),
  },
})
