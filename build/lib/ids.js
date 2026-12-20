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
var ids_exports = {};
__export(ids_exports, {
  IdAllocator: () => IdAllocator,
  MissingTracker: () => MissingTracker,
  firstName: () => firstName,
  isLegacyChildKey: () => isLegacyChildKey,
  isLegacyDeviceKey: () => isLegacyDeviceKey,
  sanitizeName: () => sanitizeName
});
module.exports = __toCommonJS(ids_exports);
function sanitizeName(name, forbidden) {
  const transliterated = name.trim().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/Ä/g, "Ae").replace(/Ö/g, "Oe").replace(/Ü/g, "Ue").replace(/ß/g, "ss").normalize("NFD").replace(/[̀-ͯ]/g, "");
  const cleaned = transliterated.replace(forbidden, "_").replace(/[.\s]/g, "_").replace(/[^A-Za-z0-9\-_]/g, "_");
  return cleaned || "_";
}
function firstName(displayName) {
  return displayName.trim().split(/\s+/)[0] || displayName;
}
class IdAllocator {
  byGoogleId = /* @__PURE__ */ new Map();
  /** Taken id parts, lower case: ids that differ only by case would collide in some databases. */
  used = /* @__PURE__ */ new Set();
  /**
   * Create the allocator.
   *
   * @param existing - Google id to object id part of the objects that already exist (read from native)
   * @param reserved - further object id parts that are taken
   */
  constructor(existing = [], reserved = []) {
    for (const [googleId, key] of existing) {
      this.byGoogleId.set(googleId, key);
      this.used.add(key.toLowerCase());
    }
    for (const key of reserved) {
      this.used.add(key.toLowerCase());
    }
  }
  /**
   * The id part of a Google id: the existing one, or a new one from the name (with _2, _3 ... on collisions).
   *
   * @param googleId - Google id (child, device or package)
   * @param name - display name for a new id
   * @param forbidden - the adapter's FORBIDDEN_CHARS
   */
  allocate(googleId, name, forbidden) {
    const known = this.byGoogleId.get(googleId);
    if (known !== void 0) {
      return known;
    }
    const base = sanitizeName(name, forbidden);
    let candidate = base;
    for (let n = 2; this.used.has(candidate.toLowerCase()); n++) {
      candidate = `${base}_${n}`;
    }
    this.byGoogleId.set(googleId, candidate);
    this.used.add(candidate.toLowerCase());
    return candidate;
  }
  /**
   * The id part of a Google id, if one was handed out.
   *
   * @param googleId - Google id
   */
  get(googleId) {
    return this.byGoogleId.get(googleId);
  }
  /** All Google id / id part pairs. */
  entries() {
    return [...this.byGoogleId];
  }
  /**
   * Forget a Google id (its object was deleted).
   *
   * @param googleId - Google id
   */
  remove(googleId) {
    const key = this.byGoogleId.get(googleId);
    if (key !== void 0) {
      this.byGoogleId.delete(googleId);
      this.used.delete(key.toLowerCase());
    }
  }
  /**
   * The Google id of an id part.
   *
   * @param key - object id part
   */
  googleIdOf(key) {
    for (const [googleId, k] of this.byGoogleId) {
      if (k === key) {
        return googleId;
      }
    }
    return void 0;
  }
}
function isLegacyChildKey(key) {
  return /^\d{10,}$/.test(key);
}
function isLegacyDeviceKey(key) {
  return key.startsWith("aannn") && key.length > 30;
}
class MissingTracker {
  misses = /* @__PURE__ */ new Map();
  /**
   * Record one answer and return the keys to delete now.
   *
   * @param known - keys that have objects
   * @param seen - keys in Google's answer
   * @param answerOk - the request succeeded and the answer is not empty
   * @param polls - consecutive answers a key must be missing in
   */
  observe(known, seen, answerOk, polls = 2) {
    if (!answerOk) {
      return [];
    }
    const present = new Set(seen);
    const result = [];
    const knownSet = new Set(known);
    for (const key of knownSet) {
      if (present.has(key)) {
        this.misses.delete(key);
        continue;
      }
      const count = (this.misses.get(key) ?? 0) + 1;
      if (count >= polls) {
        this.misses.delete(key);
        result.push(key);
      } else {
        this.misses.set(key, count);
      }
    }
    for (const key of [...this.misses.keys()]) {
      if (!knownSet.has(key)) {
        this.misses.delete(key);
      }
    }
    return result;
  }
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  IdAllocator,
  MissingTracker,
  firstName,
  isLegacyChildKey,
  isLegacyDeviceKey,
  sanitizeName
});
//# sourceMappingURL=ids.js.map
