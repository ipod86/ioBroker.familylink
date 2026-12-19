"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var websites_exports = {};
__export(websites_exports, {
  approvalOverlaps: () => approvalOverlaps,
  domainPatterns: () => domainPatterns,
  normalizeSite: () => normalizeSite,
  parseSiteList: () => parseSiteList
});
module.exports = __toCommonJS(websites_exports);
const LABEL = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
const HOST = new RegExp(`^(?=.{1,253}$)${LABEL}(?:\\.${LABEL})+$`);
const WILDCARD = new RegExp(`^\\*\\.(?:${LABEL}\\.)*${LABEL}(?:\\.\\*|\\.[a-z]{2,63})$`);
const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const SUFFIX = /^(?:ac|co|com|edu|gov|net|or|org)\.[a-z]{2}$/;
function normalizeSite(value) {
  let text = String(value ?? "").trim();
  if (!text || /\s/.test(text)) {
    throw new Error(`Not a website: "${value}"`);
  }
  if (text.includes("://")) {
    let url;
    try {
      url = new URL(text);
    } catch {
      throw new Error(`Not a valid web address: "${value}"`);
    }
    const host = url.hostname.toLowerCase();
    if (url.protocol !== "http:" && url.protocol !== "https:" || !HOST.test(host)) {
      throw new Error(`Not a valid web address: "${value}"`);
    }
    if (!url.pathname.replace(/\//g, "") && !url.search) {
      return host;
    }
    return text;
  }
  text = text.toLowerCase().replace(/\/+$/, "");
  if (text.includes("*")) {
    if (!WILDCARD.test(text)) {
      throw new Error(`Wildcards are only allowed as a leading "*." or a trailing ".*": "${value}"`);
    }
    return text;
  }
  if (!HOST.test(text)) {
    throw new Error(`Not a valid website: "${value}"`);
  }
  return text;
}
function domainPatterns(domain) {
  const host = normalizeSite(domain);
  if (host.includes("*") || host.includes("/")) {
    return [host];
  }
  return [`*.${host}`, host];
}
function within(host, domain) {
  return host === domain || host.endsWith(`.${domain}`);
}
function approvalOverlaps(approved, domain) {
  let pattern = approved.toLowerCase();
  if (pattern.includes("://")) {
    try {
      pattern = new URL(pattern).hostname;
    } catch {
      return false;
    }
  } else {
    pattern = pattern.split("/", 1)[0].replace(/:[^:]*$/, "");
  }
  pattern = pattern.replace(/\.+$/, "");
  if (!pattern) {
    return false;
  }
  if (!pattern.startsWith("*.")) {
    return within(pattern, domain);
  }
  let core = pattern.slice(2);
  if (!core.endsWith(".*")) {
    return within(core, domain) || within(domain, core);
  }
  core = core.slice(0, -2);
  const labels = domain.split(".");
  for (let cut = 1; cut < labels.length; cut++) {
    const head = labels.slice(0, cut).join(".");
    if (within(head, core) || within(core, head)) {
      return true;
    }
  }
  return false;
}
function isListDomain(token) {
  if (token.includes("*") || token.includes("/") || IPV4.test(token) || SUFFIX.test(token)) {
    return false;
  }
  try {
    return normalizeSite(token) === token;
  } catch {
    return false;
  }
}
function parseSiteList(text, ignored) {
  const domains = [];
  const seen = /* @__PURE__ */ new Set();
  for (const line of text.split(/\r?\n/)) {
    const body = line.split("#", 1)[0].trim();
    if (!body) {
      continue;
    }
    const parts = body.split(/\s+/);
    const token = parts[parts.length - 1].toLowerCase();
    if (seen.has(token)) {
      continue;
    }
    seen.add(token);
    if (isListDomain(token)) {
      domains.push(token);
    } else {
      ignored?.push(token);
    }
  }
  return domains;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  approvalOverlaps,
  domainPatterns,
  normalizeSite,
  parseSiteList
});
//# sourceMappingURL=websites.js.map
