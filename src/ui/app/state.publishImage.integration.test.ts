// ABOUTME: Regression — publishing a draft whose body references a pasted
// ABOUTME: image must commit that image blob in the same push as the post.
import { expect, it } from "vitest";
import { DEFAULT_REPO, type Services } from "../../core/services";
import { createHarness } from "../../core/sync/testing/harness";
import { createFakeShell } from "../../shell/fake";
import { makeOnImage } from "./editorImageHandlers";
import { createAppStore } from "./state";

it("commits a pasted image with the post published from its draft", async () => {
  const harness = await createHarness();
  const { remote, store, model, sync } = harness;
  const shell = createFakeShell();
  // The editor writes pasted bytes through the shell's asset cache; the push
  // must read those same bytes.
  harness.deps.readAsset = (localPath) => shell.assetRead(localPath);
  const seeded = model.newEntry({ kind: "post", title: "Existing Post", date: "2026-01-05" });
  remote.initRepo({ [seeded.path]: seeded.raw });
  await sync.bootstrap();

  const services: Services = {
    model,
    store,
    shell,
    github: remote,
    sync,
    repo: DEFAULT_REPO,
  };
  const app = createAppStore(services, {
    confirm: () => true,
    writeClipboardText: () => Promise.resolve(),
  });
  await app.getState().init();

  const draftPath = await app.getState().newDraft({
    title: "So which model should I use for what?",
    date: "2026-12-09",
  });
  if (draftPath === null) {
    throw new Error("test setup: draft creation failed");
  }

  const ref = await makeOnImage(services, draftPath)(new Uint8Array([137, 80, 78, 71]), "png");
  if (ref === null) {
    throw new Error("test setup: image handler returned null");
  }
  app.getState().edit(draftPath, { kind: "body", body: `Intro\n\n![1.00](${ref})\n` });

  await app.getState().publishDraft(draftPath, { date: "2026-12-09", slug: "model-capabilities" });

  // Publishing kicks off a fire-and-forget sync; this call queues behind it.
  await sync.sync().catch(() => undefined);

  const postPath = "content/blog/2026/2026-12-09-model-capabilities.md";
  expect(remote.readFile(postPath)).toContain(ref);
  expect(remote.readFile(`content${ref}`)).not.toBeNull();
});
