"use client";

import { Fragment, useRef, useState, type ReactNode } from "react";
import { ArrowRight, Cable, House, Ruler, Sun } from "lucide-react";
import type { ProposalData } from "@/lib/proposal-data";
import type { PremiumProposalPptInput } from "@/lib/proposal-ppt";
import { normalizeBrandCompareSelection, resolveBrandCompareSnapshot } from "@/lib/brand-compare-helpers";
import { resolveProposalBankDetails, resolveProposalBrandConfig, resolveProposalBrandPresentation } from "@/lib/proposal-branding-settings";
import { SQ_FT_PER_SQ_M } from "@/lib/equipment-engineering";
import { describeProposalSiteInputs } from "@/lib/proposal-electrical-display";
import { formatInr } from "@/components/proposals/_shared/formatters";
import { buildAtelierProposalPdf, downloadPdfFile } from "./atelier-proposal-pdf";
import { atelierBillOtherCharges, atelierBillRows, atelierBillTotals, atelierFinancing, atelierProtectionLines } from "./atelier-proposal-details";
import styles from "./atelier-editorial.module.css";

export type AtelierRendererProps = {
  data: ProposalData;
  installerLogoUrl?: string;
  pptInput?: PremiumProposalPptInput | null;
  billAuditBacked?: boolean;
};

const num = (value: number, digits = 0) =>
  value.toLocaleString("en-IN", { maximumFractionDigits: digits });

const billMoney = (value: number | null | undefined) =>
  value == null ? "—" : `${value < 0 ? "−" : ""}₹${num(Math.abs(value), 2)}`;

function Details({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className={styles.details}>
      {rows.map(([label, value]) => (
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
      ))}
    </dl>
  );
}

function DataTable({ headers, rows, billTotals }: { headers: string[]; rows: ReactNode[][]; billTotals?: ReactNode[] }) {
  const bill = Boolean(billTotals);
  return (
    <table className={bill ? `${styles.table} ${styles.billTable}` : styles.table}>
      <thead><tr>{headers.map((title) => <th key={title} scope="col">{title}</th>)}</tr></thead>
      <tbody>{rows.map((row, i) => (
        <tr key={i}>{row.map((value, j) => j === 0
          ? <th key={j} scope="row">{value}</th>
          : <td key={j}>{bill && <span className={styles.mobileBillLabel} aria-hidden>{headers[j]}</span>}{value}</td>)}</tr>
      ))}</tbody>
      {billTotals && <tfoot><tr>{billTotals.map((value, i) => i === 0
        ? <th key={i} scope="row">{value}</th>
        : <td key={i} className={value == null ? styles.emptyBillTotal : undefined}>
            {value != null && <span className={styles.mobileBillLabel} aria-hidden>{headers[i]}</span>}
            {value}
          </td>)}</tr></tfoot>}
    </table>
  );
}

type Sheet = { id: string; label: string; title?: string; body: ReactNode };

export function AtelierRenderer({ data, installerLogoUrl, pptInput, billAuditBacked }: AtelierRendererProps) {
  const root = useRef<HTMLDivElement>(null);
  const [hi, setHi] = useState(pptInput?.lang === "hi");
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState(false);
  const t = (en: string, hindi: string) => hi ? hindi : en;
  const brand = data.meta.brandName;
  const customer = data.meta.customerName || t("Valued customer", "सम्मानित ग्राहक");
  const location = data.meta.locationLine === "—" ? "" : data.meta.locationLine;
  const date = data.meta.generatedAt ? new Date(data.meta.generatedAt) : null;
  const issued = date && Number.isFinite(date.getTime())
    ? date.toLocaleDateString(hi ? "hi-IN" : "en-IN", { dateStyle: "long", timeZone: "Asia/Kolkata" })
    : "";
  const brandConfig = resolveProposalBrandConfig({
    pptInput: pptInput ?? { brandDisplayMode: data.meta.brandDisplayMode, brandSectionConfig: data.meta.brandSectionConfig },
    settings: null,
  });
  const brandInfo = {
    installerName: brand,
    logoUrl: data.meta.brandLogoUrl || installerLogoUrl,
    tagline: data.meta.brandTagline,
  };
  const coverBrand = resolveProposalBrandPresentation(brandConfig, "cover", brandInfo);
  const footerBrand = resolveProposalBrandPresentation(brandConfig, "footer", brandInfo);
  const closingBrand = resolveProposalBrandPresentation(brandConfig, "closing", brandInfo);
  const design = data.engineering.equipment;
  const moduleProfile = design?.module;
  const inverter = design?.inverter;
  const moduleCount = design?.moduleCount;
  const panelSqFt = design && design.moduleAreaM2 > 0 && moduleCount
    ? design.moduleAreaM2 * moduleCount * SQ_FT_PER_SQ_M
    : null;
  const roofSqFt = design?.requiredRoofAreaSqFt;
  const allowance = design?.roofClearanceFactor && design.roofClearanceFactor > 1
    ? Math.round((design.roofClearanceFactor - 1) * 100)
    : null;
  const ac = inverter?.ratedAcKw ?? data.meta.inverterKw;
  const acLabel = ac && ac > 0 ? `${num(ac, 2)} kW` : "—";
  const dcLabel = design?.actualDcKw && design.actualDcKw > 0 ? `${num(design.actualDcKw, 3)} kWp` : "—";
  const pending = t("To be confirmed", "पुष्टि बाकी");
  const groupCount = new Map<number, number>();
  if (design?.status !== "invalid") {
    for (const size of design?.stringSizes ?? []) groupCount.set(size, (groupCount.get(size) ?? 0) + 1);
  }
  const stringPlan = design?.stringCount && groupCount.size
    ? [...groupCount].map(([size, count]) => hi
      ? `${num(count)} समूह × ${num(size)} पैनल`
      : `${num(count)} ${count === 1 ? "group" : "groups"} × ${num(size)} panels`).join(" + ")
    : pending;
  const showModel = (profile: typeof moduleProfile | typeof inverter) =>
    profile?.model && !/design envelope/i.test(profile.model) ? profile.model : "";
  const skuLabel = (profile: typeof moduleProfile | typeof inverter) =>
    profile ? [profile.manufacturer, showModel(profile)].filter(Boolean).join(" ") : pending;
  const verified = design?.status === "verified";
  const validStringPlan = design && design.status !== "invalid" && design.stringCount > 0;
  const quote = data.economics;
  const annualSaving = data.closing.annualSavingsInr;
  const annualGeneration = data.closing.annualUnits;
  const bank = resolveProposalBankDetails({
    pptBank: pptInput ? pptInput.bankDetails : {
      accountName: data.execution.bank.company,
      accountNumber: data.execution.bank.accountNumber,
      ifsc: data.execution.bank.ifsc,
      upiId: data.execution.bank.upiId,
      paymentQrCodeUrl: data.closing.qrUrl,
    },
  });
  const hasBank = Boolean(bank.accountNumber || bank.upiId || bank.paymentQrCodeUrl);
  const billRows = atelierBillRows(data.bill.months, pptInput);
  const billTotals = atelierBillTotals(billRows);
  const showBill = billAuditBacked === true && billRows.length > 0;
  const config = pptInput?.residentialConfig;
  const dimensions = moduleProfile?.heightMm && moduleProfile.widthMm
    ? `${num(moduleProfile.heightMm / 1000, 3)} × ${num(moduleProfile.widthMm / 1000, 3)} m`
    : null;
  const finance = atelierFinancing(quote, pptInput);
  const catalog = config?.brandCatalog ?? pptInput?.sharedPlantCatalog;
  const selection = normalizeBrandCompareSelection(config?.brandCompare, catalog);
  const comparison = selection.enabled && selection.brandIdA !== selection.brandIdB
    ? resolveBrandCompareSnapshot(catalog, selection.brandIdA, selection.brandIdB, data.meta.systemKw)
    : null;
  const payments = data.execution.payments;
  const paymentTotal = payments.reduce((total, row) => total + row.amountInr, 0);
  const steps = data.execution.steps.map((step) =>
    quote.subsidyInr <= 0 && /subsidy/i.test(step.title)
      ? { ...step, title: t("Utility application", "बिजली विभाग की प्रक्रिया"), description: t("Confirm grid connection and metering requirements.", "ग्रिड कनेक्शन और मीटर की आवश्यकताओं की पुष्टि।") }
      : step
  );
  const bom = data.bom.map((item) => {
    const override = pptInput?.bomOverrides?.find((row) => row.slot === item.slot);
    const warranty = override?.warranty?.trim() || pending;
    if (moduleCount && moduleProfile && config?.equipmentSelection?.moduleCatalogId === moduleProfile.id &&
      (item.slot === 1 || /^(?:solar\s+)?(?:pv\s+)?(?:panels?|modules?)\b/i.test(item.name))) {
      return { ...item, warranty, brand: skuLabel(moduleProfile), spec: `${num(moduleCount)} × ${num(moduleProfile.watt)} Wp · ${dcLabel} DC` };
    }
    if (inverter && config?.equipmentSelection?.inverterCatalogId === inverter.id &&
      (item.slot === 2 || /\binverter\b/i.test(item.name))) {
      const phase = inverter.phase === "three_phase" ? t("Three phase", "तीन फेज़") : t("Single phase", "एक फेज़");
      return { ...item, warranty, brand: skuLabel(inverter), spec: `${acLabel} AC · ${phase}` };
    }
    const plannedSpecs: Record<number, string> = {
      1: moduleCount && moduleProfile ? `${num(moduleCount)} × ${num(moduleProfile.watt)} Wp · ${dcLabel} DC` : pending,
      2: ac ? `${acLabel} AC · ${t("Final model to be confirmed", "अंतिम मॉडल की पुष्टि बाकी")}` : pending,
      3: t("Mounting system, subject to structural review.", "माउंटिंग ढाँचा, संरचना की जाँच के बाद तय होगा।"),
      4: t("DC and AC cable sizes to be confirmed after routing.", "DC और AC केबल का माप रूट तय होने के बाद।"),
      5: t("AC/DC distribution and circuit protection, sized to the final design.", "अंतिम डिज़ाइन के अनुसार AC/DC डिस्ट्रीब्यूशन और सर्किट सुरक्षा।"),
      6: t("Utility coordination and commissioning support.", "बिजली विभाग की प्रक्रिया और सिस्टम चालू करने में सहायता।"),
    };
    return { ...item, warranty, spec: override?.spec?.trim() || plannedSpecs[item.slot ?? 0] || pending };
  });
  const protection = atelierProtectionLines(pptInput?.pricingLineItems);
  const earthingMakes = [...new Set(protection.earthing.map((line) => line.brand?.trim()).filter(Boolean))];
  const lightningName = t("Lightning arrester (LA)", "लाइटनिंग अरेस्टर (LA)");
  const lightningRows = protection.lightning.length
    ? protection.lightning.map((line) => ({
        name: lightningName,
        brand: line.brand || pending,
        warranty: pending,
        spec: [line.label, `${num(line.quantity, 2)} ${line.unit || t("units", "इकाई")}`, line.notes].filter(Boolean).join(" · "),
      }))
    : [{
        name: lightningName,
        brand: pending,
        warranty: pending,
        spec: t("Lightning protection requirement, placement and quote coverage confirmed after the site assessment.", "लाइटनिंग सुरक्षा की ज़रूरत, जगह और कोटेशन में शामिल होने की पुष्टि साइट जाँच के बाद होगी।"),
      }];
  const protectionIndex = bom.findIndex((item) => item.slot === 5);
  bom.splice(protectionIndex < 0 ? bom.length : protectionIndex + 1, 0, {
    name: t("Earthing", "अर्थिंग"),
    brand: earthingMakes.join(" / ") || pending,
    warranty: pending,
    spec: t("3 sets · 17 mm electrode diameter. Placement and testing confirmed at survey.", "3 सेट · इलेक्ट्रोड का व्यास 17 mm। जगह और जाँच की पुष्टि साइट सर्वे में होगी।"),
  }, ...lightningRows);
  const conditions = data.terms.conditions;
  const milestoneLabel = (label: string) => {
    const name = label.replace(/^\d+\.\s*/, "");
    const titles: Record<string, [string, string]> = {
      advance: ["Booking advance", "बुकिंग अग्रिम"],
      material: ["Material", "सामग्री"],
      installation: ["Installation", "स्थापना"],
      commissioning: ["Commissioning", "सिस्टम चालू करना"],
    };
    return titles[name] ? t(...titles[name]) : name;
  };

  const sheets: Sheet[] = [
    {
      id: "cover",
      label: t("Rooftop solar proposal", "रूफटॉप सोलर प्रस्ताव"),
      body: <>
        <div className={styles.coverBrand}>
          {coverBrand.showLogo && coverBrand.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- capture uses the original asset
            <img alt={brand} src={coverBrand.logoUrl} />
          ) : null}
          {coverBrand.showName || !coverBrand.logoUrl ? <span>{coverBrand.installerName || brand}</span> : null}
        </div>
        <p className={styles.eyebrow}>{t("Residential solar proposal", "घर के लिए सोलर प्रस्ताव")}</p>
        <h1>{t("Solar for your home.", "आपके घर के लिए सोलर।")}</h1>
        <div className={styles.coverMeta}>
          <div><span>{t("Prepared for", "इनके लिए")}</span><strong>{customer}</strong>{location && <p>{location}</p>}</div>
          {issued && <div><span>{t("Issued", "जारी करने की तारीख")}</span><p>{issued}</p></div>}
        </div>
        <figure className={styles.coverPhoto}>
          {/* eslint-disable-next-line @next/next/no-img-element -- same image in web and PDF */}
          <img src="/assets/proposals/atelier-cover-morning.webp" width={1774} height={887}
            alt={t("Elevated solar panels above a planted terrace at an Indian home.", "भारतीय घर की छत पर बगीचे के ऊपर लगे सोलर पैनल।")} />
          <figcaption>{t("Illustrative rooftop concept", "छत की उदाहरण तस्वीर")}</figcaption>
        </figure>
        <div className={styles.statGrid}>
          <div><span>{t("Proposed panel capacity", "पैनलों की प्रस्तावित क्षमता")}</span><strong>{dcLabel}</strong></div>
          <div><span>{t("Estimated annual generation", "अनुमानित सालाना उत्पादन")}</span><strong>{annualGeneration > 0 ? `${num(annualGeneration)} kWh` : "—"}</strong></div>
          <div><span>{t("Quoted system price", "सिस्टम की कोटेशन राशि")}</span><strong>{quote.grossInr > 0 ? formatInr(quote.grossInr) : "—"}</strong></div>
        </div>
      </>,
    },
    {
      id: "engineering",
      label: t("Roof & system design", "छत और सिस्टम डिज़ाइन"),
      title: t("What goes on your roof", "आपकी छत पर क्या लगेगा"),
      body: <>
        <div className={styles.roof}>
          <Ruler size={25} aria-hidden />
          <div>
            <span>{t("Estimated roof space required", "छत पर अनुमानित ज़रूरी जगह")}</span>
            <strong>{roofSqFt && roofSqFt > 0 ? `≈ ${num(roofSqFt)} sq ft` : pending}</strong>
            <p>{panelSqFt && allowance
              ? t(`About ${num(panelSqFt)} sq ft of panel surface, plus a ${allowance}% planning allowance.`, `पैनलों का सतही क्षेत्र लगभग ${num(panelSqFt)} वर्ग फुट है। योजना के लिए ${allowance}% अतिरिक्त रखा गया है।`)
              : t("The estimate depends on the selected panel dimensions and quantity.", "अनुमान चुने हुए पैनल के माप और संख्या पर निर्भर है।")}</p>
          </div>
        </div>
        <div className={styles.systemFlow}>
          <div><Sun aria-hidden /><strong>{moduleCount && moduleProfile ? `${num(moduleCount)} × ${num(moduleProfile.watt)} Wp` : pending}</strong>
            <span>{t("Panels produce DC electricity", "पैनल DC बिजली बनाते हैं")}</span></div>
          <ArrowRight className={styles.arrow} aria-hidden />
          <div><Cable aria-hidden /><strong>{acLabel} AC</strong><span>{t("Inverter converts DC to AC", "इन्वर्टर DC को AC में बदलता है")}</span></div>
          <ArrowRight className={styles.arrow} aria-hidden />
          <div><House aria-hidden /><strong>{t("Home supply", "घर की सप्लाई")}</strong><span>{t("Uses the converted power", "बनी हुई AC बिजली का उपयोग")}</span></div>
        </div>
        <Details rows={[
          [t("Panel design basis", "डिज़ाइन में चुना पैनल"), skuLabel(moduleProfile)],
          ...(dimensions ? [[t("Size of one panel", "एक पैनल का माप"), dimensions] as [string, string]] : []),
          [t("Inverter design basis", "डिज़ाइन में चुना इन्वर्टर"), skuLabel(inverter)],
          [t("Panel groups (strings)", "पैनलों के समूह (स्ट्रिंग)"), stringPlan],
        ]} />
        <p className={styles.note}>{t("A string is a group of panels wired in series to the inverter.", "स्ट्रिंग में पैनल एक के बाद एक तार से जुड़ते हैं और इन्वर्टर तक जाते हैं।")}</p>
        <div className={styles.callout}>
          <h3>{verified ? t("Sizing based on verified datasheets", "सत्यापित डेटाशीट पर आधारित साइज़िंग")
            : design?.status === "invalid" ? t("Equipment selection needs revision", "उपकरण चयन बदलना होगा") : t("Equipment confirmation pending", "उपकरण की पुष्टि बाकी")}</h3>
          {design?.status === "indicative" && <p>{t("Dimensions and the wiring plan may change when the final models are confirmed.", "अंतिम मॉडल तय होने पर माप और वायरिंग की योजना बदल सकती है।")}</p>}
          <p>{t("The site survey confirms usable roof area, shade, obstacles, access paths, structure and final panel placement.", "साइट सर्वे में उपयोगी छत, छाया, रुकावटें, आने-जाने की जगह, ढाँचा और पैनलों की अंतिम स्थिति जाँची जाएगी।")}</p>
        </div>
        {validStringPlan && verified && <p className={styles.note}>
          {t("Calculated string voltage", "स्ट्रिंग वोल्टेज की गणना")} · {t("Maximum when cold", "ठंड में अधिकतम")} {num(design.maxStringVocColdV, 1)} V
          {" · "}{t("Min. hot operating voltage", "गर्मी में न्यूनतम ऑपरेटिंग वोल्टेज")} {num(design.minStringVmpHotV, 1)} V
        </p>}
        {design && <p className={styles.note}>{describeProposalSiteInputs(design, hi)}</p>}
      </>,
    },
    {
      id: "investment",
      label: t("Investment", "निवेश"),
      title: t("Your price and estimated savings", "आपकी लागत और अनुमानित बचत"),
      body: <>
        <div className={styles.moneyHero}>
          <span>{t("Quoted system price", "सिस्टम की कोटेशन राशि")}</span>
          <strong>{quote.grossInr > 0 ? formatInr(quote.grossInr) : pending}</strong>
        </div>
        {(quote.subsidyInr > 0 || quote.netInr !== quote.grossInr) && <Details rows={[
          ...(quote.subsidyInr > 0 ? [[t("Estimated subsidy", "अनुमानित सब्सिडी"), formatInr(quote.subsidyInr)] as [string, string]] : []),
          [t("Estimated net investment", "अनुमानित शुद्ध निवेश"), formatInr(quote.netInr)],
        ]} />}
        {quote.subsidyInr > 0 && <p className={styles.note}>{t("Subsidy depends on eligibility and approval. The payment schedule is listed separately.", "सब्सिडी पात्रता और मंज़ूरी पर निर्भर है। भुगतान का विवरण अलग पृष्ठ पर है।")}</p>}
        <div className={styles.statGrid}>
          <div><span>{t("Estimated yearly savings", "अनुमानित सालाना बचत")}</span><strong>{annualSaving > 0 ? formatInr(annualSaving) : "—"}</strong></div>
          <div><span>{t("Monthly average", "मासिक औसत")}</span><strong>{annualSaving > 0 ? formatInr(annualSaving / 12) : "—"}</strong></div>
          <div><span>{t("Estimated simple payback", "लागत वापस आने का अनुमान")}</span><strong>{quote.paybackYears > 0 ? t(`${num(quote.paybackYears, 1)} years`, `${num(quote.paybackYears, 1)} वर्ष`) : "—"}</strong></div>
        </div>
        <p className={styles.note}>{t("Generation and savings vary with season, shade, electricity use, tariffs and export credits. Monthly average is yearly savings divided by 12.", "उत्पादन और बचत मौसम, छाया, बिजली की खपत, दरों और ग्रिड में भेजी बिजली के क्रेडिट पर निर्भर हैं। मासिक औसत सालाना बचत का बारहवाँ हिस्सा है।")}</p>
        {config?.solar && <p className={styles.note}>{t(
          `Generation estimate uses the ${num(data.meta.systemKw, 2)} kWp sizing target in Proposal Builder. Installed DC capacity reflects the whole-panel count.`,
          `उत्पादन का अनुमान Proposal Builder के ${num(data.meta.systemKw, 2)} kWp लक्ष्य पर आधारित है। वास्तविक DC क्षमता में पूरे पैनलों की गिनती ली गई है।`
        )}</p>}
        {finance?.rows.length ? <div className={styles.block}>
          <h3>{t("Compare monthly instalments", "मासिक किस्तों की तुलना")}</h3>
          <p className={styles.loanBasis}>
            <span>{t("Loan amount", "ऋण राशि")} <strong>{formatInr(finance.principal)}</strong></span>
            <span>{t("Annual interest", "सालाना ब्याज")} <strong>{num(finance.rate, 2)}%</strong></span>
            <span>{t("Down payment", "डाउन पेमेंट")} <strong>{formatInr(finance.downPayment)}</strong></span>
          </p>
          <DataTable headers={[t("Term", "अवधि"), t("Monthly EMI", "मासिक किस्त"), t("Total interest", "कुल ब्याज"), t("Total repayment", "कुल ऋण भुगतान")]}
            rows={finance.rows.map((row) => [
              <Fragment key="term">{t(`${row.tenureYears} years`, `${row.tenureYears} वर्ष`)}{row.tenureYears === finance.selected && <small>{t("Selected term", "चुनी गई अवधि")}</small>}</Fragment>,
              formatInr(row.monthlyEmi),
              formatInr(row.totalInterest),
              formatInr(row.totalPayable),
            ])} />
          <p className={styles.note}>{t(
            "Illustrative reducing-balance estimate before any subsidy credit. Total repayment covers principal and interest. Confirm fees, APR and terms in the lender’s Key Facts Statement.",
            "सब्सिडी से पहले घटती शेष राशि पर आधारित अनुमान। कुल ऋण भुगतान में मूलधन और ब्याज शामिल हैं। शुल्क, APR और शर्तें ऋणदाता के Key Facts Statement में देखें।"
          )}</p>
        </div> : config?.financing?.enabled !== false && !finance && <div className={styles.block}>
          <h3>{t("Financing", "फाइनेंसिंग")}</h3>
          <p className={styles.note}>{t("Ask your installer for EMI options based on your preferred down payment and term.", "अपनी पसंद के डाउन पेमेंट और अवधि के अनुसार EMI विकल्प इंस्टॉलर से पूछें।")}</p>
        </div>}
      </>,
    },
  ];

  if (showBill) sheets.push({
    id: "bill",
    label: t("Bill inputs", "बिजली बिल के आँकड़े"),
    title: t("Your electricity use", "आपकी बिजली की खपत"),
    body: <>
      <DataTable headers={[
        t("Month", "माह"), t("Use (kWh)", "खपत (kWh)"), t("Energy charge", "ऊर्जा शुल्क"), t("Fixed charge", "स्थायी शुल्क"),
        t("Duty & other charges", "ड्यूटी व अन्य शुल्क"), t("Net bill", "शुद्ध बिल"),
      ]}
        rows={billRows.map((m) => [
          <Fragment key="month">{m.label}<small>{m.recordedTotal ? t("Recorded total", "दर्ज कुल") : t("Estimated total", "अनुमानित कुल")}</small></Fragment>,
          num(m.units, 2), billMoney(m.energyInr), billMoney(m.fixedInr),
          billMoney(atelierBillOtherCharges(m)), <strong key="net">{billMoney(m.netInr)}</strong>,
        ])}
        billTotals={[t("Total shown", "दिखाए गए माहों का कुल"), num(billTotals.units, 2), null, null, null, billMoney(billTotals.netInr)]} />
      <p className={styles.note}>{t(
        "Duty & other charges is the net bill less energy and fixed charges. It can include duty, FPPAS, credits and adjustments. Totals cover the months shown, including any estimates.",
        "ड्यूटी व अन्य शुल्क में शुद्ध बिल से ऊर्जा और स्थायी शुल्क घटाने के बाद की राशि है। इसमें ड्यूटी, FPPAS, क्रेडिट और समायोजन हो सकते हैं। कुल में दिखाए गए अनुमानित माह भी शामिल हैं।"
      )}</p>
    </>,
  });

  const perEquipmentPage = 8;
  for (let i = 0; i < Math.max(1, bom.length); i += perEquipmentPage) {
    sheets.push({
      id: `equipment-${i}`,
      label: t("Equipment & coverage", "उपकरण और वारंटी"),
      title: i ? t("Equipment continued", "अन्य उपकरण") : t("What’s included", "कोटेशन में क्या शामिल है"),
      body: <>
        {bom.length > 0 ? <DataTable headers={[t("Component & specification", "उपकरण और विवरण"), t("Quoted make", "प्रस्तावित ब्रांड"), t("Quoted warranty", "प्रस्तावित वारंटी")]}
          rows={bom.slice(i, i + perEquipmentPage).map((item) => [
            <><strong>{item.name}</strong>{item.spec && <small>{item.spec}</small>}</>,
            item.brand || pending,
            item.warranty && item.warranty !== "—" ? item.warranty : pending,
          ])} /> : <p className={styles.note}>{t("Equipment list pending.", "उपकरण सूची की पुष्टि बाकी है।")}</p>}
        <p className={styles.note}>{t("Coverage is subject to the final item and its written warranty terms.", "वारंटी अंतिम उपकरण और उसकी लिखित शर्तों के अनुसार होगी।")}</p>
      </>,
    });
  }

  if (comparison) sheets.push({
    id: "alternatives",
    label: t("Panel options", "पैनल विकल्प"),
    title: t("Alternative panel brands", "पैनल ब्रांड के विकल्प"),
    body: <>
      <DataTable headers={[t("Brand", "ब्रांड"), t("Catalog price", "कैटलॉग मूल्य")]} rows={
        [comparison.brandA, comparison.brandB].map((side) => [
          side.brandLabel,
          selection.proposalTrack === "dcr"
            ? side.dcrOk ? formatInr(side.dcrGrossInr) : pending
            : side.nonDcrOk ? formatInr(side.nonDcrGrossInr) : pending,
        ])
      } />
      <p className={styles.note}>{num(comparison.kw, 2)} kW · {selection.proposalTrack === "dcr" ? "DCR" : "Non-DCR"} · {t("Before subsidy", "सब्सिडी से पहले")}</p>
    </>,
  });

  sheets.push({
    id: "delivery",
    label: t("Delivery & payment", "स्थापना और भुगतान"),
    title: t("From survey to switch-on", "सर्वे से सिस्टम चालू होने तक"),
    body: <>
      <ol className={styles.steps}>{steps.map((step) => (
        <li key={step.num}><strong>{step.title}</strong><span>{step.description}</span></li>
      ))}</ol>
      {payments.length > 0 && <div className={styles.block}>
        <h3>{t("Payment schedule", "भुगतान के चरण")}</h3>
        <DataTable headers={[t("Milestone", "चरण"), t("Share", "प्रतिशत"), t("Amount", "राशि")]} rows={[
          ...payments.map((row) => [milestoneLabel(row.label), row.pctLabel, formatInr(row.amountInr)]),
          [t("Total scheduled", "कुल निर्धारित भुगतान"), "", formatInr(paymentTotal)],
        ]} />
      </div>}
      <div className={`${styles.block} ${styles.paymentDetails}`}>
        <h3>{t("Installer payment details", "इंस्टॉलर के भुगतान विवरण")}</h3>
        {hasBank ? <>
          <div className={styles.paymentChannels}>
            <Details rows={[
              [t("Account holder", "खाताधारक"), bank.accountName],
              [t("Account number", "खाता संख्या"), bank.accountNumber],
              ["IFSC", bank.ifsc],
              [t("Branch", "शाखा"), bank.branch],
              ["UPI", bank.upiId],
            ].filter(([, value]) => Boolean(value)) as [string, string][]} />
            {bank.paymentQrCodeUrl && <figure className={styles.paymentQr}>
              {/* eslint-disable-next-line @next/next/no-img-element -- saved payment QR, shared with A4 capture */}
              <img src={bank.paymentQrCodeUrl} width={104} height={104} alt={t("Installer payment QR code", "इंस्टॉलर का भुगतान QR कोड")} />
              <figcaption>{t("Payment QR", "भुगतान QR")}</figcaption>
            </figure>}
          </div>
          <p className={styles.note}>{t("Confirm the beneficiary against your invoice before transferring.", "भुगतान से पहले चालान से खाताधारक का नाम मिलाएँ।")}</p>
        </> : <p className={styles.note}>{t("Request the installer’s payment details with your invoice.", "भुगतान विवरण इंस्टॉलर के चालान के साथ माँगें।")}</p>}
      </div>
    </>,
  });
  sheets.push({
    id: "terms",
    label: t("Homeowner guide", "घर के मालिक के लिए जानकारी"),
    title: t("Before you decide", "फ़ैसला लेने से पहले"),
    body: <>
      {conditions.length > 0 && <div className={styles.block}><h3>{t("Proposal terms", "प्रस्ताव की शर्तें")}</h3>
        <ul className={styles.list}>{conditions.map((line) => <li key={line}>{line}</li>)}</ul></div>}
      {data.terms.documents.length > 0 && <div className={styles.block}><h3>{t("Documents to have ready", "ज़रूरी दस्तावेज़")}</h3>
        <ul className={styles.list}>{data.terms.documents.map((line) => <li key={line}>{line}</li>)}</ul></div>}
      {data.terms.amcScope.length > 0 && <div className={styles.block}>
        <h3>{t("Maintenance options", "रखरखाव के विकल्प")}</h3>
        <p>{data.terms.amcScope.join(" · ")}</p>
        <ul className={styles.list}>{data.terms.amcTerms.map((line) => <li key={line}>{line}</li>)}</ul>
      </div>}
      <div className={styles.block}>
        <h3>{t("Common questions", "अक्सर पूछे जाने वाले सवाल")}</h3>
        <dl className={styles.faq}>
          <div><dt>{t("Will I still get an electricity bill?", "क्या बिजली बिल फिर भी आएगा?")}</dt>
            <dd>{t("Yes. Grid usage, fixed charges and export credits depend on your utility’s billing rules.", "हाँ। ग्रिड से ली गई बिजली, स्थायी शुल्क और एक्सपोर्ट क्रेडिट बिजली कंपनी के नियमों पर निर्भर हैं।")}</dd></div>
          <div><dt>{t("What happens at night or in a power cut?", "रात में या बिजली जाने पर क्या होगा?")}</dt>
            <dd>{t("The panels generate in daylight. During a grid outage, backup depends on a compatible inverter, battery and backup design.", "पैनल दिन की रोशनी में बिजली बनाते हैं। बिजली जाने पर बैकअप के लिए उपयुक्त इन्वर्टर, बैटरी और बैकअप डिज़ाइन ज़रूरी है।")}</dd></div>
          <div><dt>{t("What should I review at handover?", "हैंडओवर में क्या देखना चाहिए?")}</dt>
            <dd>{t("Review the equipment list, warranty papers, safety test records, and how to track generation and request support.", "उपकरण सूची, वारंटी, सुरक्षा जाँच के रिकॉर्ड और उत्पादन व सपोर्ट देखने का तरीका समझें।")}</dd></div>
        </dl>
      </div>
    </>,
  });
  sheets.push({
    id: "closing",
    label: t("Next step", "अगला कदम"),
    title: t("Let’s plan your roof", "अपनी छत की योजना बनाएँ"),
    body: <>
      <figure className={`${styles.coverPhoto} ${styles.closingPhoto}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- same image in web and PDF */}
        <img src="/assets/proposals/atelier-closing-blue-hour.webp" width={1774} height={887}
          alt={t("An Indian family enjoys a warmly lit rooftop terrace at night beneath the solar canopy.", "सोलर पैनलों की छत के नीचे रोशनी में समय बिताता परिवार।")} />
        <figcaption>{t("Illustrative terrace at night", "रात में छत की उदाहरण तस्वीर")}</figcaption>
      </figure>
      <div className={styles.callout}>
        <h3>{t("Next step: rooftop survey", "अगला कदम: छत का सर्वे")}</h3>
        <p>{t("Contact your installer to arrange a visit and confirm the layout and quote.", "साइट विज़िट तय करने और लेआउट व कोटेशन की पुष्टि के लिए इंस्टॉलर से संपर्क करें।")}</p>
        {closingBrand.showName && <strong>{closingBrand.installerName}</strong>}
        {data.closing.contactPerson && <p>{data.closing.contactPerson}</p>}
        {data.closing.contactLine && <p>{data.closing.contactLine}</p>}
      </div>
    </>,
  });

  async function download() {
    if (!root.current || pdfBusy) return;
    setPdfBusy(true);
    setPdfError(false);
    try {
      const file = await buildAtelierProposalPdf({ root: root.current, customerName: customer, presetId: "residential_premium_luxe" });
      await downloadPdfFile(file);
    } catch (error) {
      console.error("[atelier] PDF export failed", error);
      setPdfError(true);
    } finally {
      setPdfBusy(false);
    }
  }

  return (
    <div ref={root} data-atelier-root data-proposal-preset="residential_premium_luxe"
      data-proposal-live="true" className={styles.document} lang={hi ? "hi" : "en"}>
      <style>{`@page atelier-sheet { size: A4; margin: 0; }`}</style>
      <div className={styles.toolbar} data-atelier-print-bar>
        <span>Atelier</span>
        <div role="group" aria-label={t("Document language", "प्रस्ताव की भाषा")}>
          <button type="button" aria-pressed={!hi} onClick={() => setHi(false)}>EN</button>
          <button type="button" aria-pressed={hi} onClick={() => setHi(true)}>हिंदी</button>
          <button type="button" disabled={pdfBusy} onClick={download}>
            {pdfBusy ? t("Preparing PDF…", "PDF बन रहा है…") : t("Download PDF", "PDF डाउनलोड")}
          </button>
        </div>
      </div>
      {pdfError && <p role="alert" className={styles.exportError}>{t("PDF export failed. Try again.", "PDF नहीं बन पाया। दोबारा कोशिश करें।")}</p>}
      {sheets.map((sheet, i) => (
        <section key={sheet.id} data-atelier-sheet={sheet.id}
          className={`${styles.sheet}${i === 0 ? ` ${styles.cover}` : ""}`} aria-label={sheet.label}>
          <div className={styles.content}>
            {sheet.title && <header className={styles.heading}>
              <p className={styles.eyebrow}>{sheet.label}</p>
              <h2>{sheet.title}</h2>
            </header>}
            {sheet.body}
          </div>
          <footer className={styles.folio}>
            <span>{footerBrand.showName ? footerBrand.installerName : sheet.label}</span>
            <span>{String(i + 1).padStart(2, "0")} / {String(sheets.length).padStart(2, "0")}</span>
          </footer>
        </section>
      ))}
    </div>
  );
}

export default AtelierRenderer;
