import { siteFeatureLights } from "@/lib/design-studio-site-feature";
import { buildBuildablePolygons, footprintInsideBuildable } from "@/components/site-layout/core/panel-placement";
import { calculateRoofMetrics } from "@/components/site-layout/core/geometry";
import { calculateStudioEquipment } from "@/lib/design-studio-equipment";
import { getEquipmentLibrary } from "@/lib/equipment-library-store";
import { NextRequest, NextResponse } from "next/server";
import { authorizeProjectRequest } from "@/lib/auth/data-access";
import { z } from "zod";
import { assertProjectDesignStudioAccess } from "@/lib/billing/design-studio-entitlements";
import { isBillingEntitlementError } from "@/lib/billing/errors";
import { createSupabaseAdmin } from "@/lib/supabase-admin";
import { supabase } from "@/lib/supabase";
import {
  savePanelLayoutSchema,
  type ProjectPanelLayout,
} from "@/lib/panel-layout";

export const dynamic = "force-dynamic";

type RouteCtx = { params: Promise<{ id: string }> };

function db() {
  return createSupabaseAdmin() ?? supabase;
}

function migrationMissing(message: string): boolean {
  return /project_panel_layouts|save_project_panel_layout|schema cache|does not exist/i.test(
    message
  );
}

export async function GET(req: NextRequest, ctx: RouteCtx) {
  try {
    const { id } = await ctx.params;
    const denied = await authorizeProjectRequest(req, id); if (denied) return denied;
    if (!id) {
      return NextResponse.json({ ok: false, error: "missing_id" }, { status: 400 });
    }

    const client = db();
    if (!client) {
      return NextResponse.json(
        { ok: false, error: "db_unavailable" },
        { status: 503 }
      );
    }

    const { data, error } = await client
      .from("project_panel_layouts")
      .select("*")
      .eq("project_id", id)
      .eq("is_current", true)
      .maybeSingle();

    if (error) {
      const message = migrationMissing(error.message)
        ? "Run migration 070_design_studio_panel_layouts.sql in Supabase."
        : error.message;
      return NextResponse.json({ ok: false, error: message }, { status: 400 });
    }

    return NextResponse.json(
      { ok: true, data: (data as ProjectPanelLayout | null) ?? null },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "panel_layout_get_failed";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, ctx: RouteCtx) {
  try {
    const { id } = await ctx.params;
    const denied = await authorizeProjectRequest(req, id); if (denied) return denied;
    if (!id) {
      return NextResponse.json({ ok: false, error: "missing_id" }, { status: 400 });
    }

    await assertProjectDesignStudioAccess(id, req);
    const parsed = savePanelLayoutSchema.parse(await req.json());
    const client = db();
    if (!client) {
      return NextResponse.json(
        { ok: false, error: "db_unavailable" },
        { status: 503 }
      );
    }

    const linkedLoads = new Set<string>();
    for (const load of parsed.site_loads ?? []) {
      if (!load.sourceFeatureId) continue;
      const feature = parsed.map_labels?.find((item) => item.id === load.sourceFeatureId);
      if (!feature || linkedLoads.has(feature.id) || siteFeatureLights(feature).length !== load.quantity) {
        return NextResponse.json({ ok: false, error: "Each mapped lighting route must have one matching load quantity." }, { status: 422 });
      }
      linkedLoads.add(feature.id);
    }
    if (parsed.site) {
      const metrics = calculateRoofMetrics(parsed.site.roof_geojson);
      parsed.site.roof_area_sqft = metrics.areaSqft;
      const buildable = buildBuildablePolygons(parsed.site.roof_geojson, parsed.site.obstructions_geojson,
        parsed.setback_ft + parsed.walkway_ft * 0.25, parsed.obstruction_clearance_ft);
      const ids = new Set<string>();
      for (const panel of parsed.panels_geojson) {
        const area = buildable[panel.section_index];
        if (ids.has(panel.id) || !area || !footprintInsideBuildable(panel.footprint_geojson, area)) {
          return NextResponse.json({ ok: false, error: "Each panel must be unique and fit inside its solar area and clearances." }, { status: 422 });
        }
        ids.add(panel.id);
      }
    }

    const singleArray = parsed.orientation !== "east_west" && new Set(parsed.panels_geojson.map((panel) => panel.section_index)).size <= 1;
    const engineering = singleArray && parsed.inverter_catalog_id
      ? calculateStudioEquipment(await getEquipmentLibrary(), parsed.panel_spec, parsed.panel_count,
          parsed.inverter_catalog_id, parsed.site_engineering)
      : null;
    const { data, error } = await client.rpc("save_studio_engineering_revision", {
      p_project_id: id,
      p_layout: parsed,
      p_engineering: engineering,
    });
    if (error?.message.includes("design_revision_conflict")) {
      return NextResponse.json({
        ok: false,
        error: "A newer design was saved. Reopen it before saving again.",
      }, { status: 409 });
    }

    if (error) {
      const message = migrationMissing(error.message)
        ? "Apply the Design Studio migrations through 103 in Supabase."
        : error.message;
      return NextResponse.json({ ok: false, error: message }, { status: 400 });
    }

    return NextResponse.json(
      { ok: true, data: data.layout as ProjectPanelLayout, site: data.site },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    if (isBillingEntitlementError(error)) {
      return NextResponse.json(
        { ok: false, error: error.message, code: error.code, details: error.details },
        { status: 402 }
      );
    }
    const message =
      error instanceof z.ZodError
        ? error.issues
            .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
            .join(", ")
        : error instanceof Error
          ? error.message
          : "panel_layout_save_failed";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
