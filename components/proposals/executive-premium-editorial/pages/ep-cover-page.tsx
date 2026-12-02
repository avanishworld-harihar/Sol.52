"use client";

import { EpLuxuryPage } from "@/components/proposals/executive-premium-editorial/primitives/ep-luxury-page";
import { useEpGoldenLang } from "@/components/proposals/executive-premium-editorial/ep-golden-lang-context";
import { fmtInrSpaced, formatEditorialTitleCase } from "@/lib/executive-premium-editorial/format";
import type { ExecutivePremiumEditorialModel } from "@/lib/executive-premium-editorial/types";

type Props = {
  data: Pick<
    ExecutivePremiumEditorialModel,
    "brand_display" | "brand_logo_url" | "customer_name" | "location_line" | "asset_profile_line"
  >;
  annualUnits: number;
  investment: number;
};

export function EpCoverPage({ data, annualUnits, investment }: Props) {
  const { copy, lang } = useEpGoldenLang();
  const hi = lang === "hi";
  const logoUrl = data.brand_logo_url?.trim();
  const customerName = formatEditorialTitleCase(data.customer_name);
  const locationLine = formatEditorialTitleCase(data.location_line);

  return (
    <EpLuxuryPage cover>
      <div className="ep-gl-cover-inner">
        <div className="ep-gl-cover-hero">
          {logoUrl ? (
            <div className="ep-gl-cover-brand-lockup">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={logoUrl} alt={data.brand_display || "Company logo"} className="ep-gl-cover-logo" />
            </div>
          ) : null}

          <h1 className="ep-gl-cover-title">{hi ? "आपके घर का सोलर प्लान" : "A solar plan for your home"}</h1>
          <div className="ep-gl-cover-divider" aria-hidden />

          <div className="ep-gl-cover-client-block">
            <p className="ep-gl-prepared-for">{copy.cover.preparedFor}</p>
            <p className="ep-gl-client-name">{customerName}</p>
          </div>
        </div>

        <figure className="ep-gl-cover-photo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/assets/golden/solar-terrace-garden-south.webp"
            alt={hi
              ? "भारतीय घर के टैरेस गार्डन में दक्षिणमुखी सोलर पैनलों के नीचे सोफ़े पर बैठा एक जोड़ा"
              : "A couple on a sofa in an Indian rooftop garden beneath a single-slope, south-facing solar array"}
            width={1536}
            height={1024}
            fetchPriority="high"
          />
          <figcaption>{hi ? "दक्षिणमुखी सोलर टैरेस का कॉन्सेप्ट" : "South-facing rooftop concept"}</figcaption>
        </figure>

        <div className="ep-gl-cover-meta-grid">
          <div className="ep-gl-cover-meta-item">
            <p className="ep-gl-label-upper">{copy.cover.estateLocation}</p>
            <p className="ep-gl-cover-location">{locationLine}</p>
          </div>
          <div className="ep-gl-cover-meta-item">
            <p className="ep-gl-label-upper">{copy.cover.assetProfile}</p>
            <p className="ep-gl-cover-asset-profile">{data.asset_profile_line}</p>
          </div>
          {annualUnits > 0 && <div className="ep-gl-cover-meta-item">
            <p className="ep-gl-label-upper">{hi ? "अनुमानित वार्षिक उत्पादन" : "Estimated annual production"}</p>
            <p className="ep-gl-cover-asset-profile">{Math.round(annualUnits).toLocaleString("en-IN")} kWh</p>
          </div>}
          {investment > 0 && <div className="ep-gl-cover-meta-item">
            <p className="ep-gl-label-upper">{hi ? "अनुमानित शुद्ध निवेश" : "Estimated net investment"}</p>
            <p className="ep-gl-cover-asset-profile">{fmtInrSpaced(investment)}</p>
          </div>}
        </div>
      </div>
    </EpLuxuryPage>
  );
}
