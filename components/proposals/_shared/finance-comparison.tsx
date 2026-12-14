import type { ProposalData } from "@/lib/proposal-data";
import { formatInr } from "./formatters";

export function FinanceComparison({ finance, isHi = false, lender, showRepayment = false }: {
  finance: ProposalData["economics"]["financing"];
  isHi?: boolean;
  lender?: string;
  showRepayment?: boolean;
}) {
  if (!finance?.rows.length) return null;
  return (
    <div aria-label={isHi ? "EMI विकल्प" : "Loan and EMI options"}
      className="my-2 break-inside-avoid rounded-md border border-slate-200 bg-white px-3 py-2 text-xs leading-snug text-slate-900">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="m-0 font-bold">
          {isHi ? "EMI विकल्प" : "Loan and EMI options"}{lender ? ` · ${lender}` : ""}
        </h3>
        <p className="m-0">
          <strong>{finance.interestRatePct}% {isHi ? "वार्षिक" : "p.a."}</strong>
          {" · "}{isHi ? "ऋण राशि" : "Loan"} {formatInr(finance.principal)}
          {finance.beforeSubsidy && (isHi ? " (सब्सिडी से पहले)" : " (before subsidy)")}
        </p>
      </div>
      <table className="w-full border-collapse text-left tabular-nums">
        <thead className="text-slate-600">
          <tr>
            <th scope="col" className="pb-0.5">{isHi ? "अवधि" : "Tenure"}</th>
            <th scope="col" className="pb-0.5 text-right">{isHi ? "मासिक EMI" : "Monthly EMI"}</th>
            <th scope="col" className="pb-0.5 text-right">{isHi ? "कुल ब्याज" : "Total interest"}</th>
            {showRepayment && <th scope="col" className="pb-0.5 text-right">{isHi ? "कुल भुगतान" : "Total repayment"}</th>}
          </tr>
        </thead>
        <tbody>{finance.rows.map((row) => (
          <tr key={row.tenureYears} className={row.tenureYears === finance.selectedTenureYears ? "bg-teal-50 font-semibold" : undefined}>
            <th scope="row" className="border-t border-slate-200 py-0.5 font-medium">{row.tenureYears} {isHi ? "वर्ष" : "years"}</th>
            <td className="border-t border-slate-200 py-0.5 text-right">{formatInr(row.monthlyEmi)}</td>
            <td className="border-t border-slate-200 py-0.5 text-right">{formatInr(row.totalInterest)}</td>
            {showRepayment && <td className="border-t border-slate-200 py-0.5 text-right">{formatInr(row.totalPayable)}</td>}
          </tr>
        ))}</tbody>
      </table>
      <p className="mb-0 mt-1 text-[10px] text-slate-600">
        {isHi ? "घटती शेष राशि पर आधारित अनुमान। बैंक के शुल्क अलग हैं।" : "Reducing-balance estimate. Lender fees are excluded."}
      </p>
    </div>
  );
}
