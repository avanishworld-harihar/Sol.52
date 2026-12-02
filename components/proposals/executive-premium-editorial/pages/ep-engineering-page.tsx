"use client";

import type { CSSProperties } from "react";
import { useEpGoldenLang } from "@/components/proposals/executive-premium-editorial/ep-golden-lang-context";
import { EpLuxuryPage } from "@/components/proposals/executive-premium-editorial/primitives/ep-luxury-page";
import { SQ_FT_PER_SQ_M } from "@/lib/equipment-engineering";
import type { EditorialEngineeringModel } from "@/lib/executive-premium-editorial/types";

type Fact = { label: string; value: string };
type GoldenEngineering = NonNullable<EditorialEngineeringModel["golden"]>;

function decimal(value: number, digits = 2) {
  return value.toLocaleString("en-IN", { maximumFractionDigits: digits });
}

function EngineeringFacts({ title, rows }: { title: string; rows: Fact[] }) {
  return (
    <section className="ep-gl-engineering-facts">
      <h2>{title}</h2>
      <dl>{rows.map(({ label, value }) => (
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
      ))}</dl>
    </section>
  );
}

export function EpEngineeringPage({ data }: { data: EditorialEngineeringModel }) {
  const { copy, lang } = useEpGoldenLang();
  const t = (en: string, hi: string) => lang === "hi" ? hi : en;
  if (!data.golden) return null;

  const { equipment, inverterSelected, moduleSelected, roofSpace, site } = data.golden;
  const { module, inverter } = equipment;
  const pending = t("Site survey", "साइट सर्वे में तय होगा");
  const moduleBasis = moduleSelected
    ? module.model
    : module.verification === "verified"
      ? t(`Reference model · ${module.model}`, `संदर्भ मॉडल · ${module.model}`)
      : t("Estimate by panel wattage", "पैनल वॉट के आधार पर अनुमान");
  const inverterBasis = inverter.verification === "verified" ? inverter.model : inverter.manufacturer;
  const usedStrings = equipment.status === "invalid" ? [] : equipment.mpptAssignments.flatMap(({ stringSizes }) => stringSizes);
  const panelGroups = usedStrings.flatMap((count, index) => Array<number>(Math.min(count, data.visual_panel_count)).fill(index));
  const visiblePanels = data.visual_panel_count;
  const columns = Math.ceil(Math.sqrt(visiblePanels > 16 ? visiblePanels * 1.35 : visiblePanels));
  const rowCount = Math.ceil(visiblePanels / columns);
  const shortRowSize = Math.floor(visiblePanels / rowCount);
  const longerRows = visiblePanels % rowCount;
  const panelRows = Array.from({ length: rowCount }, (_, row) => {
    const start = row * shortRowSize + Math.min(row, longerRows);
    return Array.from({ length: shortRowSize + Number(row < longerRows) }, (_, col) => start + col);
  });
  const mounting: Record<string, string> = {
    elevated: t("Elevated structure", "ऊँचा स्ट्रक्चर"),
    flush: t("Flush to roof", "छत के समानांतर"),
    ground_mount: t("Ground mount", "ज़मीन पर स्ट्रक्चर"),
  };

  const roofFacts: Fact[] = roofSpace ? [
    { label: t("Module dimensions", "पैनल का माप"), value: `${roofSpace.widthMm} × ${roofSpace.heightMm} mm` },
    { label: t("Area per module", "प्रति पैनल क्षेत्र"), value: `${decimal(roofSpace.moduleAreaM2 * SQ_FT_PER_SQ_M, 1)} sq ft` },
    { label: t("Total panel surface", "पैनलों का कुल क्षेत्र"), value: `${decimal(roofSpace.arrayAreaSqFt, 1)} sq ft` },
    { label: t("Planning allowance", "प्लानिंग के लिए अतिरिक्त जगह"), value: `+${roofSpace.allowancePct}%` },
    { label: t("Estimated area to reserve", "आरक्षित रखने की अनुमानित जगह"), value: `≈ ${decimal(roofSpace.planningAreaSqFt, 1)} sq ft` },
    ...(equipment.site?.inputs.usableRoofAreaSqFt != null ? [{
      label: t("Surveyed usable area", "सर्वे में उपयोगी क्षेत्र"),
      value: `${decimal(equipment.site.inputs.usableRoofAreaSqFt, 1)} sq ft${equipment.site.roofAreaCheck === "below_estimate"
        ? t(" · Shortfall", " · कम है") : ""}`,
    }] : []),
  ] : [{ label: t("Panel dimensions", "पैनल का माप"), value: t("Exact module needed", "सटीक मॉड्यूल ज़रूरी") }];
  const siteFacts = [
    { label: t("Project location", "प्रोजेक्ट का स्थान"), value: site.location || t("To be provided", "पुष्टि बाकी") },
    { label: t("Mounting", "माउंटिंग"), value: site.mounting ? mounting[site.mounting] ?? site.mounting : pending },
    { label: t("Panel direction", "पैनल की दिशा"), value: pending },
    { label: site.tiltRecommended ? t("Recommended tilt", "सुझाया गया झुकाव") : t("Panel tilt", "पैनल का झुकाव"), value: site.tilt || pending },
    { label: t("Row spacing", "पंक्तियों के बीच दूरी"), value: site.rowSpacing || pending },
  ];

  return (
    <>
      <EpLuxuryPage className="ep-gl-engineering-page">
        <div className="ep-gl-section-tag">{copy.engineering.tag}</div>
        <h1 className="ep-gl-h1">{t("Roof & panel array", "छत और पैनल ऐरे")}</h1>
        <p className="ep-gl-lead">{t(
          "See how many panels are planned, how much space to reserve and what the survey will confirm.",
          "देखें कितने पैनल लगेंगे, कितनी जगह रखें और साइट सर्वे में क्या तय होगा।"
        )}</p>

        <div className="ep-gl-engineering-metrics">
          <div>
            <span>{t("Solar array", "सोलर ऐरे")}</span>
            <strong>{decimal(equipment.actualDcKw, 3)} kWp DC</strong>
            <small>{equipment.moduleCount} × {module.watt} Wp</small>
          </div>
          <div>
            <span>{t("Rated inverter output", "इन्वर्टर की रेटेड क्षमता")}</span>
            <strong>{decimal(inverter.ratedAcKw, 3)} kW AC</strong>
            <small>{!inverterSelected && inverter.verification === "verified" ? t("Reference · ", "संदर्भ · ") : ""}{inverterBasis}</small>
          </div>
          <div>
            <span>{t("Required roof area", "छत की आवश्यक जगह")}</span>
            <strong>{roofSpace ? `≈ ${decimal(roofSpace.planningAreaSqFt, 0)} sq ft` : pending}</strong>
            <small>{t("Planning estimate", "प्लानिंग अनुमान")}</small>
          </div>
        </div>

        <figure className="ep-gl-panel-blueprint">
          <div className="ep-gl-panel-blueprint-drawing">
            <span className="ep-gl-panel-blueprint-label">{t("Concept roof plan", "छत का कॉन्सेप्ट प्लान")}</span>
            <div className="ep-gl-panel-blueprint-array" aria-hidden style={{ "--panel-cols": panelRows[0]?.length } as CSSProperties} data-compact={rowCount > 3 || undefined}>
              {panelRows.map((row) => (
                <div key={row[0]} className="ep-gl-panel-blueprint-row">
                  {row.map((index) => (
                    <span key={index} className="ep-gl-panel-cell" data-tone={panelGroups[index] == null ? undefined : panelGroups[index] % 4}>
                      {String(index + 1).padStart(2, "0")}
                    </span>
                  ))}
                </div>
              ))}
            </div>
            <div className="ep-gl-panel-blueprint-legend">
              <span>{t("PV modules", "सोलर पैनल")} · {visiblePanels === equipment.moduleCount ? visiblePanels : `${visiblePanels} / ${equipment.moduleCount}`}</span>
              {usedStrings.length > 1 && <span>{t("Colours identify string groups", "रंग अलग स्ट्रिंग समूह दिखाते हैं")}</span>}
            </div>
          </div>
          <figcaption>{t(
            "Illustrative arrangement. Panel positions, orientation and access paths are set after measuring the roof.",
            "यह समझाने के लिए बनाया गया लेआउट है। पैनलों की जगह, दिशा और रास्ते छत की माप के बाद तय होंगे।"
          )}</figcaption>
        </figure>

        <div className="ep-gl-engineering-columns">
          <EngineeringFacts title={t("Roof area calculation", "छत के क्षेत्र की गणना")} rows={roofFacts} />
          <EngineeringFacts title={t("Roof & mounting inputs", "छत और माउंटिंग के इनपुट")} rows={siteFacts} />
        </div>
        <p className="ep-gl-engineering-note">
          <strong>{moduleBasis}</strong>
          <span>{t(
            "Reserve space for the panels plus an allowance. The final layout also accounts for obstructions, shade, access and mounting clearances.",
            "पैनलों के साथ कुछ अतिरिक्त जगह भी रखें। अंतिम लेआउट में रुकावटें, छाया, रास्ते और माउंटिंग की दूरी देखी जाएगी।"
          )}</span>
        </p>
      </EpLuxuryPage>

      <EpElectricalDesign design={data.golden} />
    </>
  );
}

function EpElectricalDesign({ design }: { design: GoldenEngineering }) {
  const { copy, lang } = useEpGoldenLang();
  const t = (en: string, hi: string) => lang === "hi" ? hi : en;
  const { equipment, inverterSelected, moduleSelected, cable } = design;
  const { module, inverter, designCellTemperatures: temperatures } = equipment;
  const hasPlan = equipment.status !== "invalid" && equipment.stringCount > 0;
  const exact = moduleSelected && inverterSelected;
  const confirmed = exact && equipment.status === "verified";
  const fallback = module.verification !== "verified" || inverter.verification !== "verified";
  const sourceLabel = (profile: typeof module | typeof inverter, selected: boolean) =>
    profile.verification === "verified"
      ? `${profile.manufacturer} ${profile.model} · ${selected ? t("Selected", "चुना गया") : t("Reference", "संदर्भ")}`
      : `${profile.manufacturer} · ${t("Indicative inputs", "अनुमानित इनपुट")}`;

  let nextString = 1;
  const inputs = Array.from({ length: inverter.mpptCount }, (_, index) => {
    const input = inverter.mpptInputs?.[index];
    const sizes = hasPlan ? equipment.mpptAssignments.find((entry) => entry.mppt === index + 1)?.stringSizes ?? [] : [];
    return {
      mppt: index + 1,
      strings: sizes.map((size) => `S${nextString++} (${size})`),
      capacity: input?.strings ?? inverter.stringsPerMppt,
      current: input?.maxInputCurrentA ?? inverter.maxInputCurrentPerMpptA,
      shortCircuit: input?.maxShortCircuitCurrentA ?? inverter.maxShortCircuitCurrentPerMpptA,
      connectorCurrent: input?.maxInputCurrentPerStringA,
    };
  });
  const pages = [inputs.slice(0, 6)];
  for (let start = 6; start < inputs.length; start += 14) pages.push(inputs.slice(start, start + 14));

  const status = hasPlan
    ? confirmed
      ? t("Selected models passed the catalog checks", "चुने गए मॉडल कैटलॉग जाँच में पास हैं")
      : t("Indicative string plan", "प्रारंभिक स्ट्रिंग प्लान")
    : fallback
      ? t("String plan needs exact equipment models", "स्ट्रिंग प्लान के लिए सटीक उपकरण मॉडल ज़रूरी हैं")
      : t("Panel and inverter pairing needs review", "पैनल और इन्वर्टर के संयोजन की जाँच बाकी है");
  const stringRange = equipment.maxModulesPerString >= equipment.minModulesPerString
    ? `${equipment.minModulesPerString}–${equipment.maxModulesPerString}`
    : t("No common range", "साझा रेंज उपलब्ध नहीं");
  const moduleFacts = [
    { label: t("Module rating", "पैनल की रेटिंग"), value: `${module.watt} Wp` },
    { label: t("Open-circuit / operating voltage", "ओपन-सर्किट / ऑपरेटिंग वोल्टेज"), value: `${module.vocV} / ${module.vmpV} V` },
    { label: t("Short-circuit / operating current", "शॉर्ट-सर्किट / ऑपरेटिंग करंट"), value: `${module.iscA} / ${module.impA} A` },
    { label: t("Maximum system voltage", "अधिकतम सिस्टम वोल्टेज"), value: `${module.maxSystemVoltageV} V` },
  ];
  const inverterFacts = [
    { label: t("AC rating & phase", "AC रेटिंग और फेज़"), value: `${decimal(inverter.ratedAcKw)} kW · ${inverter.phase === "three_phase" ? t("Three-phase", "तीन फेज़") : t("Single-phase", "सिंगल फेज़")}` },
    { label: t("MPPT operating range", "MPPT ऑपरेटिंग रेंज"), value: `${inverter.mpptMinV}–${inverter.mpptMaxV} V` },
    { label: t("Start / max. DC voltage", "स्टार्ट / अधिकतम DC वोल्टेज"), value: `${inverter.startupVoltageV} / ${inverter.maxDcVoltageV} V` },
    { label: t("DC/AC ratio", "DC/AC अनुपात"), value: decimal(equipment.dcAcRatio, 3) },
  ];
  if (inverter.maxPvPowerKw != null) inverterFacts.push({ label: t("Max. PV power", "अधिकतम PV क्षमता"), value: `${decimal(inverter.maxPvPowerKw)} kWp` });
  if (inverter.fullPowerMpptMinV != null && inverter.fullPowerMpptMaxV != null) inverterFacts.push({
    label: t("Full-power MPPT range", "फुल-पावर MPPT रेंज"),
    value: `${inverter.fullPowerMpptMinV}–${inverter.fullPowerMpptMaxV} V`,
  });
  const cableFacts = [
    { label: t("DC cable", "DC केबल"), value: [cable.dcRun, cable.dcSize].filter(Boolean).join(" · ") },
    { label: t("AC cable run", "AC केबल की लंबाई"), value: cable.acRun },
    { label: t("DC voltage drop", "DC वोल्टेज ड्रॉप"), value: cable.dcDrop },
    { label: t("Inverter placement", "इन्वर्टर लगाने की जगह"), value: cable.inverterLocation },
  ].flatMap(({ label, value }) => value ? [{ label, value }] : []);

  return (
    <>
      {pages.map((pageInputs, pageIndex) => (
        <EpLuxuryPage key={pageIndex} className="ep-gl-engineering-page ep-gl-electrical-page">
          <div className="ep-gl-section-tag">{copy.engineering.tag}</div>
          <h1 className="ep-gl-h1">{pageIndex === 0 ? t("Strings & inverter inputs", "स्ट्रिंग और इन्वर्टर इनपुट") : t("Inverter inputs continued", "इन्वर्टर इनपुट का अगला भाग")}</h1>
          {pageIndex === 0 && <>
            <p className="ep-gl-lead">{t(
              "A string is a group of panels wired in series. An MPPT is an inverter input tracker that adjusts to the group’s best operating point.",
              "स्ट्रिंग में पैनल सीरीज़ में जुड़े होते हैं। MPPT इन्वर्टर का ट्रैकर है, जो उस समूह का सही ऑपरेटिंग पॉइंट ढूँढता है।"
            )}</p>
            <div className="ep-gl-electrical-status" data-review={!hasPlan || undefined}>
              <strong>{status}</strong>
              <span>{hasPlan
                  ? t(`${equipment.stringCount} ${equipment.stringCount === 1 ? "string" : "strings"} · ${equipment.mpptAssignments.length} of ${inverter.mpptCount} MPPTs used · ${stringRange} modules per string allowed`,
                    `${equipment.stringCount} स्ट्रिंग · ${inverter.mpptCount} में से ${equipment.mpptAssignments.length} MPPT उपयोग में · प्रति स्ट्रिंग ${stringRange} पैनल की रेंज`)
                : t("Confirm the equipment ratings and recheck voltage, current and usable inputs before assigning strings.",
                    "स्ट्रिंग तय करने से पहले उपकरण की रेटिंग, वोल्टेज, करंट और उपयोगी इनपुट दोबारा जाँचें।")}</span>
            </div>
            <div className="ep-gl-engineering-columns">
              <EngineeringFacts title={t("Module inputs", "मॉड्यूल इनपुट")} rows={[{ label: t("Basis", "आधार"), value: sourceLabel(module, moduleSelected) }, ...moduleFacts]} />
              <EngineeringFacts title={t("Inverter limits", "इन्वर्टर की सीमाएँ")} rows={[{ label: t("Basis", "आधार"), value: sourceLabel(inverter, inverterSelected) }, ...inverterFacts]} />
            </div>
          </>}

          <table className="ep-gl-mppt-table">
            <caption>{t("MPPT allocation and input limits", "MPPT आवंटन और इनपुट सीमाएँ")}</caption>
            <thead><tr>
              <th scope="col">MPPT</th>
              <th scope="col">{t("String (modules)", "स्ट्रिंग (पैनल)")}</th>
              <th scope="col">{t("String inputs", "स्ट्रिंग इनपुट")}</th>
              <th scope="col">{t("Operating / short-circuit limit", "ऑपरेटिंग / शॉर्ट-सर्किट सीमा")}</th>
            </tr></thead>
            <tbody>{pageInputs.map((input) => (
              <tr key={input.mppt}>
                <th scope="row">{input.mppt}</th>
                <td>{hasPlan ? input.strings.join(" · ") || t("Unused", "उपयोग में नहीं") : "—"}</td>
                <td>{input.capacity}</td>
                <td>{input.current} / {input.shortCircuit} A
                  {input.connectorCurrent != null && <small>{input.connectorCurrent} A {t("per connector", "प्रति कनेक्टर")}</small>}
                </td>
              </tr>
            ))}</tbody>
          </table>

          {pageIndex === 0 && <>
            <div className="ep-gl-engineering-columns">
              {hasPlan && <EngineeringFacts title={t("String voltage & current checks", "स्ट्रिंग वोल्टेज और करंट की जाँच")} rows={[
                { label: t("Highest cold Voc", "ठंड में अधिकतम Voc"), value: `${equipment.maxStringVocColdV} V` },
                { label: t("Lowest hot Vmp", "गर्मी में न्यूनतम Vmp"), value: `${equipment.minStringVmpHotV} V` },
                { label: t("Peak operating / design short-circuit current per MPPT", "प्रति MPPT अधिकतम ऑपरेटिंग / डिजाइन शॉर्ट-सर्किट करंट"), value: `${equipment.maxInputCurrentPerMpptA} / ${equipment.maxShortCircuitCurrentPerMpptA} A` },
                ...(temperatures ? [{
                  label: equipment.site?.temperaturesFromSite ? t("Site cell temperatures", "साइट का सेल तापमान") : t("Assumed cell temperatures", "मान लिया गया सेल तापमान"),
                  value: `${temperatures.minC}°C / ${temperatures.maxC}°C`,
                }] : []),
                ...(equipment.site?.inputs.rearCurrentGainPct != null ? [{
                  label: t("Bifacial current gain", "बाइफेशियल करंट वृद्धि"),
                  value: `+${equipment.site.inputs.rearCurrentGainPct}%`,
                }] : []),
              ]} />}
              <EngineeringFacts title={t("Cable route", "केबल का रूट")} rows={cableFacts.length ? cableFacts : [
                { label: t("Lengths, sizing & inverter location", "लंबाई, साइज़ और इन्वर्टर की जगह"), value: t("Site survey", "साइट सर्वे में तय होगा") },
              ]} />
            </div>
            <p className="ep-gl-engineering-note">
              {equipment.site?.rearCurrentConfirmationPending && <span>{t(
                "Confirm rear-side current for this bifacial module during site design.",
                "इस बाइफेशियल मॉड्यूल के रियर करंट की साइट डिजाइन में पुष्टि करें।"
              )}</span>}
              {equipment.connectionPhaseUpgradeRequired && <strong>{t(
                "This inverter needs three-phase service. Confirm the DISCOM connection upgrade for this site.",
                "इस इन्वर्टर के लिए तीन-फेज़ कनेक्शन चाहिए। इस साइट के लिए DISCOM कनेक्शन अपग्रेड की पुष्टि करें।"
              )}</strong>}
              <span>{t(
                "Cold conditions raise open-circuit voltage. Heat lowers operating voltage. The installer checks both against the chosen inverter and verifies the layout on site.",
                "ठंड में ओपन-सर्किट वोल्टेज बढ़ता है और गर्मी में ऑपरेटिंग वोल्टेज घटता है। इंस्टॉलर दोनों को इन्वर्टर की सीमा और साइट लेआउट से मिलाकर जाँचता है।"
              )}</span>
              {hasPlan && module.vmpTempCoeffPctC == null && <span>{t(
                "The hot and cold operating voltages use an estimated temperature coefficient.",
                "गर्म और ठंडी स्थिति के ऑपरेटिंग वोल्टेज में अनुमानित तापमान गुणांक इस्तेमाल किया गया है।"
              )}</span>}
              {hasPlan && !confirmed && <span>{t(
                "Confirm the exact models and each string connector’s current limit before wiring.",
                "वायरिंग से पहले सटीक मॉडल और हर स्ट्रिंग कनेक्टर की करंट सीमा की पुष्टि करें।"
              )}</span>}
            </p>
          </>}
        </EpLuxuryPage>
      ))}
    </>
  );
}
