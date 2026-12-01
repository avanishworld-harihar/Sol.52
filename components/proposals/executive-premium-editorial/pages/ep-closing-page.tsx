"use client";

import { EpLuxuryPage } from "@/components/proposals/executive-premium-editorial/primitives/ep-luxury-page";
import { useEpGoldenLang } from "@/components/proposals/executive-premium-editorial/ep-golden-lang-context";
import type { EditorialClosingModel } from "@/lib/executive-premium-editorial/types";
import { fmtInr } from "@/lib/executive-premium-editorial/format";

type Props = {
  data: EditorialClosingModel;
  showLogo?: boolean;
  showName?: boolean;
  logoUrl?: string;
};

export function EpClosingPage({ data, showLogo = false, showName = true, logoUrl }: Props) {
  const { copy, lang } = useEpGoldenLang();
  const hi = lang === "hi";
  const units = Math.round(data.annual_units).toLocaleString("en-IN");
  const companyName = showName ? data.installer_name?.trim() : undefined;
  const logo = showLogo ? logoUrl?.trim() || undefined : undefined;
  const salesName = data.contact_person?.trim() || undefined;
  const salesRole =
    data.contact_person_designation?.trim() || copy.closing.salesRep;

  return (
    <EpLuxuryPage className="ep-gl-closing-page" hideFooterBrand>
      <div className="ep-gl-closing-accent" aria-hidden />

      <div className="ep-gl-closing-hero">
        <p className="ep-gl-closing-eyebrow">{copy.closing.congrats(data.customer_name || undefined)}</p>
        <h1 className="ep-gl-closing-title">{hi ? "आपके सोलर प्रोजेक्ट का अगला कदम" : "The next step for your solar project"}</h1>

        <div className="ep-gl-closing-highlights">
          <div className="ep-gl-closing-highlight">
            <span className="ep-gl-closing-highlight-value">{units}</span>
            <span className="ep-gl-closing-highlight-label">{hi ? "अनुमानित वार्षिक यूनिट" : "Estimated units per year"}</span>
          </div>

          <div className="ep-gl-closing-highlight ep-gl-closing-highlight--wealth">
            <span className="ep-gl-closing-wealth-kicker">{hi ? "25 वर्षों का अनुमानित शुद्ध लाभ" : "Estimated net benefit over 25 years"}</span>
            <span className="ep-gl-closing-highlight-value ep-gl-closing-wealth-value">
              ₹{fmtInr(data.lifetime_wealth_inr)}
            </span>
          </div>
        </div>
      </div>

      <div className="ep-gl-closing-cta">
        <div className="ep-gl-closing-contact">
          <p className="ep-gl-closing-block-title">{copy.closing.reserveInstall}</p>
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt={companyName || "Company logo"} className="ep-gl-closing-logo" />
          ) : null}
          {companyName ? <p className="ep-gl-closing-company">{companyName}</p> : null}
          {data.brand_tagline?.trim() && showName ? (
            <p className="ep-gl-closing-tagline">{data.brand_tagline.trim()}</p>
          ) : null}
          {data.contact_line?.trim() ? (
            <p className="ep-gl-closing-contact-line">{data.contact_line.trim()}</p>
          ) : null}
          {data.address?.trim() ? (
            <p className="ep-gl-closing-address">{data.address.trim()}</p>
          ) : null}
          {data.gst_number?.trim() ? (
            <p className="ep-gl-closing-gst">GSTIN {data.gst_number.trim()}</p>
          ) : null}
        </div>
        {data.qr_url ? (
          <div className="ep-gl-closing-qr">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={data.qr_url} alt="Contact / payment QR" className="ep-gl-closing-qr-img" />
            <span className="ep-gl-closing-qr-caption">{copy.closing.scanConnect}</span>
          </div>
        ) : null}
      </div>

      <div className="ep-gl-closing-signoff">
        <div className="ep-gl-closing-sign">
          <div className="ep-gl-closing-sign-line" aria-hidden />
          <p className="ep-gl-closing-sign-role">{salesRole}</p>
          <p className="ep-gl-closing-sign-sub">
            {salesName || copy.closing.nameSign}
          </p>
        </div>
        <div className="ep-gl-closing-sign">
          <div className="ep-gl-closing-sign-line" aria-hidden />
          <p className="ep-gl-closing-sign-role">{copy.closing.customerAccept}</p>
          <p className="ep-gl-closing-sign-sub">
            {(data.customer_name || "Signature")} &amp; {copy.closing.signDate.includes("तिथि") ? "तिथि" : "Date"}
          </p>
        </div>
      </div>
    </EpLuxuryPage>
  );
}
