import Image from "next/image";
import { ArrowUpRight, PackageCheck, Star, Waves } from "lucide-react";
import { whatnotUrl } from "@/lib/site-content";
import styles from "./whatnot-reviews.module.css";

// Selected from Moonafique’s public Whatnot reviews. Keep the buyer’s wording and calendar date.
const fiveStarReviews = [
  { date: "2026-11-18", text: "Everything was packaged with care and shipped quickly.", excerpt: true, style: styles.apricot },
  { date: "2026-11-17", text: "Beautiful ATC thank you!", stamp: "/showcase/jess-aceo-woodland-lights.jpg", style: styles.lilac },
  { date: "2026-11-14", text: "love love love my new yule! obsessed with these so cute!! tysm!", stamp: "/showcase/yule-grimms-cleaned.png", style: styles.mint },
];
const reviewDate = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });

export function WhatnotReviews() {
  return (
    <section id="whatnot-reviews" aria-labelledby="whatnot-reviews-title" className={styles.section}>
      <div className="mx-auto max-w-screen-xl px-5 sm:px-8">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 sm:mb-12">
          <div>
            <h2 id="whatnot-reviews-title" className="text-4xl sm:text-5xl">What buyers <em className="text-primary">say</em></h2>
            <p className="mt-3 text-base text-muted-foreground sm:text-lg">See our reviews from Whatnot!</p>
          </div>
          <a href={`${whatnotUrl}/reviews`} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-primary/40 bg-background px-5 text-sm font-semibold text-primary hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4">
            Read all reviews on Whatnot <ArrowUpRight className="size-4" aria-hidden="true" />
          </a>
        </div>
        <ul className="grid gap-5 lg:grid-cols-3">
          {fiveStarReviews.map(review => (
            <li key={review.text} className={`${styles.postcard} ${review.style}`}>
              <div className="flex items-center justify-between gap-3">
                <span role="img" aria-label="5 out of 5 stars" className={styles.stars}>
                  {[1, 2, 3, 4, 5].map(star => <Star key={star} aria-hidden="true" className="size-4 fill-current" />)}
                </span>
                <div aria-hidden="true" className={styles.postage}>
                  <Waves className={styles.postmark} strokeWidth={1.2} />
                  <div className={styles.stamp}>
                    {review.stamp
                      ? <Image src={review.stamp} alt="" width={64} height={72} sizes="64px" className={styles.photo} />
                      : <PackageCheck className={styles.parcel} strokeWidth={1.25} />}
                  </div>
                </div>
              </div>
              <blockquote className={styles.quote}>“{review.text}”</blockquote>
              <p className={styles.date}>
                <time dateTime={review.date}>{reviewDate.format(new Date(review.date))}</time>
                {review.excerpt && " · Excerpt"}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
