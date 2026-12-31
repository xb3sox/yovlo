import { pathsConfig } from "~/config/paths";
import { getLocale } from "~/lib/i18n";
import { getMetadata } from "~/lib/metadata";
import { LandingView } from "~/modules/marketing/analytics/landing-view";
import { Banner } from "~/modules/marketing/home/banner";
import { Faq } from "~/modules/marketing/home/faq";
import { Hero } from "~/modules/marketing/home/hero";
import s from "~/modules/marketing/home/home.module.css";
import { InkDefs } from "~/modules/marketing/home/ink";
import { Live } from "~/modules/marketing/home/live";
import { PricingSummary } from "~/modules/marketing/home/pricing-summary";
import { Privacy } from "~/modules/marketing/home/privacy";
import { Safety } from "~/modules/marketing/home/safety";
import { Voice } from "~/modules/marketing/home/voice";
import { Why } from "~/modules/marketing/home/why";
import { ProductJsonLd } from "~/modules/marketing/seo/product-json-ld";

export const generateMetadata = getMetadata({
  title: "marketing:home.seo.title",
  description: "marketing:product.description",
  path: pathsConfig.index,
});

export default async function HomePage() {
  return (
    <div className={s.page}>
      <InkDefs />
      <ProductJsonLd />
      <LandingView locale={await getLocale()} />
      <Hero />
      <Why />
      <Live />
      <Voice />
      <Safety />
      <Privacy />
      <PricingSummary />
      <Faq />
      <Banner />
    </div>
  );
}
