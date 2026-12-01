"use client";

import { EpLuxuryPage } from "@/components/proposals/executive-premium-editorial/primitives/ep-luxury-page";
import { useEpGoldenLang } from "@/components/proposals/executive-premium-editorial/ep-golden-lang-context";

type Props = {
  arrayKwp: number;
  coveragePct: number | null;
  inverterKw: number;
  annualGenKwh: number;
};

export function EpRequirementPage({ arrayKwp, coveragePct, inverterKw, annualGenKwh }: Props) {
  const { copy, lang } = useEpGoldenLang();

  return (
    <EpLuxuryPage className="ep-gl-requirement-page">
      <header className="ep-gl-page-intro">
        <div className="ep-gl-section-tag">{copy.requirement.tag}</div>
        <h1 className="ep-gl-h1">{copy.requirement.title}</h1>
        <p className="ep-gl-lead ep-gl-lead--tight">{copy.requirement.lead}</p>
      </header>

      <div className="ep-gl-requirement-hero">
        <div className="ep-gl-audit-metrics-row">
          <div className="ep-gl-audit-metric-box">
            <p className="ep-gl-huge-number green">{coveragePct == null ? "—" : `${coveragePct}%`}</p>
            <p className="ep-gl-huge-label">{copy.requirement.heroLabel}</p>
          </div>
          <div className="ep-gl-audit-metric-box">
            <p className="ep-gl-huge-number">{arrayKwp} kWp</p>
            <p className="ep-gl-huge-label">{copy.requirement.proposedSystem}</p>
            <p className="ep-gl-metric-caption">{inverterKw} kW AC {lang === "hi" ? "इन्वर्टर" : "inverter"}</p>
          </div>
          <div className="ep-gl-audit-metric-box">
            <p className="ep-gl-huge-number">{annualGenKwh.toLocaleString("en-IN")}</p>
            <p className="ep-gl-huge-label">{copy.requirement.unitsYear}</p>
            <p className="ep-gl-metric-caption">{copy.requirement.estGen}</p>
          </div>
        </div>
      </div>
      <p className="ep-gl-handover">{lang === "hi"
        ? "उत्पादन और कवरेज का अनुमान आपकी दी हुई बिजली आवश्यकता पर आधारित है। वास्तविक उत्पादन छत के लेआउट, छाया और मौसम पर निर्भर है।"
        : "Coverage is based on the stated electricity requirement. Actual generation depends on the roof layout, shade and weather."}</p>
    </EpLuxuryPage>
  );
}
