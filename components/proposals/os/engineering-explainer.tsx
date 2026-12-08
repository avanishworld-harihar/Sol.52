import type { EquipmentEngineeringSnapshot } from "@/lib/equipment-engineering";

export function EngineeringExplainer({ design }: { design: EquipmentEngineeringSnapshot }) {
  const hasPlan = design.mpptAssignments.length > 0;
  const needsSiteTemperatures = design.site?.temperaturesFromSite !== true;
  const outsideFullPowerRange = hasPlan && (
    (design.inverter.fullPowerMpptMinV != null && design.minStringVmpHotV < design.inverter.fullPowerMpptMinV) ||
    (design.inverter.fullPowerMpptMaxV != null &&
      Math.max(...design.stringSizes) * design.moduleVmpColdV > design.inverter.fullPowerMpptMaxV)
  );
  return <div className="my-3 rounded-xl border border-slate-200 bg-white p-4 text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
    <p className="text-sm font-bold">{hasPlan ? "आपके पैनल कैसे जुड़ेंगे?" : "आपके सिस्टम की क्षमता"}</p>
    <div className="mt-3 grid grid-cols-3 gap-2">
      {[["पैनल क्षमता", `${design.actualDcKw.toFixed(2)} kWp DC`], ["Inverter क्षमता", `${design.inverter.ratedAcKw} kW AC`], ["कुल पैनल", `${design.moduleCount} × ${design.module.watt} W`]].map(([label,value]) => <div key={label} className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800"><p className="text-[10px] text-slate-500">{label}</p><p className="mt-1 text-xs font-bold sm:text-sm">{value}</p></div>)}
    </div>
    {hasPlan && <div className="mt-3 space-y-2">
      <p className="text-xs leading-relaxed">{design.moduleCount} पैनल {design.stringCount} स्ट्रिंग में जुड़ेंगे। हर स्ट्रिंग एक के बाद एक जुड़े पैनलों का समूह है।</p>
      {design.mpptAssignments.map(({ mppt, stringSizes }) => (
        <div key={mppt} className="flex items-center gap-3 text-xs">
          <span className="flex-1 rounded-lg border border-teal-200 bg-teal-50 p-2 font-semibold text-teal-900">
            {stringSizes.map((size) => `${size} पैनल`).join(" + ")}
          </span>
          <span aria-hidden>→</span>
          <span className="rounded-lg border border-slate-200 px-3 py-2">इनपुट {mppt} (MPPT)</span>
        </div>
      ))}
    </div>}
    <details className="mt-3 text-xs"><summary className="cursor-pointer py-2 font-semibold text-teal-700 dark:text-teal-300">DC, AC, String और MPPT का आसान अर्थ</summary><dl className="mt-2 space-y-2 leading-relaxed"><div><dt className="font-bold">DC / AC</dt><dd>पैनल DC बिजली बनाते हैं। Inverter उसे घर या grid के लिए AC बिजली में बदलता है। दोनों की capacity अलग हो सकती है।</dd></div><div><dt className="font-bold">String</dt><dd>एक के बाद एक जुड़े पैनलों का समूह। ऊपर हर input के सामने पैनलों की संख्या है।</dd></div><div><dt className="font-bold">MPPT</dt><dd>Inverter का हिस्सा जो पैनलों से उचित voltage और current पर बिजली लेता है। हर input की अपनी सीमा होती है।</dd></div></dl></details>
    {needsSiteTemperatures && <p className="mt-2 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
      अभी अनुमानित तापमान इस्तेमाल हो रहा है। साइट की गर्मी और ठंड के आँकड़े मिलने पर वोल्टेज और पैनलों का जोड़ फिर जाँचें।
    </p>}
    {hasPlan && design.module.verification === "verified" && design.module.vmpTempCoeffPctC == null && <p className="mt-2 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
      डेटाशीट में तापमान से काम करने वाला वोल्टेज कितना बदलता है, इसकी सटीक दर नहीं दी गई है। अभी उसका अनुमान इस्तेमाल हुआ है।
    </p>}
    {outsideFullPowerRange && <p className="mt-2 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
      अनुमानित गर्मी या ठंड में इन्वर्टर की पूरी क्षमता मिलना मुश्किल हो सकता है। साइट के तापमान के साथ इसकी जाँच करें।
    </p>}
  </div>;
}
