import type { EquipmentEngineeringSnapshot } from "@/lib/equipment-engineering";

export function EngineeringExplainer({ design }: { design: EquipmentEngineeringSnapshot }) {
  return <div className="my-3 rounded-xl border border-slate-200 bg-white p-4 text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
    <p className="text-sm font-bold">आपका solar system कैसे जुड़ेगा?</p>
    <div className="mt-3 grid grid-cols-3 gap-2">
      {[["पैनल क्षमता", `${design.actualDcKw.toFixed(2)} kWp DC`], ["Inverter क्षमता", `${design.inverter.ratedAcKw} kW AC`], ["कुल पैनल", `${design.moduleCount} × ${design.module.watt} W`]].map(([label,value]) => <div key={label} className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800"><p className="text-[10px] text-slate-500">{label}</p><p className="mt-1 text-xs font-bold sm:text-sm">{value}</p></div>)}
    </div>
    {design.mpptAssignments.length > 0 && <div className="mt-3 space-y-2">{design.mpptAssignments.map(assignment => <div key={assignment.mppt} className="flex items-center gap-3 text-xs"><span className="flex-1 rounded-lg border border-teal-200 bg-teal-50 p-2 font-semibold text-teal-900">{assignment.stringSizes.join(" + ")} पैनल</span><span aria-hidden>→</span><span className="rounded-lg border border-slate-200 px-3 py-2">MPPT {assignment.mppt}</span></div>)}</div>}
    <details className="mt-3 text-xs"><summary className="cursor-pointer py-2 font-semibold text-teal-700 dark:text-teal-300">DC, AC, String और MPPT का आसान अर्थ</summary><dl className="mt-2 space-y-2 leading-relaxed"><div><dt className="font-bold">DC / AC</dt><dd>पैनल DC बिजली बनाते हैं। Inverter उसे घर या grid के लिए AC बिजली में बदलता है। दोनों की capacity अलग हो सकती है।</dd></div><div><dt className="font-bold">String</dt><dd>एक के बाद एक जुड़े पैनलों का समूह। ऊपर हर input के सामने पैनलों की संख्या है।</dd></div><div><dt className="font-bold">MPPT</dt><dd>Inverter का हिस्सा जो पैनलों से उचित voltage और current पर बिजली लेता है। हर input की अपनी सीमा होती है।</dd></div></dl></details>
    <p className="mt-2 text-[11px] leading-relaxed text-slate-500">यह चुने गए data पर आधारित योजना है। Datasheet और site की जाँच बाकी हो तो installation से पहले उसकी पुष्टि करें।</p>
  </div>;
}
