import { proposalInverterPhase, type EquipmentEngineeringSnapshot } from "@/lib/equipment-engineering";

export function describeProposalInverter(design: EquipmentEngineeringSnapshot | undefined, fallbackKw: number, hi = false) {
  const phase = proposalInverterPhase(design?.inverter.ratedAcKw ?? fallbackKw, design?.inverter.phase);
  const phaseLabel = phase === "three_phase" ? (hi ? "तीन फेज़" : "Three-phase")
    : phase === "single_phase" ? (hi ? "सिंगल फेज़" : "Single-phase") : undefined;
  const rating = design?.inverter.ratedAcKw ?? fallbackKw;
  const verifiedModel = design?.inverter.verification === "verified";
  return [
    rating > 0 ? `${rating} kW AC` : undefined, phaseLabel,
    verifiedModel ? `${design.inverter.mpptCount} MPPT` : (hi ? "मॉडल की पुष्टि बाकी" : "Model confirmation pending"),
  ].filter(Boolean).join(" · ");
}

export function describeProposalStrings(design: EquipmentEngineeringSnapshot | undefined, hi = false) {
  if (design?.status === "invalid") return hi ? "उपकरण संयोजन की जाँच बाकी" : "Equipment pairing requires review";
  if (!design?.mpptAssignments?.length) return hi ? "स्ट्रिंग डिज़ाइन की पुष्टि बाकी" : "String design pending";
  const inputs = design.mpptAssignments.slice(0, 4).map(({ mppt, stringSizes }) => `MPPT ${mppt}: ${stringSizes.join(" + ")}`).join(" · ");
  const remaining = design.mpptAssignments.length - 4;
  const basis = design.status === "indicative" ? (hi ? "प्रारंभिक · " : "Indicative · ")
    : design.site && (!design.site.temperaturesFromSite || design.site.rearCurrentConfirmationPending)
      ? (hi ? "प्लानिंग · " : "Planning · ") : "";
  return `${basis}${design.stringCount} ${hi ? "स्ट्रिंग" : design.stringCount === 1 ? "string" : "strings"} · ${inputs}${remaining > 0 ? ` · +${remaining} MPPT` : ""}`;
}

export function describeProposalSiteInputs(design: EquipmentEngineeringSnapshot, hi = false) {
  const { site, designCellTemperatures } = design;
  const gain = site?.inputs.rearCurrentGainPct;
  const area = site?.inputs.usableRoofAreaSqFt;
  return [
    designCellTemperatures && `${designCellTemperatures.minC}°C / ${designCellTemperatures.maxC}°C · ${
      site?.temperaturesFromSite ? (hi ? "साइट के सेल तापमान" : "Site cell temperatures")
        : (hi ? "अनुमानित सेल तापमान" : "Assumed cell temperatures")
    }`,
    gain != null ? `${hi ? "रियर करंट" : "Rear current"} +${gain}%`
      : site?.rearCurrentConfirmationPending ? (hi ? "रियर करंट की पुष्टि बाकी" : "Rear current pending") : undefined,
    area != null && `${hi ? "उपयोगी छत" : "Usable roof"} ${area.toLocaleString("en-IN")} sq ft${
      site?.roofAreaCheck === "below_estimate" ? (hi ? " · अनुमान से कम" : " · below planning estimate") : ""
    }`,
  ].filter(Boolean).join(" · ");
}
