// Nazwa przedmiotu w adresach i linkach.

/** „Kettle IV” -> „kettle-iv” */
export const slug = (name: string): string =>
  name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
