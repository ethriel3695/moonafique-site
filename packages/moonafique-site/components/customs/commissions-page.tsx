import Link from "next/link";
import { ArrowLeft, ArrowRight, ChevronDown, Sparkles } from "lucide-react";
import { CustomRequestForm } from "./request-form";

const options = [
  { title: "Custom 3D print", price: "From $35", detail: "One small print from a ready-to-print file. We quote modeling, multicolor work and finishing separately." },
  { title: "Replica", price: "By quote", detail: "Have an object you’d like us to recreate? Send a photo or measurements. We’ll let you know what we can reproduce and quote the modeling and printing together." },
  { title: "Original pet portrait ACEO", size: "2.5 × 3.5 in.", price: "From $55", detail: "One pet, head and shoulders, with a simple background. You get the original art card, not a reproduction." },
  { title: "Original pet portrait", size: "5 × 7 in.", price: "From $125", detail: "One pet on a larger original artwork, with more room for detail and a simple background." },
  { title: "Custom-color 3D pet print", price: "From $95", detail: "Choose a model style from our available designs. We use your photos to color the model before printing so the colors and markings are part of the print. The starting price is for one pet with simple markings. A new sculpt isn’t included." },
  { title: "Custom hand-painted Grimm", price: "From $95", detail: "One standard-size Grimm hand-painted just for you. We quote larger figures, intricate designs and extras separately." },
  { title: "Custom hand-painted Grimm face", price: "From $30", detail: "One hand-painted swap-in face. Tell us which Grimm collection you have so we can check the fit. Figure not included." },
] as const;

type CommissionsPageProps = { sandbox?: boolean };

export function CommissionsPage({ sandbox }: CommissionsPageProps) {
  return (
    <div className="bg-[#f8f5fb] text-[#30263b]">
      <div className="mx-auto max-w-6xl px-5 py-9 sm:px-8 lg:py-14">
        <Link href="/#showcase" className="mb-8 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#4c326d] hover:underline">
          <ArrowLeft className="size-4" aria-hidden="true" />Back to our creations
        </Link>
        {sandbox && <p role="note" className="mb-8 rounded-xl bg-amber-100 p-4 text-sm text-amber-950">Test site. Requests here go to a separate test queue.</p>}
        <header className="mb-10 max-w-3xl">
          <p className="mb-4 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-[#704a91]"><Sparkles className="size-4" aria-hidden="true" />Made at Moonafique</p>
          <h1 className="font-display text-4xl leading-tight sm:text-5xl">Commissions</h1>
          <p className="mt-5 max-w-2xl text-lg leading-8 text-[#665b70]">Have something in mind? From an original portrait of your pet to a Grimm painted just for you, here’s what we can make together.</p>
          <div className="mt-6 flex flex-wrap items-center gap-4">
            <p className="w-fit rounded-full bg-[#eee4f4] px-4 py-2 text-sm font-bold text-[#4c326d]">
              Waitlist Now Open
            </p>
            <a href="#request" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#4c326d] underline underline-offset-4">Go to request form <ArrowRight className="size-4" aria-hidden="true" /></a>
          </div>
        </header>
        <div className="grid items-start gap-10 lg:grid-cols-[1fr_1.05fr] lg:gap-14">
          <section aria-labelledby="commission-options">
            <h2 id="commission-options" className="font-display text-2xl sm:text-3xl">What we can make</h2>
            <p className="mt-2 text-sm leading-6 text-[#665b70]">Starting prices are in USD, before shipping and tax. Open any option to see what’s included.</p>
            <div className="mt-5 divide-y divide-[#4c326d]/15 rounded-2xl border border-[#4c326d]/15 bg-white">
              {options.map((option) => (
                <details key={option.title + ("size" in option ? option.size : "")} className="group">
                  <summary className="grid min-h-14 cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 rounded-lg px-4 py-3 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#4c326d] [&::-webkit-details-marker]:hidden sm:px-5">
                    <span>{option.title}{"size" in option && <span className="mt-0.5 block text-xs font-normal text-[#665b70]">{option.size}</span>}</span>
                    <span className="whitespace-nowrap text-[#4c326d]">{option.price}</span>
                    <ChevronDown className="size-4 text-[#704a91] transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
                  </summary>
                  <p className="px-4 pb-4 text-sm leading-6 text-[#665b70] sm:px-5">{option.detail}</p>
                </details>
              ))}
            </div>
          </section>
          <section id="request" className="scroll-mt-28" aria-labelledby="commission-request">
            <h2 id="commission-request" className="font-display text-2xl sm:text-3xl">Request a commission</h2>
            <div className="my-5 rounded-2xl border border-[#4c326d]/15 bg-[#f1e8f7] p-5 text-sm leading-7">
              <p className="font-semibold">We take up to a certain number of active commissions at a time.</p>
              <p className="mt-2">Please use this form for every request, even if we’ve already talked about your idea. It keeps your details and reference photos together.</p>
              <p className="mt-2">We review every request. Sending the form doesn’t place an order or reserve a spot. If we can take on your project, we’ll confirm the details, price and timing with you before we begin.</p>
              <p className="mt-2">We reserve the right to refuse your commission for any reason. (i.e., if we are uncomfortable with the subject or do not think we are the right artist for the task). If we end up denying the request and know someone who can fulfill the order, we can provide a referral.</p>
            </div>
            <CustomRequestForm />
          </section>
        </div>
      </div>
    </div>
  );
}
