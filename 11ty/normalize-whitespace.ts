/*!
 * Whitespace normalization for <pre><code> blocks, ported from Prism's
 * Normalize Whitespace plugin (https://prismjs.com/plugins/normalize-whitespace/)
 * for use in the Cheerio-based build before highlight.js runs.
 *
 * Portions derived from Prism (https://github.com/PrismJS/prism),
 * used under the following license:
 *
 * MIT LICENSE
 *
 * Copyright (c) 2012 Lea Verou
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in
 * all copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
 * THE SOFTWARE.
 */

import type { CheerioAnyNode, Element } from "./cheerio";

export interface NormalizeWhitespaceSettings {
  /** Removes trailing whitespace on all lines. */
  "remove-trailing"?: boolean;
  /** Removes the common indent if the whole block is indented. */
  "remove-indent"?: boolean;
  /** Removes all whitespace from the top of the block. */
  "left-trim"?: boolean;
  /** Removes all whitespace from the bottom of the block. */
  "right-trim"?: boolean;
  /** Breaks lines longer than this many characters (tabs count as 4). */
  "break-lines"?: number;
  /** Adds this many tabs to the start of every line. */
  indent?: number;
  /** Removes a single leading line feed (less aggressive than left-trim). */
  "remove-initial-line-feed"?: boolean;
  /** Converts each tab to this many spaces. */
  "tabs-to-spaces"?: number;
  /** Converts each run of this many spaces to a tab. */
  "spaces-to-tabs"?: number;
}

type SettingName = keyof NormalizeWhitespaceSettings;

/** Same defaults as Prism */
export const defaultSettings: NormalizeWhitespaceSettings = {
  "remove-trailing": true,
  "remove-indent": true,
  "left-trim": true,
  "right-trim": true,
  "tabs-to-spaces": 2,
};

/** Settings readable from data-* attributes on <pre>, with their expected JSON type */
const settingsConfig: Record<SettingName, "boolean" | "number"> = {
  "remove-trailing": "boolean",
  "remove-indent": "boolean",
  "left-trim": "boolean",
  "right-trim": "boolean",
  "break-lines": "number",
  indent: "number",
  "remove-initial-line-feed": "boolean",
  "tabs-to-spaces": "number",
  "spaces-to-tabs": "number",
};

/** Line length where a tab counts as 4 characters */
function tabLen(str: string) {
  let res = 0;
  for (let i = 0; i < str.length; ++i) if (str.charCodeAt(i) === 9) res += 3;
  return str.length + res;
}

/** Normalization operations, identical to Prism's */
const operations: Record<SettingName, (input: string, value: any) => string> = {
  "left-trim": (input) => input.replace(/^\s+/, ""),
  "right-trim": (input) => input.replace(/\s+$/, ""),
  "tabs-to-spaces": (input, spaces) => {
    spaces = spaces | 0 || 4;
    return input.replace(/\t/g, " ".repeat(spaces));
  },
  "spaces-to-tabs": (input, spaces) => {
    spaces = spaces | 0 || 4;
    return input.replace(RegExp(" {" + spaces + "}", "g"), "\t");
  },
  "remove-trailing": (input) => input.replace(/\s*?$/gm, ""),
  "remove-initial-line-feed": (input) => input.replace(/^(?:\r?\n|\r)/, ""),
  "remove-indent": (input) => {
    const indents = input.match(/^[^\S\n\r]*(?=\S)/gm);
    if (!indents || !indents[0].length) return input;
    indents.sort((a, b) => a.length - b.length);
    if (!indents[0].length) return input;
    return input.replace(RegExp("^" + indents[0], "gm"), "");
  },
  indent: (input, tabs) => input.replace(/^[^\S\n\r]*(?=\S)/gm, "\t".repeat(tabs) + "$&"),
  "break-lines": (input, characters) => {
    characters = characters === true ? 80 : characters | 0 || 80;
    const lines = input.split("\n");
    for (let i = 0; i < lines.length; ++i) {
      if (tabLen(lines[i]) <= characters) continue;
      const line = lines[i].split(/(\s+)/g);
      let len = 0;
      for (let j = 0; j < line.length; ++j) {
        const tl = tabLen(line[j]);
        len += tl;
        if (len > characters) {
          line[j] = "\n" + line[j];
          len = tl;
        }
      }
      lines[i] = line.join("");
    }
    return lines.join("\n");
  },
};

/**
 * Normalizes whitespace in a string.
 * Operations run in key order of the merged settings (defaults first), as in Prism.
 * Unlike Prism, per-call settings never modify the defaults.
 */
export function normalizeWhitespace(
  input: string,
  settings?: NormalizeWhitespaceSettings,
  defaults: NormalizeWhitespaceSettings = defaultSettings
) {
  const merged = { ...defaults, ...settings };
  for (const [name, value] of Object.entries(merged)) {
    const operation = operations[name as SettingName];
    if (value && operation) input = operation(input, value);
  }
  return input;
}

/** Same semantics as Prism.util.isActive: closest class wins, otherwise the default */
function isActive($el: CheerioAnyNode, className: string, defaultActivation: boolean) {
  for (const node of [$el.get(0), ...$el.parents().get()]) {
    if (!node || !("attribs" in node)) continue;
    const classes = (node.attribs.class || "").split(/\s+/);
    if (classes.includes(className)) return true;
    if (classes.includes(`no-${className}`)) return false;
  }
  return defaultActivation;
}

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Normalizes whitespace of a <pre><code> element in place, like Prism's plugin:
 * - skips blocks with a no-whitespace-normalization class on the code or any ancestor
 * - reads overrides from data-[setting] attributes on the <pre>
 * - moves text surrounding <code> inside <pre> into the code before normalizing
 *
 * Operates on the element's inner HTML (as Prism does with its Keep Markup plugin),
 * so it must run before entities are unescaped and highlight.js is applied.
 */
export function normalizeCodeElement($el: CheerioAnyNode) {
  if (!isActive($el, "whitespace-normalization", true)) return;

  const $pre = $el.parent();
  if (!$pre.is("pre") || !$el.text()) return;

  const settings: Record<string, unknown> = {};
  for (const [key, type] of Object.entries(settingsConfig)) {
    const attr = $pre.attr(`data-${key}`);
    if (attr === undefined) continue;
    try {
      const value = JSON.parse(attr || "true");
      if (typeof value === type) settings[key] = value;
    } catch {
      // ignore invalid values, as Prism does
    }
  }

  const codeNode = $el.get(0) as Element;
  let before = "";
  let after = "";
  let codeFound = false;
  for (const node of $pre.contents().get()) {
    if (node === codeNode) codeFound = true;
    else if (node.type === "text") {
      if (codeFound) after += node.data;
      else before += node.data;
      $pre
        .contents()
        .filter((_, n) => n === node)
        .remove();
    }
  }

  $el.html(
    normalizeWhitespace(
      escapeHtml(before) + $el.html() + escapeHtml(after),
      settings as NormalizeWhitespaceSettings
    )
  );
}
