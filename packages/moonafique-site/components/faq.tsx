'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { shopShipping } from '@/lib/shop-shipping';

const faqs = [
  {
    question: 'What materials do you use for your 3D prints?',
    paragraphs: [
      'We print most of our pieces with PLA or PETG. If you spot a Grimm on one of our shows and want to know which filament we used, ask us!',
    ],
  },
  {
    question: 'How long does shipping take?',
    paragraphs: ['If we have your piece ready, we can pack it right away. If we’re printing it for you, it takes a little longer.'],
    bullets: [
      'In-stock pieces typically ship within 1 to 2 business days.',
      `Standard shipping is estimated at ${shopShipping.standard.estimate} after we send your package.`,
      `Express shipping is estimated at ${shopShipping.express.estimate} after we send your package.`,
    ],
  },
  {
    question: 'Do you offer custom designs?',
    paragraphs: [
      'Yes! Tell us what you have in mind. A sketch or a photo helps, even if you’re still figuring it out.',
      'Let us know how big you’d like it and which colors you’re thinking of. We’ll talk through what we can make.',
    ],
  },
  {
    question: 'What is your return policy?',
    paragraphs: [
      'We accept returns within 14 days of delivery for items that are unused and in their original packaging.',
      'Custom orders and made-to-order pieces are not eligible for returns unless they arrive damaged or defective. Reach out as soon as possible so we can help.',
    ],
  },
  {
    question: 'How do I care for my 3D printed items?',
    paragraphs: [
      'Keep your piece away from high heat, avoid long stretches of direct sunlight, and clean it gently with a soft dry cloth. Handle delicate parts carefully.',
    ],
  },
];

export function FAQ() {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  const toggleFAQ = (index: number) => {
    setOpenIndex(openIndex === index ? null : index);
  };

  return (
    <section className="w-full py-20">
      <div className="mx-auto max-w-screen-xl px-4">
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-sm font-semibold uppercase tracking-[0.26em] text-primary">
            Good to know
          </p>
          <h2 className="mt-4 text-4xl sm:text-5xl">
            Questions about our 3D prints
          </h2>
        </div>
        <div className="mx-auto mt-12 max-w-3xl space-y-4">
          {faqs.map((faq, index) => (
            <div
              key={index}
              className="overflow-hidden rounded-[1.5rem] border border-border/70 bg-background/90 shadow-soft"
            >
              <button
                type="button"
                aria-expanded={openIndex === index}
                aria-controls={`faq-answer-${index}`}
                className="flex w-full items-center justify-between gap-6 rounded-[1.5rem] px-5 py-5 text-left hover:bg-surface/80 focus-visible:-outline-offset-4 focus-visible:outline-primary"
                onClick={() => toggleFAQ(index)}
              >
                <span className="text-lg font-semibold text-foreground">
                  {faq.question}
                </span>
                <ChevronDown
                  aria-hidden="true"
                  className={`h-5 w-5 shrink-0 text-muted-foreground motion-safe:transition-transform ${
                    openIndex === index ? 'rotate-180' : ''
                  }`}
                />
              </button>
                <div id={`faq-answer-${index}`} hidden={openIndex !== index} className="border-t border-border/70 bg-surface/60 px-5 py-5">
                  <div className="space-y-4 text-base leading-7 text-muted-foreground">
                    {faq.paragraphs.map((paragraph) => (
                      <p key={paragraph}>{paragraph}</p>
                    ))}
                    {faq.bullets && (
                      <ul className="list-disc space-y-2 pl-5 text-foreground/80 marker:text-primary">
                        {faq.bullets.map((bullet) => (
                          <li key={bullet}>{bullet}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
