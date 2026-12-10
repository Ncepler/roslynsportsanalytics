import { redirect } from "next/navigation";

// Season trends live on the Seasons tab. Old links land there.
export default async function SeasonRedirect({ params }: PageProps<"/t/[slug]/season">) {
  const { slug } = await params;
  redirect(`/t/${slug}/seasons`);
}
