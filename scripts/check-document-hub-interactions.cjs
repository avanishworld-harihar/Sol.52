// Isolated browser regression for the two document hubs. All API traffic uses local fixtures.
const assert = require("node:assert/strict");
const { build } = require("esbuild");
const { chromium } = require("playwright");
const postcss = require("postcss");
const tailwindcss = require("tailwindcss");

async function run() {
  const entry = `
    import { useState } from "react";
    import { ProjectHubTabBar } from "./components/projects/hub/project-hub-tab-bar";
    import { createRoot } from "react-dom/client";
    import { ToastProvider } from "./components/ui/toast-center";
    import { CustomerDocumentsHub } from "./components/customers/customer-documents-hub";
    import { ProjectHubDocumentsTab } from "./components/projects/hub/project-hub-documents-tab";
    function ProjectNavigation() {
      const [active,setActive] = useState("overview");
      return <ProjectHubTabBar active={active} onChange={setActive} />;
    }
    createRoot(document.querySelector("#root")).render(<ToastProvider>{location.pathname === "/navigation"
      ? <ProjectNavigation /> : location.pathname === "/customer"
      ? <CustomerDocumentsHub customerId="test-lead" />
      : <ProjectHubDocumentsTab project={{id:"site-b", lead_id:"test-lead"}} enabled />}</ToastProvider>);
  `;
  const bundle = await build({ stdin: {contents: entry, resolveDir: process.cwd(), loader:"tsx"},
    bundle:true, write:false, jsx:"automatic", define:{"process.env.NODE_ENV": '"production"'} });
  const css = await postcss([tailwindcss({
    content: [
      "./components/projects/hub/project-hub-tab-bar.tsx",
      "./components/projects/hub/project-hub-documents-tab.tsx",
      "./components/customers/customer-documents-hub.tsx",
      "./components/documents/*.tsx",
      "./components/ui/button.tsx",
    ],
  })]).process("@tailwind base; @tailwind utilities;", {from:undefined});
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const context = await browser.newContext();
    const docs = [];
    const writes = [];
    await context.route("**/*", async route => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.pathname === "/bundle.js") return route.fulfill({contentType:"application/javascript",body:bundle.outputFiles[0].text});
      if (url.pathname === "/app.css") return route.fulfill({contentType:"text/css",body:css.css});
      if (!url.pathname.startsWith("/api/")) return route.fulfill({contentType:"text/html",body:'<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"><div id="root"></div><script src="/bundle.js"></script>'});
      if (url.pathname === "/api/auth/session") return route.fulfill({ json: { ok: true, data: { signedIn: true } } });
      if (req.method() === "PATCH") {
        const doc = docs.find(row => url.pathname.endsWith("/" + row.id));
        doc.verified_at = req.postDataJSON().verified ? "2026-12-10T10:00:00Z" : null;
        return route.fulfill({json:{ok:true,data:doc}});
      }
      if (req.method() === "POST") {
        const body = req.postDataBuffer().toString();
        const filename = /filename="([^"]+)"/.exec(body)[1];
        writes.push(url.pathname);
        docs.push({id:String(docs.length+1), filename, source:"project_assets", owner:"project",
          mime_type:"application/pdf", doc_category:"warranty", category:"agreement", notes:"[hub_category:warranty]",
          created_at:"2026-12-10", uploaded_at:"2026-12-10", size_bytes:10, project_label:"Site B"});
        return route.fulfill({json:{ok:true,data:docs.at(-1)}});
      }
      if (url.pathname.includes("/customers/")) {
        const items = docs.filter(x => x.filename.includes(url.searchParams.get("q") || ""));
        return route.fulfill({json:{ok:true,data:{items,counts:{all:items.length,warranty:items.length},next_cursor:null,
          facets:{projects:[{id:"site-a",label:"Site A"},{id:"site-b",label:"Site B"}]}}}});
      }
      return route.fulfill({json:{ok:true,data:docs}});
    });
    const customer = await context.newPage();
    const project = await context.newPage();
    await customer.goto("http://documents.test/customer");
    await project.setViewportSize({width:390,height:844});
    await project.goto("http://documents.test/project");
    await customer.getByLabel("Document category").selectOption("warranty");
    const upload = customer.locator('input[type="file"]');
    assert.equal(await upload.isDisabled(),true);
    await customer.getByLabel("Upload to project").selectOption("site-b");
    const file = name => ({ name, mimeType:"application/pdf", buffer:Buffer.from("test file") });
    await upload.setInputFiles([file("one.pdf"), file("two.pdf")]);
    await project.getByText("two.pdf",{exact:true}).waitFor();
    assert.deepEqual(writes, ["/api/projects/site-b/documents","/api/projects/site-b/documents"]);
    await project.getByLabel("Document category").selectOption("warranty");
    await project.locator('input[type="file"]').setInputFiles(file("three.pdf"));
    await customer.getByText("three.pdf",{exact:true}).waitFor();
    const projectCard = project.locator("article").filter({hasText:"three.pdf"});
    await projectCard.getByRole("button",{name:"Mark verified"}).click();
    await customer.locator("article").filter({hasText:"three.pdf"}).getByText("Verified", {exact:false}).waitFor();
    await projectCard.getByRole("button",{name:"Clear verification"}).click();
    await customer.locator("article").filter({hasText:"three.pdf"}).getByText("Verified", {exact:false}).waitFor({state:"hidden"});
    await customer.getByRole("searchbox").fill("one");
    await customer.getByRole("button",{name:"Search",exact:true}).click();
    await customer.getByText("1 file matching your search").waitFor();
    assert.equal(await customer.getByText("two.pdf",{exact:true}).count(),0);
    const nav = await context.newPage();
    await nav.goto("http://documents.test/navigation");
    await nav.getByRole("navigation",{name:"Project sections"}).waitFor();
    for (const width of [390, 820, 1440]) {
      for (const page of [customer, project, nav]) {
        await page.setViewportSize({width,height:900});
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Horizontal overflow at " + width + " on " + page.url());
      }
      if (width < 1280) {
        const picker = nav.getByLabel("Project section", {exact:true});
        await picker.waitFor({state:"visible"});
        await picker.selectOption("documents");
        assert.equal(await picker.inputValue(),"documents");
      } else {
        const overview = nav.getByRole("tab",{name:"Overview"});
        await overview.click();
        await overview.press("ArrowRight");
        assert.equal(await nav.getByRole("tab",{name:"Work"}).getAttribute("aria-selected"),"true");
        assert.equal(await nav.getByRole("tab",{name:"Work"}).evaluate(tab => tab === document.activeElement),true);
      }
    }
    console.log("PASS Customer/Project files and Project navigation at 390, 820 and 1440 px. Desktop keyboard and compact section picker passed.");
    console.log("PASS desktop/mobile document hubs: destination selection, multi-file upload, two-way tab sync, filtered search.");
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode=1; });
