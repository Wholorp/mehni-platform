import { HeroSection } from "@/components/landing/hero"
import { FeaturesSection } from "@/components/landing/features"
import { HowItWorks } from "@/components/landing/how-it-works"
import { WhyUs } from "@/components/landing/why-us"
import { TrustSection } from "@/components/landing/trust"
import { PricingSection } from "@/components/landing/pricing"
import { FAQSection } from "@/components/landing/faq"
import { FinalCTA } from "@/components/landing/final-cta"
import { LandingNav } from "@/components/landing/nav"
import { LandingFooter } from "@/components/landing/footer"

export default function LandingPage() {
  return (
    <main className="min-h-screen bg-background overflow-x-hidden">
      <LandingNav />
      <HeroSection />
      <HowItWorks />
      <FeaturesSection />
      <WhyUs />
      <TrustSection />
      <PricingSection />
      <FAQSection />
      <FinalCTA />
      <LandingFooter />
    </main>
  )
}
