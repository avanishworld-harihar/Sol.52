"use client";

import type { CSSProperties } from "react";
import { EpLuxuryPage } from "@/components/proposals/executive-premium-editorial/primitives/ep-luxury-page";
import { useEpGoldenLang } from "@/components/proposals/executive-premium-editorial/ep-golden-lang-context";
import type { EditorialEngineeringModel } from "@/lib/executive-premium-editorial/types";

const MAX_SHOWN_STRINGS = 8;

function decimal(value: number, digits = 2) {
  return value.toLocaleString("en-IN", { maximumFractionDigits: digits });
}

export function EpEngineeringPage({ data }: { data: EditorialEngineeringModel }) {
  const { copy, lang } = useEpGoldenLang();
  const t = (en: string, hi: string) => lang === "hi" ? hi : en;
  const equipment = data.golden?.equipment;
  const roofSpace = data.golden?.roofSpace;
  const exactModels = data.golden?.moduleSelected && data.golden.inverterSelected;
  const panelLabel = `${decimal(data.panel_count, 0)} × ${decimal(data.panel_watt)} Wp`;
  const moduleModel = data.golden?.moduleSelected ? equipment?.module.model : undefined;
  const inverterModel = data.golden?.inverterSelected ? equipment?.inverter.model : equipment?.inverter.manufacturer;
  const pending = t("Pending", "बाकी");

  const cards = [
    {
      label: t("Solar array", "सोलर ऐरे"),
      value: `${decimal(data.dc_kwp, 3)} kWp DC`,
      detail: moduleModel ? `${panelLabel} · ${moduleModel}` : panelLabel,
    },
    {
      label: t("Inverter", "इन्वर्टर"),
      value: `${decimal(data.ac_kw, 3)} kW AC`,
      detail: inverterModel,
    },
    {
      label: t("Required roof area", "छत की आवश्यक जगह"),
      value: roofSpace ? `≈ ${decimal(roofSpace.planningAreaSqFt, 0)} sq ft` : pending,
      detail: roofSpace ? t("Planning estimate", "प्लानिंग अनुमान") : t("Verified panel dimensions needed", "पैनल के सत्यापित माप ज़रूरी"),
    },
  ];

  let assignedPanels = 0;
  const calculatedStrings = equipment?.mpptAssignments?.flatMap(({ mppt, stringSizes }) =>
    stringSizes.map((panelCount) => {
      assignedPanels += panelCount;
      return { mppt, panelCount, endPanel: assignedPanels };
    })
  ) ?? [];
  const strings = exactModels && equipment?.status !== "invalid" && assignedPanels === data.panel_count
    ? calculatedStrings
    : [];
  const visiblePanels = data.visual_panel_count;
  const columns = Math.max(1, Math.ceil(Math.sqrt(visiblePanels)));
  const hasStrings = strings.length > 0;
  const stringStatus = equipment?.status === "invalid"
    ? t("Compatibility needs review", "उपकरण संगतता की जाँच बाकी")
    : hasStrings
      ? equipment?.status === "verified"
        ? t("Catalog string check passed", "कैटलॉग के अनुसार स्ट्रिंग जाँच पास")
        : t("Indicative string grouping", "स्ट्रिंग का प्रारंभिक समूह")
      : t("String sizing pending", "स्ट्रिंग की गणना बाकी");
  const voltageDetail = hasStrings && equipment
    ? [
      { label: t("Max. cold open-circuit voltage", "ठंड में अधिकतम ओपन-सर्किट वोल्टेज"), value: `${decimal(equipment.maxStringVocColdV, 1)} V` },
      { label: t("Min. hot operating voltage", "गर्मी में न्यूनतम ऑपरेटिंग वोल्टेज"), value: `${decimal(equipment.minStringVmpHotV, 1)} V` },
    ]
    : [];

  return (
    <EpLuxuryPage className="ep-gl-engineering-page">
      <div className="ep-gl-section-tag">{copy.engineering.tag}</div>
      <h1 className="ep-gl-h1">{t("Your solar array", "आपका सोलर ऐरे")}</h1>
      <p className="ep-gl-lead">{t(
        "Panel count, inverter sizing and the roof space to plan for.",
        "पैनलों की संख्या, इन्वर्टर क्षमता और छत पर अनुमानित जगह।"
      )}</p>

      <div className="ep-gl-engineering-metrics">
        {cards.map(({ label, value, detail }) => (
          <div key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
            {detail && <small>{detail}</small>}
          </div>
        ))}
      </div>

      <section className="ep-gl-array-sheet" aria-label={t("Panel array and strings", "पैनल ऐरे और स्ट्रिंग")}>
        <header className="ep-gl-array-header">
          <h2>{t("Panel array concept", "पैनल ऐरे का कॉन्सेप्ट")}</h2>
          <span>{decimal(data.panel_count, 0)} {t("panels", "पैनल")}</span>
        </header>
        <div className="ep-gl-array-content">
          <figure className="ep-gl-array-figure">
            <div className="ep-gl-array-diagram" aria-hidden style={{ "--panel-columns": columns } as CSSProperties}>
              {Array.from({ length: visiblePanels }, (_, index) => {
                const stringIndex = strings.findIndex(({ endPanel }) => index < endPanel);
                return (
                  <span key={index} className="ep-gl-array-panel" data-tone={stringIndex < 0 ? undefined : stringIndex % 4}>
                    <span>{String(index + 1).padStart(2, "0")}</span>
                    {stringIndex >= 0 && <small>S{stringIndex + 1}</small>}
                  </span>
                );
              })}
            </div>
            <figcaption>
              {visiblePanels < data.panel_count && <span>
                {t(`Showing ${visiblePanels} of ${data.panel_count} panels. `, `${data.panel_count} में से ${visiblePanels} पैनल दिखाए गए हैं। `)}
              </span>}
              {t("Illustrative grouping. The site survey confirms placement, direction and tilt.", "समझाने के लिए समूह। पैनलों की जगह, दिशा और झुकाव साइट सर्वे में तय होंगे।")}
            </figcaption>
          </figure>

          <div className="ep-gl-array-strings" data-equipment-status={equipment?.status}>
            <p className="ep-gl-block-label">{t("Strings & inverter inputs", "स्ट्रिंग और इन्वर्टर इनपुट")}</p>
            <h3>{stringStatus}</h3>
            {hasStrings ? (
              <ul className="ep-gl-array-string-list">
                {strings.slice(0, MAX_SHOWN_STRINGS).map(({ mppt, panelCount }, index) => (
                  <li key={index}>
                    <span className="ep-gl-array-key" data-tone={index % 4}>S{index + 1}</span>
                    <span>MPPT {mppt}</span>
                    <strong>{panelCount} {t("panels", "पैनल")}</strong>
                  </li>
                ))}
              </ul>
            ) : <p>{equipment?.status === "invalid"
              ? t("Review the selected panel and inverter combination before installation.", "स्थापना से पहले चुने हुए पैनल और इन्वर्टर का संयोजन जाँचें।")
              : t("Confirm the exact panel and inverter models to size the strings.", "स्ट्रिंग की गणना के लिए पैनल और इन्वर्टर के सटीक मॉडल की पुष्टि करें।")}</p>}
            {strings.length > MAX_SHOWN_STRINGS && <p>
              {t(`Showing ${MAX_SHOWN_STRINGS} of ${strings.length} strings.`, `${strings.length} में से ${MAX_SHOWN_STRINGS} स्ट्रिंग दिखाई गई हैं।`)}
            </p>}
          </div>
        </div>
        {voltageDetail.length > 0 && <div className="ep-gl-array-electrical">
          <dl>{voltageDetail.map(({ label, value }) => (
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
          ))}</dl>
          {equipment?.module.vmpTempCoeffPctC == null && <p>{t(
            "The operating voltage uses an estimated temperature coefficient.",
            "ऑपरेटिंग वोल्टेज में अनुमानित तापमान गुणांक इस्तेमाल किया गया है।"
          )}</p>}
        </div>}
      </section>

      <section className="ep-gl-area-breakdown" aria-label={t("Roof area calculation", "छत के क्षेत्र की गणना")}>
        <h2>{t("Roof area calculation", "छत के क्षेत्र की गणना")}</h2>
        {roofSpace ? <dl>
          <div><dt>{t("Panel size", "पैनल का माप")}</dt><dd>{roofSpace.widthMm} × {roofSpace.heightMm} mm</dd></div>
          <div><dt>{t("Combined panel surface", "सभी पैनलों का कुल क्षेत्र")}</dt><dd>{decimal(roofSpace.arrayAreaSqFt, 1)} sq ft</dd></div>
          <div><dt>{t("Planning allowance", "प्लानिंग के लिए अतिरिक्त जगह")}</dt><dd>+{roofSpace.allowancePct}%</dd></div>
        </dl> : <p>{t(
          "Select the exact panel model with verified dimensions to calculate required roof area.",
          "छत की ज़रूरी जगह निकालने के लिए सत्यापित माप वाला सटीक पैनल मॉडल चुनें।"
        )}</p>}
        <p>{t(
          "Final usable space depends on roof shape, shade, access paths and mounting clearances confirmed during the survey.",
          "अंतिम उपयोगी जगह छत के आकार, छाया, रास्ते और माउंटिंग की दूरी पर निर्भर है। इनकी पुष्टि साइट सर्वे में होगी।"
        )}</p>
      </section>
    </EpLuxuryPage>
  );
}
