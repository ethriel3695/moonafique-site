export default function QualityPolicyPage() {
  return (
    <div className="mx-auto max-w-screen-xl px-4 py-16">
      <div className="max-w-3xl mx-auto space-y-8">
        <h1 className="text-4xl font-bold tracking-tight">Quality Policy</h1>

        <section className="space-y-4">
          <h2 className="text-2xl font-semibold">How we check your print</h2>
          <p className="text-muted-foreground">
            Before we pack a print, we check its size, look over the finish, and make sure the layers hold together. Here’s what goes into that piece before it gets to you.
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-2xl font-semibold">The standards we follow</h2>
          <p className="text-muted-foreground">
            We follow these standards when we choose materials and make our prints.
          </p>
          <ul className="list-disc pl-6 space-y-2 text-muted-foreground">
            <li>ISO 9001:2015 Quality Management System</li>
            <li>Industry-standard 3D printing specifications</li>
            <li>Material safety and compliance standards</li>
            <li>Environmental sustainability guidelines</li>
          </ul>
        </section>

        <section className="space-y-4">
          <h2 className="text-2xl font-semibold">From model to finished piece</h2>
          <div className="space-y-4">
            <h3 className="text-xl font-medium">Before we print</h3>
            <ul className="list-disc pl-6 space-y-2 text-muted-foreground">
              <li>Check the material we’ll use</li>
              <li>Look for problems in the 3D model</li>
              <li>Adjust the printer settings for the piece</li>
              <li>Check the supports that hold it up as it prints</li>
            </ul>
          </div>

          <div className="space-y-4">
            <h3 className="text-xl font-medium">While the printer runs</h3>
            <ul className="list-disc pl-6 space-y-2 text-muted-foreground">
              <li>Keep an eye on the print as it grows</li>
              <li>Control the temperature and humidity</li>
              <li>Check that the layers stick together</li>
              <li>Look for flaws as the printer works</li>
            </ul>
          </div>

          <div className="space-y-4">
            <h3 className="text-xl font-medium">Once the piece comes off the printer</h3>
            <ul className="list-disc pl-6 space-y-2 text-muted-foreground">
              <li>Measure the piece against the model</li>
              <li>Look over the surface</li>
              <li>Test how well the piece holds together</li>
              <li>Give it a final check</li>
            </ul>
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-2xl font-semibold">The materials we use</h2>
          <p className="text-muted-foreground">
            We check our materials long before they reach the printer.
          </p>
          <ul className="list-disc pl-6 space-y-2 text-muted-foreground">
            <li>Review our suppliers’ quality records</li>
            <li>Check material certifications</li>
            <li>Test our materials regularly</li>
            <li>Follow storage and handling instructions</li>
          </ul>
        </section>

        <section className="space-y-4">
          <h2 className="text-2xl font-semibold">How we get better</h2>
          <p className="text-muted-foreground">
            Your feedback helps us decide what to change. Here’s how we keep learning.
          </p>
          <ul className="list-disc pl-6 space-y-2 text-muted-foreground">
            <li>Review how we make each piece</li>
            <li>Read and discuss customer feedback</li>
            <li>Update our equipment and tools</li>
            <li>Train the people who work on our prints</li>
          </ul>
        </section>

        <section className="space-y-4">
          <h2 className="text-2xl font-semibold">Who handles quality concerns?</h2>
          <p className="text-muted-foreground">
            When you tell us something went wrong, our quality team looks into it. The team also helps us catch problems earlier.
          </p>
          <ul className="list-disc pl-6 space-y-2 text-muted-foreground">
            <li>Conducts regular quality audits</li>
            <li>Maintains quality documentation</li>
            <li>Investigates quality issues</li>
            <li>Implements corrective actions</li>
          </ul>
        </section>

        <section className="space-y-4">
          <h2 className="text-2xl font-semibold">Tell us about your piece</h2>
          <p className="text-muted-foreground">
            If something about your print looks or feels wrong, tell us what you noticed. You can send questions about our process to the same address.
          </p>
          <p className="text-muted-foreground"><a className="underline" href="mailto:quality@moonafique.com">quality@moonafique.com</a></p>
        </section>
      </div>
    </div>
  );
}
