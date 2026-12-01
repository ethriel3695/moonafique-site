import { GrimmWorldsCollection } from "@/components/grimmunity/grimm-worlds";
import Link from "next/link";
import { CreationsShowcase } from "@/components/creations-showcase";
export const metadata = {
  title: "The creations showcase | Moonafique",
  description:
    "Explore finished Moonafique projects, Print Wars creations, and custom work.",
};
export default function CreationsPage() {
  return (
    <div className="pb-16">
      <div className="mx-auto max-w-screen-xl px-5 pt-10 sm:px-8">
        <Link
          href="/#showcase"
          className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4"
        >
          Back to our favorites
        </Link>
        <p className="mt-5 max-w-2xl text-lg leading-8 text-muted-foreground">
          We keep photos here even after a piece finds a home. If you’re looking for something you can take home today, visit <Link className="font-semibold text-primary underline" href="/#shop">our shop</Link>.
        </p>
      </div>
      <CreationsShowcase headingLevel={1} />
      <div className="mx-auto max-w-screen-xl px-4 sm:px-6 lg:px-8"><GrimmWorldsCollection /></div>
    </div>
  );
}
