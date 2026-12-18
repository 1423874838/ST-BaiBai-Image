import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { __bbiPanelWardrobe as apply, wardrobeContract } from "./comic-wardrobe.mjs";

const scene = "她摘下围巾。她穿上外套。";
const row = (panel, quote, name = "A") => ({
  panel, name, tag: "unchanged", wardrobeAfter: { quote, wear: { w1: {off:true} } }
});
function run(rows, source = scene) {
  const page = {tag:"first panel, second panel, third panel", visualState:{changes:{A:{hair:"short"}}}};
  apply(rows, page, source, x => x, x => x);
  return page.visualState.changes;
}

test("invalid citations do not block a page or overwrite other changes", () => {
  for (const bad of [null, "", 42, "她取下围巾", "字".repeat(451)]) {
    const rows = [row("first panel", bad), row("first panel", "她穿上外套", "B")];
    const changes = run(rows);
    assert.deepEqual(changes.A, {hair:"short"});
    assert.equal(changes.B.wear.w1.off, true);
    assert.equal(rows[0].tag, "unchanged");
    assert.ok(!("wardrobeAfter" in rows[0]));
  }
});

test("invalid next event preserves the previous transition and later valid events", () => {
  const rows = [row("first panel","她摘下围巾"),row("second panel","改写"),row("third panel","她穿上外套")];
  const changes = run(rows);
  assert.equal(rows[1].wear.w1.off, true);
  assert.equal(changes.A.wear.w1.off, true);
});

test("strip only outer quotes, retain exact evidence and reject reversed order", () => {
  const first = row("first panel","“她穿上外套”","B");
  first.wardrobeAfter.wardrobeEdits = {w2:{kind:"add"}};
  const changes = run([first,row("second panel","她摘下围巾")]);
  assert.equal(changes.B.wardrobeEdits.w2.quote,"她穿上外套");
  assert.deepEqual(changes.A,{hair:"short"});
});

test("a quote from a different page cannot change the current page", () => {
  const pages = ["她在等车。", scene].map(source => run([row("first panel","她摘下围巾")], source));
  assert.equal(pages[0].A.wear, undefined);
  assert.equal(pages[1].A.wear.w1.off, true);
});

test("installed bundle contains the same wardrobe handler and contract", () => {
  const bundle = readFileSync(new URL("../dist/index.js",import.meta.url),"utf8");
  assert.ok(bundle.includes(apply.toString()));
  assert.ok(bundle.includes(JSON.stringify(wardrobeContract)));
});
