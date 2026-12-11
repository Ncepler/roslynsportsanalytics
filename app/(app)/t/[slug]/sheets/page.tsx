import { redirect } from "next/navigation";

// The game sheets are the first section of the Seasons tab. Old links land there.
export default async function SheetsRedirect({ params }: PageProps<"/t/[slug]/sheets">) {
  const { slug } = await params;
  redirect(`/t/${slug}/seasons`);
}
