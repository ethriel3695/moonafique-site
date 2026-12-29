import Link from "next/link";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { TeamSpotlight } from "@/components/about/team-spotlight";

export const metadata = {
  title: "Meet the family behind Moonafique",
  description: "Meet Jess, Reuben, Megan, Keyara, Eliza, Ethan, Sophia, Alex, and Ruby. See how our family makes Grimms, miniature worlds, and original art cards together.",
};
export default function AboutPage() {
  return <div className="mx-auto max-w-screen-xl px-5 py-12 sm:px-8 sm:py-16">
    <div className="grid items-center gap-10 lg:grid-cols-[1.1fr_0.9fr]">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.22em] text-primary">Meet the family behind Moonafique</p>
        <h1 className="mt-5 text-4xl leading-tight sm:text-6xl">A little imagination.<br />A whole lot of us.</h1>
        <p className="mt-6 text-lg leading-8 text-muted-foreground">Our family started with one used 3D printer. These days, some of us design, print, and paint Grimms. Others work in charcoal or take photographs for our tiny art cards. We all have a hand in Moonafique.</p>
        <p className="mt-4 text-lg leading-8 text-muted-foreground">Each of us picked what we wanted to share here. Choose a name below to meet the person behind the work.</p>
        <div className="mt-7 flex flex-wrap gap-3">
          <Button asChild><a href="#team">Meet the team</a></Button>
          <Button asChild variant="outline"><Link href="/customs">Discuss a custom idea</Link></Button>
        </div>
      </div>
      <figure className="rounded-[2rem] bg-surface p-5">
        <Image src="/showcase/devils-favorite-lyre-glow.jpg" alt="The Devil’s Favorite Lyre with glowing purple and blue details." width={664} height={1182} loading="eager" sizes="(min-width: 1024px) 500px, 90vw" className="max-h-72 w-full rounded-2xl object-contain sm:max-h-[420px]" />
        <figcaption className="mt-4 text-sm leading-6 text-muted-foreground">The Devil’s Favorite Lyre, created by Moonafique for October’s Print Wars.</figcaption>
      </figure>
    </div>
    <TeamSpotlight />
    <section className="rounded-3xl bg-secondary/50 p-7 sm:p-10" aria-labelledby="studio-work-title">
      <h2 id="studio-work-title" className="font-display text-3xl">From our table to yours</h2>
      <p className="mt-4 max-w-3xl text-lg leading-8 text-muted-foreground">We print, paint, check, and pack the pieces ourselves. If you’ve only seen our little art cards, take a look at the 38-inch carp we made. That one took up a bit more room.</p>
      <div className="mt-6 flex flex-wrap gap-3"><Button asChild><Link href="/creations">Explore our creations</Link></Button><Button asChild variant="outline"><Link href="/live-shows">Join a live show</Link></Button></div>
    </section>
  </div>;
}
