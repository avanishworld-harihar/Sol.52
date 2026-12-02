"use client";

import { EpLuxuryPage } from "@/components/proposals/executive-premium-editorial/primitives/ep-luxury-page";
import { useEpGoldenLang } from "@/components/proposals/executive-premium-editorial/ep-golden-lang-context";
import type { EditorialBomRow } from "@/lib/executive-premium-editorial/types";

const ROWS_PER_SHEET = 5;

export function EpBomPage({ bomRows }: { bomRows: EditorialBomRow[] }) {
  const { copy, lang } = useEpGoldenLang();
  const t = (en: string, hi: string) => lang === "hi" ? hi : en;
  const groups = [
    { id: "equipment", title: copy.bom.title, lead: t(
      "Solar modules, inverter, mounting and wiring specified for your system.",
      "आपके सिस्टम के सोलर मॉड्यूल, इन्वर्टर, माउंटिंग और वायरिंग का विवरण।"
    ) },
    { id: "balance", title: t("Safety & grid equipment", "सुरक्षा और ग्रिड उपकरण"), lead: t(
      "Protection, earthing, lightning protection and the grid connection scope.",
      "सुरक्षा पैनल, अर्थिंग, लाइटनिंग सुरक्षा और ग्रिड कनेक्शन का दायरा।"
    ) },
    { id: "additional", title: t("Additional quoted equipment", "कोटेशन के अतिरिक्त उपकरण"), lead: t(
      "Additional items included in the Proposal Builder quotation.",
      "Proposal Builder के कोटेशन में शामिल अतिरिक्त सामग्री।"
    ) },
  ];

  return (
    <>
      {groups.flatMap(({ id, title, lead }) => {
        const rows = bomRows.filter((row) => (row.group ?? "equipment") === id);
        return Array.from({ length: Math.ceil(rows.length / ROWS_PER_SHEET) }, (_, pageIndex) => (
          <EpLuxuryPage key={`${id}-${pageIndex}`} className="ep-gl-bom-page">
            <div className="ep-gl-section-tag">{copy.bom.tag}</div>
            <h1 className="ep-gl-h1">{title}{pageIndex > 0 && t(" · continued", " · अगला भाग")}</h1>
            <p className="ep-gl-lead ep-gl-bom-lead">{lead}</p>
            <div className="ep-gl-manifest-list">
              {rows.slice(pageIndex * ROWS_PER_SHEET, (pageIndex + 1) * ROWS_PER_SHEET).map((row, index) => (
                <article key={index} className="ep-gl-manifest-row">
                  <div className="ep-gl-manifest-left">
                    <h2 className="ep-gl-manifest-comp">{row.name}</h2>
                    <p className="ep-gl-manifest-brand">{row.brand}</p>
                    <div className="ep-gl-manifest-labels">
                      <span>{row.quantity || t("Qty. to confirm", "मात्रा की पुष्टि बाकी")}</span>
                      <span>{t("Warranty", "वारंटी")} · {row.warranty}</span>
                    </div>
                  </div>
                  <div className="ep-gl-manifest-right">
                    <p className="ep-gl-manifest-spec">{row.spec}</p>
                    {row.technical_points.length > 0 && (
                      <ul className="ep-gl-manifest-tech">
                        {row.technical_points.map((point) => <li key={point}>{point}</li>)}
                      </ul>
                    )}
                    {row.description && <p className="ep-gl-manifest-desc">{row.description}</p>}
                  </div>
                </article>
              ))}
            </div>
          </EpLuxuryPage>
        ));
      })}
    </>
  );
}
