import type { getVoltaicCopy } from "./voltaic-copy";
import { describeProposalSiteInputs } from "@/lib/proposal-electrical-display";
import type { VoltaicEngineeringModel, VoltaicLang } from "./voltaic-live";
import { VoltaicCaption } from "./voltaic-sheet";
import styles from "./voltaic.module.css";

type Props = {
  eng: VoltaicEngineeringModel;
  copy: ReturnType<typeof getVoltaicCopy>["elec"];
  lang: VoltaicLang;
};

type Fact = { label: string; value: string };

const FIRST_MPPT_ROWS = 8;
const CONTINUATION_MPPT_ROWS = 12;

export function voltaicInputSheets(mpptCount: number) {
  const sheets = [{ start: 0, end: Math.min(FIRST_MPPT_ROWS, mpptCount) }];
  for (let start = FIRST_MPPT_ROWS; start < mpptCount; start += CONTINUATION_MPPT_ROWS) {
    sheets.push({ start, end: Math.min(start + CONTINUATION_MPPT_ROWS, mpptCount) });
  }
  return sheets;
}

function Facts({ copy, facts }: { copy: Props["copy"]; facts: Fact[] }) {
  return (
    <table className={`${styles.dataTable} ${styles.tableTight}`}>
      <thead><tr><th>{copy.cols.param}</th><th className={styles.num}>{copy.cols.value}</th></tr></thead>
      <tbody>{facts.map(({ label, value }) => (
        <tr key={label}><td>{label}</td><td className={styles.num}>{value}</td></tr>
      ))}</tbody>
    </table>
  );
}

export function VoltaicStringDetails({ eng, copy, lang }: Props) {
  const t = (en: string, hi: string) => lang === "hi" ? hi : en;
  const { design: d, equipment } = eng;
  const inverter = equipment.inverter;
  const temperatures = equipment.designCellTemperatures;
  const hasPlan = d.stringCount > 0;
  const planValue = (value: string) => hasPlan ? value : "—";
  const moduleFacts = [
    { label: copy.params.vocStc, value: `${d.moduleVocV} V` },
    { label: t("Module Vmp (STC)", "मॉड्यूल Vmp (STC)"), value: `${d.moduleVmpV} V` },
    { label: t("Module Imp / Isc (STC)", "मॉड्यूल Imp / Isc (STC)"), value: `${d.moduleImpA} / ${d.moduleIscA} A` },
    { label: copy.params.tempCoeff, value: `${d.moduleVocTempCoeff} %/°C` },
    { label: temperatures ? copy.params.vocCold(temperatures.minC) : t("Cold module Voc", "ठंड में मॉड्यूल Voc"), value: `${d.vocColdV} V` },
    { label: temperatures ? copy.params.vmpHot(temperatures.maxC) : t("Hot module Vmp", "गर्मी में मॉड्यूल Vmp"), value: `${d.vmpHotV} V` },
    { label: copy.params.perString, value: d.minModulesPerString <= d.maxModulesPerString ? `${d.minModulesPerString}–${d.maxModulesPerString}` : "—" },
  ];
  const pairingFacts = [
    { label: copy.params.strings, value: planValue(String(d.stringCount)) },
    { label: t("MPPTs used / available", "उपयोग में / उपलब्ध MPPT"), value: `${hasPlan ? equipment.mpptAssignments.length : "—"} / ${d.mpptCount}` },
    { label: t("Startup / maximum DC", "स्टार्ट / अधिकतम DC"), value: `${inverter.startupVoltageV} / ${d.inverterMaxDcV} V` },
    { label: t("MPPT operating range", "MPPT ऑपरेटिंग रेंज"), value: `${d.inverterMpptMinV}–${d.inverterMpptMaxV} V` },
    { label: t("Highest cold Voc / lowest hot Vmp", "अधिकतम ठंडा Voc / न्यूनतम गर्म Vmp"), value: planValue(`${d.stringVocColdV} / ${d.stringVmpHotV} V`) },
    { label: copy.params.headroom, value: d.headroomPct != null ? `${d.headroomPct}%` : "—" },
    { label: t("DC / AC ratio", "DC / AC अनुपात"), value: String(equipment.dcAcRatio) },
  ];
  return (
    <>
      <div className={styles.twoCol}>
        <div>
          <VoltaicCaption label={copy.stringTitle} />
          <Facts copy={copy} facts={moduleFacts} />
        </div>
        <div>
          <VoltaicCaption label={t("Inverter input checks", "इन्वर्टर इनपुट की जाँच")} />
          <Facts copy={copy} facts={pairingFacts} />
        </div>
      </div>
      <p className={styles.pageNote}>{t(
        "Panels wired in series form a string. Cold raises open-circuit voltage and heat lowers operating voltage. The inverter's MPPT inputs must accept both the voltage range and current.",
        "सीरीज़ में जुड़े पैनलों से स्ट्रिंग बनती है। ठंड में ओपन-सर्किट वोल्टेज बढ़ता है और गर्मी में ऑपरेटिंग वोल्टेज घटता है। दोनों वोल्टेज और करंट MPPT की सीमा में होने चाहिए।"
      )} {equipment.module.vmpTempCoeffPctC == null && t("Hot Vmp uses an estimated temperature coefficient.", "गर्म Vmp के लिए अनुमानित तापमान गुणांक है।")}</p>
      <p className={styles.pageNote}>{describeProposalSiteInputs(equipment, lang === "hi")}</p>
    </>
  );
}

export function VoltaicInputAndCableSchedule({ eng, copy, lang, sheet }: Props & { sheet: { start: number; end: number } }) {
  const t = (en: string, hi: string) => lang === "hi" ? hi : en;
  const { design, equipment } = eng;
  const inverter = equipment.inverter;
  const inputs = Array.from({ length: sheet.end - sheet.start }, (_, offset) => {
    const index = sheet.start + offset;
    const input = inverter.mpptInputs?.[index];
    return {
      mppt: index + 1,
      strings: design.strings.flatMap((string, stringIndex) => string.mppt === index + 1 ? [`S${stringIndex + 1} (${string.modules})`] : []),
      connectors: input?.strings ?? inverter.stringsPerMppt,
      operating: input?.maxInputCurrentA ?? inverter.maxInputCurrentPerMpptA,
      shortCircuit: input?.maxShortCircuitCurrentA ?? inverter.maxShortCircuitCurrentPerMpptA,
      connectorLimit: input?.maxInputCurrentPerStringA,
    };
  });
  const size = (value: number | undefined, unit: string) => value != null ? `${value} ${unit}` : "—";
  return (
    <>
      <VoltaicCaption label={t("String allocation & MPPT limits", "स्ट्रिंग आवंटन और MPPT सीमाएँ")} />
      <table className={`${styles.dataTable} ${styles.tableTight}`}>
        <thead><tr>
          <th>MPPT</th>
          <th>{t("String (modules)", "स्ट्रिंग (पैनल)")}</th>
          <th>{t("Inputs", "इनपुट")}</th>
          <th>{t("Operating / short-circuit limit", "ऑपरेटिंग / शॉर्ट-सर्किट सीमा")}</th>
        </tr></thead>
        <tbody>{inputs.map((input) => (
          <tr key={input.mppt}>
            <td>{input.mppt}</td>
            <td>{input.strings.join(" · ") || (design.stringCount > 0 ? t("Unused", "उपयोग में नहीं") : "—")}</td>
            <td>{input.connectors}</td>
            <td>{input.operating} / {input.shortCircuit} A{input.connectorLimit != null && ` · ${input.connectorLimit} A / input`}</td>
          </tr>
        ))}</tbody>
      </table>
      {sheet.start === 0 && <>
        {design.stringCount > 0 && <p className={styles.pageNote}>
          {t("Highest operating / design short-circuit current on any MPPT", "किसी भी MPPT पर अधिकतम ऑपरेटिंग / डिजाइन शॉर्ट-सर्किट करंट")} · {equipment.maxInputCurrentPerMpptA} / {equipment.maxShortCircuitCurrentPerMpptA} A
        </p>}
        <VoltaicCaption label={copy.cableTitle} />
        <table className={`${styles.dataTable} ${styles.tableTight}`}>
          <thead><tr><th>{copy.cols.ref}</th><th>{copy.cols.from}</th><th>{copy.cols.to}</th><th>{copy.cols.cores}</th><th>{copy.cols.current}</th></tr></thead>
          <tbody>{eng.cables.map((run) => (
            <tr key={run.ref}>
              <td className={styles.mono}>{run.ref}</td><td>{run.from}</td><td>{run.to}</td><td>{run.cores}</td><td>{size(run.currentA, "A")}</td>
            </tr>
          ))}</tbody>
        </table>
        <VoltaicCaption label={t("Cable route totals", "केबल रूट का कुल विवरण")} />
        <Facts copy={copy} facts={[
          { label: t("DC run / specified cable section", "DC रूट / केबल साइज़"), value: [size(eng.dcRunM, "m"), size(eng.dcSqMm, "mm²")].join(" · ") },
          { label: t("AC run / inverter location", "AC रूट / इन्वर्टर की जगह"), value: [size(eng.acRunM, "m"), eng.inverterLocation || "—"].join(" · ") },
          { label: t("Total DC voltage drop", "कुल DC वोल्टेज ड्रॉप"), value: eng.dcVoltageDropPct == null ? "—" : `${eng.dcVoltageDropPct}% · ${eng.dcVoltageDropFromBuilder ? t("Builder", "बिल्डर") : t("estimated", "अनुमान")}` },
          { label: t("AC sizing & voltage drop", "AC साइज़ और वोल्टेज ड्रॉप"), value: t("Confirm after route survey", "रूट सर्वे के बाद पुष्टि") },
        ]} />
        <p className={styles.pageNote}>{t(
          "The DC rows describe one string circuit. AC current is indicative at nominal grid voltage and power factor 0.98. The survey confirms individual lengths, cable sizes, ampacity and routing.",
          "DC की पंक्तियाँ एक स्ट्रिंग सर्किट के लिए हैं। AC करंट नाममात्र ग्रिड वोल्टेज और 0.98 पावर फैक्टर पर अनुमान है। हर खंड की लंबाई, केबल साइज़, करंट क्षमता और रूट सर्वे में तय होंगे।"
        )}</p>
      </>}
    </>
  );
}
