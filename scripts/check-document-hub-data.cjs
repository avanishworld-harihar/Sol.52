const assert = require("node:assert/strict");
const Module = require("node:module");
require("tsx/cjs");

const files = Array.from({ length: 123 }, (_, index) => ({
  id: String(index).padStart(4, "0"), filename: "report-" + index + ".pdf",
  customer_id: "lead", project_id: index % 3 ? "a" : "b", organization_id: "org",
  category: "agreement", notes: index % 2 ? "[hub_category:warranty]" : "[hub_category:handover]",
  storage_path: "test/" + index, created_at: "2026-12-10T00:00:00Z", archived_at: null,
}));
let signed = 0;
const projects = ["a", "b"].map(id => ({ id, lead_id: "lead", organization_id: "org", archived_at: null }));
projects.push({ id: "named", design_customer_id: "lead", organization_id: "org", archived_at: null, design_workspace_name: "Farmhouse" });
function query(rows) {
  return {
    select() { return this; }, order() { return this; }, limit() { return this; },
    or(predicate) {
      const rules = predicate.split(",").map(part => part.split(".eq."));
      rows = rows.filter(row => rules.some(([key, value]) => row[key] === JSON.parse(value)));
      return this;
    },
    eq(key, value) { rows = rows.filter(row => row[key] === value); return this; },
    is(key, value) { return this.eq(key,value); },
    maybeSingle() { return Promise.resolve({data:rows[0]}); },
    then(resolve) { resolve({data:rows}); },
  };
}
const mocks = {
  "@/lib/supabase-admin": {createSupabaseAdmin: () => ({from: name => query(name === "projects" ? projects : name === "project_assets" ? files : [])})},
  "@/lib/project-store": {resolveDefaultOrgId: async () => "org"},
  "@/lib/proposal-asset-store": {listProposalAssetsByCustomer: async () => []},
  "@/lib/project-document-upload": {createProjectDocumentSignedUrl: async path => { signed++; return {ok:true,url:path}; }},
  "@/lib/proposal-asset-upload": {},
};
const original = Module._load;
Module._load = function(request, ...args) { return mocks[request] ?? original.call(this, request, ...args); };
const {listUnifiedCustomerDocuments, listUnifiedProjectDocuments} = require("../lib/unified-documents-store.ts");
Module._load = original;

(async () => {
  const ids = [];
  let cursor;
  do {
    const page = await listUnifiedCustomerDocuments("lead", {limit:17, workflowOrder:true, cursor});
    assert.equal(page.counts.all,123);
    assert.ok(page.facets.projects.some(project => project.id === "named" && project.label === "Farmhouse"));
    ids.push(...page.items.map(row => row.id));
    cursor = page.next_cursor;
  } while (cursor);
  assert.equal(ids.length,123);
  assert.equal(new Set(ids).size,123);
  assert.equal(signed,123);
  assert.ok(ids.slice(0,61).every(id => Number(id) % 2 === 1));
  const filtered = await listUnifiedCustomerDocuments("lead",{q:"report-12",hubCategory:"warranty"});
  assert.deepEqual(filtered.items.map(row => row.id),["0121"]);
  const before = signed;
  const scoped = await listUnifiedProjectDocuments("a", {}, false);
  assert.equal(scoped.items.length,82);
  assert.ok(scoped.items.every(row => row.project_id === "a"));
  assert.equal(signed,before);
  console.log("PASS 123 files: stable serial order across pages, search and category together, site isolation, page-only signing and metadata-only summary.");
})().catch(error => { console.error(error); process.exitCode = 1; });
